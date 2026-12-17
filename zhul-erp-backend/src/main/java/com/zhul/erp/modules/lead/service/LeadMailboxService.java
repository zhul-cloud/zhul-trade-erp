package com.zhul.erp.modules.lead.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.utils.AesUtils;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.lead.constants.LeadConstants;
import com.zhul.erp.modules.lead.dto.LeadMailboxRequest;
import com.zhul.erp.modules.lead.dto.LeadMailboxVO;
import com.zhul.erp.modules.lead.entity.LeadMailboxDO;
import com.zhul.erp.modules.lead.entity.LeadMessageDO;
import com.zhul.erp.modules.lead.repository.LeadMailboxMapper;
import com.zhul.erp.modules.lead.repository.LeadMessageMapper;
import com.zhul.erp.modules.lead.support.ImapMailClient;
import com.zhul.erp.modules.lead.support.ImapMailClient.LoginFailedException;
import com.zhul.erp.modules.lead.support.ImapMailClient.MailboxUnavailableException;
import com.zhul.erp.modules.lead.support.ImapMailClient.Position;
import com.zhul.erp.modules.system.service.LogService;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

/**
 * 收信邮箱设置（spec crm/lead-intake「收信邮箱设置」）。启用前都先登录一次：密码不对当场提示，
 * 并记下收件箱当前位置，之后只收新到的邮件。登录走网络，不放在事务里。
 */
@Service
@RequiredArgsConstructor
public class LeadMailboxService {

    private static final String MENU = "线索管理";

    private final LeadMailboxMapper mapper;
    private final LeadMessageMapper messageMapper;
    private final ImapMailClient client;
    private final AesUtils aes;
    private final LogService logService;

    public List<LeadMailboxVO> list() {
        return mapper.selectList(new LambdaQueryWrapper<LeadMailboxDO>()
                        .isNull(LeadMailboxDO::getDeletedAt)
                        .orderByAsc(LeadMailboxDO::getId))
                .stream().map(this::toVo).toList();
    }

    /** 测试连接：登录失败、连不上时抛出提示 */
    public void test(LeadMailboxRequest req) {
        LeadMailboxDO saved = req.getId() == null ? null : require(req.getId());
        login(host(req), saved == null ? address(req) : saved.getAddress(), password(req, saved));
    }

    public Long create(LeadMailboxRequest req) {
        String address = address(req);
        String host = host(req);
        String password = password(req, null);
        if (mapper.selectCount(new LambdaQueryWrapper<LeadMailboxDO>().eq(LeadMailboxDO::getAddress, address)) > 0) {
            throw new BizException("这个邮箱已经添加过");
        }
        Position at = login(host, address, password);
        LeadMailboxDO m = new LeadMailboxDO();
        m.setTenantId(TenantContext.getTenantId());
        m.setAddress(address);
        m.setHost(host);
        m.setPasswordEnc(aes.encrypt(password));
        m.setReceiveScope(req.getReceiveScope());
        m.setUidValidity(at.uidValidity());
        m.setLastUid(at.lastUid());
        m.setLastSuccessAt(LocalDateTime.now());
        m.setFailCount(0);
        m.setLastError("");
        m.setStatus(LeadConstants.MAILBOX_ENABLED);
        try {
            mapper.insert(m);
        } catch (DuplicateKeyException e) {
            throw new BizException("这个邮箱已经添加过", e);
        }
        logService.recordOperateLog(MENU, "添加收信邮箱", null,
                Map.of("address", address, "host", host, "receiveScope", LeadConstants.SCOPES.get(req.getReceiveScope())));
        return m.getId();
    }

    /** 改服务器、密码或收取范围。启用中的邮箱保留收信位置，中断期间到达的邮件会补收；换了服务器按新邮箱重新定位 */
    public void update(Long id, LeadMailboxRequest req) {
        LeadMailboxDO m = require(id);
        String host = host(req);
        boolean passwordChanged = StringUtils.hasText(req.getPassword());
        String password = password(req, m);
        Position at = login(host, m.getAddress(), password);
        LambdaUpdateWrapper<LeadMailboxDO> w = change(id)
                .set(LeadMailboxDO::getHost, host)
                .set(LeadMailboxDO::getReceiveScope, req.getReceiveScope())
                .set(passwordChanged, LeadMailboxDO::getPasswordEnc, passwordChanged ? aes.encrypt(password) : null)
                .set(LeadMailboxDO::getFailCount, 0)
                .set(LeadMailboxDO::getLastError, "");
        if (!Objects.equals(host, m.getHost())) {
            w.set(LeadMailboxDO::getUidValidity, at.uidValidity()).set(LeadMailboxDO::getLastUid, at.lastUid());
        }
        mapper.update(null, w);
        logService.recordOperateLog(MENU, "修改收信邮箱", Map.of("address", m.getAddress(), "host", m.getHost(),
                        "receiveScope", LeadConstants.SCOPES.get(m.getReceiveScope())),
                Map.of("address", m.getAddress(), "host", host, "receiveScope", LeadConstants.SCOPES.get(req.getReceiveScope()),
                        "passwordChanged", passwordChanged));
    }

