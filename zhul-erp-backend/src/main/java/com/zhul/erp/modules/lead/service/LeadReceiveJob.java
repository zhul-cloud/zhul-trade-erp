package com.zhul.erp.modules.lead.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.common.utils.AesUtils;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.framework.tenant.TenantScope;
import com.zhul.erp.modules.lead.constants.LeadConstants;
import com.zhul.erp.modules.lead.entity.LeadMailboxDO;
import com.zhul.erp.modules.lead.repository.LeadMailboxMapper;
import com.zhul.erp.modules.lead.support.ImapMailClient;
import com.zhul.erp.modules.lead.support.ImapMailClient.LoginFailedException;
import com.zhul.erp.modules.lead.support.ImapMailClient.MailHandler;
import com.zhul.erp.modules.lead.support.ImapMailClient.MailboxUnavailableException;
import com.zhul.erp.modules.lead.support.ImapMailClient.Position;
import com.zhul.erp.modules.lead.support.InboundMail;
import com.zhul.erp.modules.lead.support.ReceiveRuleSet;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.util.List;

/**
 * 每分钟从启用的邮箱收一次新邮件（spec「定时收信」「收信异常提醒」）。没有登录上下文：先在平台范围查出邮箱，
 * 再逐个按所属租户处理，一个邮箱失败不影响其他邮箱。每处理完一封（收下或按规则没收）就记位置，中断后从断点继续，恢复后自动补收。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class LeadReceiveJob {

    /** 每个邮箱每次最多收几封，避免占住调度线程；剩下的下一分钟接着收 */
    private static final int BATCH = 20;

    private final LeadMailboxMapper mapper;
    private final ImapMailClient client;
    private final LeadInbox inbox;
    private final LeadReceiveRuleService rules;
    private final LeadNotices notices;
    private final AesUtils aes;

    @Scheduled(fixedDelay = 60_000L, initialDelay = 60_000L)
    public void tick() {
        List<LeadMailboxDO> mailboxes = TenantScope.platform(() -> mapper.selectList(new LambdaQueryWrapper<LeadMailboxDO>()
                .eq(LeadMailboxDO::getStatus, LeadConstants.MAILBOX_ENABLED)
                .isNull(LeadMailboxDO::getDeletedAt)
                .orderByAsc(LeadMailboxDO::getId)));
        for (LeadMailboxDO m : mailboxes) {
            TenantContext.runAs(m.getTenantId(), () -> receive(m));
        }
    }

    void receive(LeadMailboxDO m) {
        try {
            Position at = client.fetch(m.getHost(), m.getAddress(), aes.decrypt(m.getPasswordEnc()),
                    new Position(m.getUidValidity(), m.getLastUid()), m.getLastSuccessAt(), BATCH, handler(m));
            mapper.update(null, at(m)
                    .set(LeadMailboxDO::getUidValidity, at.uidValidity())
                    .set(LeadMailboxDO::getLastUid, at.lastUid())
                    .set(LeadMailboxDO::getLastSuccessAt, LocalDateTime.now())
                    .set(LeadMailboxDO::getFailCount, 0)
                    .set(LeadMailboxDO::getLastError, ""));
        } catch (LoginFailedException | MailboxUnavailableException e) {
            failed(m, e.getMessage(), e);
        } catch (RuntimeException e) {
            failed(m, "保存邮件失败，系统会自动重试", e);
        }
    }

    private MailHandler handler(LeadMailboxDO m) {
        ReceiveRuleSet ruleSet = rules.ruleSet();
        return new MailHandler() {
            @Override
            public boolean wants(String senderAddress) {
                ReceiveRuleSet.Decision d = ruleSet.decide(m.getReceiveScope(), senderAddress);
                if (!d.accept()) {
                    rules.notReceived(d, senderAddress);
                }
                return d.accept();
            }

            @Override
            public void accept(InboundMail mail) {
                inbox.receive(m, mail, ruleSet.decide(m.getReceiveScope(), mail.senderAddress()).ruleId());
            }

            @Override
            public void done(long uidValidity, long uid) {
                // 邮箱重建过时 UID 重新编号，整批收完才记位置
                if (uidValidity == m.getUidValidity()) {
                    mapper.update(null, at(m).set(LeadMailboxDO::getLastUid, uid));
                }
            }
        };
    }

    /** 收信期间邮箱被停用或换了服务器（位置已重置）时，不用旧位置覆盖 */
    private static LambdaUpdateWrapper<LeadMailboxDO> at(LeadMailboxDO m) {
        return new LambdaUpdateWrapper<LeadMailboxDO>()
                .eq(LeadMailboxDO::getId, m.getId())
                .eq(LeadMailboxDO::getStatus, LeadConstants.MAILBOX_ENABLED)
                .eq(LeadMailboxDO::getHost, m.getHost())
                .eq(LeadMailboxDO::getUidValidity, m.getUidValidity());
    }

    private void failed(LeadMailboxDO m, String reason, RuntimeException e) {
        int fails = m.getFailCount() + 1;
        log.warn("收信失败，mailboxId={}，连续 {} 次：{}", m.getId(), fails, reason, fails == 1 ? e : null);
        mapper.update(null, at(m)
                .set(LeadMailboxDO::getFailCount, fails)
                .set(LeadMailboxDO::getLastError, reason));
        if (fails == LeadConstants.MAILBOX_ALERT_FAILS) {
            notices.mailboxError(m, reason);
        }
    }
}
