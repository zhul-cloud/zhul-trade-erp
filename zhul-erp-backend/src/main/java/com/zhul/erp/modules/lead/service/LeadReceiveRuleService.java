package com.zhul.erp.modules.lead.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.lead.constants.LeadConstants;
import com.zhul.erp.modules.lead.dto.LeadReceiveRules;
import com.zhul.erp.modules.lead.dto.LeadReceiveRules.PlatformAddresses;
import com.zhul.erp.modules.lead.entity.LeadPlatformSenderDO;
import com.zhul.erp.modules.lead.entity.LeadSkippedSenderDO;
import com.zhul.erp.modules.lead.repository.LeadPlatformSenderMapper;
import com.zhul.erp.modules.lead.repository.LeadSkippedSenderMapper;
import com.zhul.erp.modules.lead.support.ChannelRules;
import com.zhul.erp.modules.lead.support.ChannelRules.Platform;
import com.zhul.erp.modules.lead.support.SenderCheck;
import com.zhul.erp.modules.system.service.LogService;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * 收件规则（spec crm/lead-intake「收件规则」）：平台域名发来的只收通知地址的，其他发件人看邮箱的收取范围。
 * 规则只影响之后到达的邮件。
 */
@Service
@RequiredArgsConstructor
public class LeadReceiveRuleService {

    private static final int SKIPPED_DAYS = 7;
    private static final int ADDRESS_MAX = 128;
    private static final int PER_PLATFORM_MAX = 10;
    private static final Pattern ADDRESS = Pattern.compile("[a-z0-9._%+-]+@[a-z0-9.-]+");

    private final LeadPlatformSenderMapper senderMapper;
    private final LeadSkippedSenderMapper skippedMapper;
    private final LogService logService;

    public LeadReceiveRules get() {
        Map<Integer, List<String>> saved = saved();
        return new LeadReceiveRules(ChannelRules.PLATFORMS.stream()
                .map(p -> new LeadReceiveRules.Platform(p.channel(), p.domain(), addresses(saved, p))).toList(),
                skipped(all(saved)));
    }

    /** 当前租户全部平台的通知地址 */
    public Set<String> platformSenders() {
        return all(saved());
    }

    /** 收不收这封邮件；platformSenders 为 {@link #platformSenders()} 的结果 */
    public static boolean accepts(int receiveScope, Set<String> platformSenders, String senderAddress) {
        return platformSenders.contains(senderAddress)
                || receiveScope == LeadConstants.SCOPE_ALL && !ChannelRules.isPlatformAddress(senderAddress);
    }

    /** 没收的邮件：平台发来的按地址计数，其他的不留记录 */
    public void skipped(String senderAddress) {
        if (!ChannelRules.isPlatformAddress(senderAddress)) {
            return;
        }
        LocalDateTime now = LocalDateTime.now();
        if (countUp(senderAddress, now) > 0) {
            return;
        }
        LeadSkippedSenderDO row = new LeadSkippedSenderDO();
        row.setTenantId(TenantContext.getTenantId());
        row.setSenderAddress(senderAddress);
        row.setSkipDate(now.toLocalDate());
        row.setMailCount(1);
        row.setLastAt(now);
        try {
            skippedMapper.insert(row);
        } catch (DuplicateKeyException e) {
            countUp(senderAddress, now);
        }
    }

    @Transactional(rollbackFor = Exception.class)
    public void save(List<PlatformAddresses> platforms) {
        Map<Integer, List<String>> saved = saved();
        for (PlatformAddresses req : platforms) {
            Platform p = ChannelRules.PLATFORMS.stream().filter(x -> x.channel() == req.channel()).findFirst()
                    .orElseThrow(() -> new BizException("平台不正确"));
            List<String> before = addresses(saved, p);
            List<String> after = new ArrayList<>(new LinkedHashSet<>(req.addresses().stream().map(a -> check(p, a)).toList()));
            if (after.equals(before)) {
                continue;
            }
            if (after.size() > PER_PLATFORM_MAX) {
                throw new BizException(p.name() + "最多填 " + PER_PLATFORM_MAX + " 个通知地址");
            }
            store(p.channel(), String.join(",", after), saved.containsKey(p.channel()));
            logService.recordOperateLog("线索管理", "修改平台通知地址", Map.of("platform", p.name(), "addresses", before),
                    Map.of("platform", p.name(), "addresses", after));
        }
    }