    /** 重新启用时从当前位置开始，停用期间的邮件不补收 */
    public void enable(Long id) {
        LeadMailboxDO m = require(id);
        if (m.getStatus() == LeadConstants.MAILBOX_ENABLED) {
            return;
        }
        Position at = login(m.getHost(), m.getAddress(), aes.decrypt(m.getPasswordEnc()));
        mapper.update(null, change(id)
                .set(LeadMailboxDO::getStatus, LeadConstants.MAILBOX_ENABLED)
                .set(LeadMailboxDO::getUidValidity, at.uidValidity())
                .set(LeadMailboxDO::getLastUid, at.lastUid())
                .set(LeadMailboxDO::getLastSuccessAt, LocalDateTime.now())
                .set(LeadMailboxDO::getFailCount, 0)
                .set(LeadMailboxDO::getLastError, ""));
        logService.recordOperateLog(MENU, "启用收信邮箱", null, Map.of("address", m.getAddress()));
    }

    public void disable(Long id) {
        LeadMailboxDO m = require(id);
        mapper.update(null, change(id).set(LeadMailboxDO::getStatus, LeadConstants.MAILBOX_DISABLED));
        logService.recordOperateLog(MENU, "停用收信邮箱", null, Map.of("address", m.getAddress()));
    }

    private static LambdaUpdateWrapper<LeadMailboxDO> change(Long id) {
        return new LambdaUpdateWrapper<LeadMailboxDO>()
                .eq(LeadMailboxDO::getId, id)
                .set(LeadMailboxDO::getUpdateTime, LocalDateTime.now());
    }

    private Position login(String host, String address, String password) {
        try {
            return client.position(host, address, password);
        } catch (LoginFailedException | MailboxUnavailableException e) {
            throw new BizException(e.getMessage(), e);
        }
    }

    private LeadMailboxDO require(Long id) {
        LeadMailboxDO m = mapper.selectById(id);
        if (m == null || m.getDeletedAt() != null) {
            throw new BizException("收信邮箱不存在");
        }
        return m;
    }

    private String password(LeadMailboxRequest req, LeadMailboxDO saved) {
        if (StringUtils.hasText(req.getPassword())) {
            return req.getPassword().trim();
        }
        if (saved == null) {
            throw new BizException("请填写专用密码");
        }
        return aes.decrypt(saved.getPasswordEnc());
    }

    private static String address(LeadMailboxRequest req) {
        return req.getAddress().trim().toLowerCase(Locale.ROOT);
    }

    private static String host(LeadMailboxRequest req) {
        return req.getHost().trim().toLowerCase(Locale.ROOT);
    }

    private LeadMailboxVO toVo(LeadMailboxDO m) {
        LeadMailboxVO vo = new LeadMailboxVO();
        vo.setId(m.getId());
        vo.setAddress(m.getAddress());
        vo.setHost(m.getHost());
        vo.setPasswordSet(StringUtils.hasText(m.getPasswordEnc()));
        vo.setReceiveScope(m.getReceiveScope());
        vo.setStatus(m.getStatus());
        vo.setLastSuccessAt(m.getLastSuccessAt());
        vo.setAbnormal(m.getStatus() == LeadConstants.MAILBOX_ENABLED && m.getFailCount() >= LeadConstants.MAILBOX_ALERT_FAILS);
        vo.setLastError(m.getLastError());
        vo.setTodayCount(messageMapper.selectCount(new LambdaQueryWrapper<LeadMessageDO>()
                .eq(LeadMessageDO::getMailboxId, m.getId())
                .ge(LeadMessageDO::getReceivedAt, LocalDate.now().atStartOfDay())));
        return vo;
    }
}