    /** 把没收的平台地址加进所属平台的通知地址 */
    @Transactional(rollbackFor = Exception.class)
    public void add(String address) {
        String a = address.strip().toLowerCase(Locale.ROOT);
        int channel = ChannelRules.platformOf(a, true);
        Platform p = ChannelRules.PLATFORMS.stream().filter(x -> x.channel() == channel).findFirst()
                .orElseThrow(() -> new BizException(a + " 不是平台的邮箱"));
        List<String> addresses = new ArrayList<>(addresses(saved(), p));
        addresses.add(a);
        save(List.of(new PlatformAddresses(channel, addresses)));
    }

    private static String check(Platform p, String address) {
        String a = address.strip().toLowerCase(Locale.ROOT);
        if (a.length() > ADDRESS_MAX || !ADDRESS.matcher(a).matches()) {
            throw new BizException(a + " 不是正确的邮箱地址");
        }
        if (!SenderCheck.sameOrSub(SenderCheck.domainOf(a), p.domain())) {
            throw new BizException(a + " 不是" + p.name() + "的邮箱，地址须以 " + p.domain() + " 结尾");
        }
        return a;
    }

    private void store(int channel, String addresses, boolean exists) {
        if (exists) {
            senderMapper.update(null, new LambdaUpdateWrapper<LeadPlatformSenderDO>()
                    .eq(LeadPlatformSenderDO::getChannel, channel)
                    .set(LeadPlatformSenderDO::getAddresses, addresses)
                    .set(LeadPlatformSenderDO::getUpdateTime, LocalDateTime.now()));
            return;
        }
        LeadPlatformSenderDO row = new LeadPlatformSenderDO();
        row.setTenantId(TenantContext.getTenantId());
        row.setChannel(channel);
        row.setAddresses(addresses);
        try {
            senderMapper.insert(row);
        } catch (DuplicateKeyException e) {
            throw new BizException("通知地址刚被别人修改过，请刷新后重试", e);
        }
    }

    private Map<Integer, List<String>> saved() {
        Map<Integer, List<String>> out = new HashMap<>(4);
        for (LeadPlatformSenderDO row : senderMapper.selectList(new LambdaQueryWrapper<LeadPlatformSenderDO>()
                .isNull(LeadPlatformSenderDO::getDeletedAt))) {
            out.put(row.getChannel(), List.of(row.getAddresses().split(",")));
        }
        return out;
    }

    private static List<String> addresses(Map<Integer, List<String>> saved, Platform p) {
        return saved.getOrDefault(p.channel(), List.of(p.defaultSender()));
    }

    private static Set<String> all(Map<Integer, List<String>> saved) {
        Set<String> out = new HashSet<>();
        ChannelRules.PLATFORMS.forEach(p -> out.addAll(addresses(saved, p)));
        return out;
    }

    /** 近 7 天没收的，已加入通知地址的不再列出 */
    private List<LeadReceiveRules.Skipped> skipped(Set<String> senders) {
        Map<String, LeadReceiveRules.Skipped> byAddress = new HashMap<>();
        for (LeadSkippedSenderDO row : skippedMapper.selectList(new LambdaQueryWrapper<LeadSkippedSenderDO>()
                .isNull(LeadSkippedSenderDO::getDeletedAt)
                .gt(LeadSkippedSenderDO::getSkipDate, LocalDate.now().minusDays(SKIPPED_DAYS)))) {
            String a = row.getSenderAddress();
            if (!senders.contains(a)) {
                byAddress.merge(a, new LeadReceiveRules.Skipped(ChannelRules.platformOf(a, true), a, row.getMailCount(), row.getLastAt()),
                        (x, y) -> new LeadReceiveRules.Skipped(x.channel(), a, x.count() + y.count(),
                                x.lastAt().isAfter(y.lastAt()) ? x.lastAt() : y.lastAt()));
            }
        }
        return byAddress.values().stream().sorted(Comparator.comparing(LeadReceiveRules.Skipped::lastAt).reversed()).toList();
    }

    private int countUp(String senderAddress, LocalDateTime now) {
        return skippedMapper.update(null, new LambdaUpdateWrapper<LeadSkippedSenderDO>()
                .eq(LeadSkippedSenderDO::getSenderAddress, senderAddress)
                .eq(LeadSkippedSenderDO::getSkipDate, now.toLocalDate())
                .setSql("mail_count = mail_count + 1")
                .set(LeadSkippedSenderDO::getLastAt, now)
                .set(LeadSkippedSenderDO::getUpdateTime, now));
    }
}
