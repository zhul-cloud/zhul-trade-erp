package com.zhul.erp.modules.lead.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.common.constants.DictTypes;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.lead.constants.LeadConstants;
import com.zhul.erp.modules.lead.dto.LeadReceiveRules;
import com.zhul.erp.modules.lead.dto.LeadReceiveRules.SaveRequest;
import com.zhul.erp.modules.lead.entity.LeadMailboxDO;
import com.zhul.erp.modules.lead.entity.LeadMessageDO;
import com.zhul.erp.modules.lead.entity.LeadReceiveRuleDO;
import com.zhul.erp.modules.lead.entity.LeadReceiveRuleHitDO;
import com.zhul.erp.modules.lead.entity.LeadSkippedSenderDO;
import com.zhul.erp.modules.lead.repository.LeadMailboxMapper;
import com.zhul.erp.modules.lead.repository.LeadMessageMapper;
import com.zhul.erp.modules.lead.repository.LeadReceiveRuleHitMapper;
import com.zhul.erp.modules.lead.repository.LeadReceiveRuleMapper;
import com.zhul.erp.modules.lead.repository.LeadSkippedSenderMapper;
import com.zhul.erp.modules.lead.support.ChannelRules;
import com.zhul.erp.modules.lead.support.ChannelRules.Platform;
import com.zhul.erp.modules.lead.support.ReceiveRuleSet;
import com.zhul.erp.modules.lead.support.SenderCheck;
import com.zhul.erp.modules.masterdata.entity.CustomerDO;
import com.zhul.erp.modules.masterdata.repository.CustomerMapper;
import com.zhul.erp.modules.system.entity.SysConfigDO;
import com.zhul.erp.modules.system.entity.UserBasicDO;
import com.zhul.erp.modules.system.repository.SysConfigMapper;
import com.zhul.erp.modules.system.repository.UserBasicMapper;
import com.zhul.erp.modules.system.service.DictItemService;
import com.zhul.erp.modules.system.service.LogService;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * 收件规则（openspec lead-intake-rules「收件规则」「本公司的邮件不收」）：一张按发件地址或域名的规则表，
 * 平台通知地址也在里面。规则只影响之后到达的邮件；只停用，不删除。
 */
@Service
@RequiredArgsConstructor
public class LeadReceiveRuleService {

    private static final int RECENT_DAYS = 7;
    private static final int ENABLED = 1;
    private static final int DISABLED = 0;
    private static final Pattern ADDRESS = Pattern.compile("[a-z0-9._%+-]+@([a-z0-9-]+\\.)+[a-z]{2,24}");
    private static final Pattern DOMAIN = Pattern.compile("([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,24}");
    private static final String MENU = "线索管理";

    private final LeadReceiveRuleMapper ruleMapper;
    private final LeadReceiveRuleHitMapper hitMapper;
    private final LeadSkippedSenderMapper skippedMapper;
    private final LeadMailboxMapper mailboxMapper;
    private final LeadMessageMapper messageMapper;
    private final CustomerMapper customerMapper;
    private final UserBasicMapper userMapper;
    private final SysConfigMapper configMapper;
    private final DictItemService dictItems;
    private final LogService logService;

    // ---------------------------------------------------------------- 查看

    public LeadReceiveRules get() {
        List<LeadReceiveRuleDO> rules = rules();
        Map<Long, Integer> recent = recentCounts(rules);
        Map<Long, CustomerDO> customers = customers(rules.stream().map(LeadReceiveRuleDO::getCustomerId).toList());
        Map<Long, UserBasicDO> users = users(rules.stream().map(LeadReceiveRuleDO::getOwnerId).toList());
        List<LeadReceiveRules.Rule> out = rules.stream()
                .sorted(Comparator.comparing(LeadReceiveRuleDO::getStatus).reversed()
                        .thenComparing(LeadReceiveRuleDO::getAction)
                        .thenComparing(LeadReceiveRuleDO::getUpdateTime, Comparator.reverseOrder()))
                .map(r -> rule(r, customers, users, recent.getOrDefault(r.getId(), 0))).toList();
        Set<String> platformAddresses = rules.stream().filter(r -> r.getAction() == LeadConstants.RULE_PLATFORM)
                .map(LeadReceiveRuleDO::getMatchValue).collect(Collectors.toSet());
        return new LeadReceiveRules(blockCompany(), List.copyOf(companyDomains()), out,
                ChannelRules.PLATFORMS.stream().map(p -> new LeadReceiveRules.Platform(p.channel(), p.name(), p.domain())).toList(),
                skipped(platformAddresses));
    }

    /** 这个发件人现在对应的规则（地址优先，其次最具体的域名，含停用的）；没有为 null */
    public LeadReceiveRules.Rule ruleOf(String senderAddress) {
        String sender = lower(senderAddress);
        List<LeadReceiveRuleDO> rules = rules();
        LeadReceiveRuleDO hit = rules.stream()
                .filter(r -> r.getMatchType() == LeadConstants.MATCH_BY_ADDRESS && r.getMatchValue().equals(sender))
                .findFirst()
                .orElseGet(() -> rules.stream()
                        .filter(r -> r.getMatchType() == LeadConstants.MATCH_BY_DOMAIN
                                && SenderCheck.sameOrSub(SenderCheck.domainOf(sender), r.getMatchValue()))
                        .max(Comparator.comparingInt(r -> r.getMatchValue().length())).orElse(null));
        if (hit == null) {
            return null;
        }
        return rule(hit, customers(List.of(hit.getCustomerId())), users(List.of(hit.getOwnerId())), 0);
    }

    /** 启用的固定询盘来源规则；停用、不是固定询盘来源时为 null（重新识别时按普通邮件处理） */
    public LeadReceiveRuleDO fixedSource(Long ruleId) {
        if (ruleId == null || ruleId <= 0) {
            return null;
        }
        LeadReceiveRuleDO r = ruleMapper.selectById(ruleId);
        return r != null && r.getDeletedAt() == null && r.getStatus() == ENABLED
                && r.getAction() == LeadConstants.RULE_FIXED_SOURCE ? r : null;
    }

    // ---------------------------------------------------------------- 收信

    /** 本次收信用的规则；每次收信周期读一次 */
    public ReceiveRuleSet ruleSet() {
        List<ReceiveRuleSet.Entry> entries = rules().stream().filter(r -> r.getStatus() == ENABLED)
                .map(r -> new ReceiveRuleSet.Entry(r.getId(), r.getMatchType(), r.getMatchValue(), r.getAction())).toList();
        return ReceiveRuleSet.of(entries, blockCompany() ? companyDomains() : Set.of());
    }

    /** 没收的邮件：平台域名发来的按地址计数，「不收」规则按规则计数，其他不留记录 */
    public void notReceived(ReceiveRuleSet.Decision d, String senderAddress) {
        if (d.basis() == ReceiveRuleSet.Basis.RULE) {
            countHit(d.ruleId());
        } else if (d.basis() == ReceiveRuleSet.Basis.PLATFORM) {
            countSkipped(lower(senderAddress));
        }
    }

    // ---------------------------------------------------------------- 修改

    @Transactional(rollbackFor = Exception.class)
    public Long create(SaveRequest req) {
        LeadReceiveRuleDO r = new LeadReceiveRuleDO();
        r.setTenantId(TenantContext.getTenantId());
        r.setSourceLeadId(req.sourceLeadId() == null ? 0L : req.sourceLeadId());
        r.setStatus(ENABLED);
        fill(r, req);
        if (find(r.getMatchType(), r.getMatchValue()) != null) {
            throw new BizException(r.getMatchValue() + " 已经有规则了，请在列表里修改");
        }
        try {
            ruleMapper.insert(r);
        } catch (DuplicateKeyException e) {
            throw new BizException(r.getMatchValue() + " 已经有规则了，请刷新后修改", e);
        }
        logService.recordOperateLog(MENU, "添加收件规则", null, describe(r));
        return r.getId();
    }

    @Transactional(rollbackFor = Exception.class)
    public void update(Long id, SaveRequest req) {
        LeadReceiveRuleDO r = require(id);
        Map<String, Object> before = describe(r);
        int oldAction = r.getAction();
        int oldPlatform = r.getPlatformChannel();
        fill(r, req);
        LeadReceiveRuleDO same = find(r.getMatchType(), r.getMatchValue());
        if (same != null && !same.getId().equals(id)) {
            throw new BizException(r.getMatchValue() + " 已经有规则了，请修改那一条");
        }
        if (r.getStatus() == ENABLED && oldAction == LeadConstants.RULE_PLATFORM
                && (r.getAction() != LeadConstants.RULE_PLATFORM || r.getPlatformChannel() != oldPlatform)) {
            requireAnotherPlatformRule(oldPlatform, id);
        }
        try {
            ruleMapper.updateById(r);
        } catch (DuplicateKeyException e) {
            throw new BizException(r.getMatchValue() + " 已经有规则了，请刷新后修改", e);
        }
        logService.recordOperateLog(MENU, "修改收件规则", before, describe(r));
    }

    @Transactional(rollbackFor = Exception.class)
    public void setEnabled(Long id, boolean enabled) {
        LeadReceiveRuleDO r = require(id);
        if (r.getStatus() == (enabled ? ENABLED : DISABLED)) {
            return;
        }
        if (!enabled && r.getAction() == LeadConstants.RULE_PLATFORM) {
            requireAnotherPlatformRule(r.getPlatformChannel(), id);
        }
        ruleMapper.update(null, new LambdaUpdateWrapper<LeadReceiveRuleDO>()
                .eq(LeadReceiveRuleDO::getId, id)
                .set(LeadReceiveRuleDO::getStatus, enabled ? ENABLED : DISABLED)
                .set(LeadReceiveRuleDO::getUpdateTime, LocalDateTime.now()));
        logService.recordOperateLog(MENU, enabled ? "启用收件规则" : "停用收件规则", null, describe(r));
    }

    /** 把没收的平台地址加为平台通知 */
    @Transactional(rollbackFor = Exception.class)
    public void addPlatformSender(String address) {
        String a = lower(address);
        Platform p = platformOfDomain(SenderCheck.domainOf(a));
        if (p == null) {
            throw new BizException(a + " 不是平台的邮箱");
        }
        create(new SaveRequest(LeadConstants.MATCH_BY_ADDRESS, a, LeadConstants.RULE_PLATFORM, p.channel(),
                null, null, null, "", null));
    }

    public void setBlockCompany(boolean block) {
        if (block == blockCompany()) {
            return;
        }
        int tenantId = TenantContext.getTenantId();
        SysConfigDO row = configRow(tenantId);
        if (row == null) {
            row = new SysConfigDO();
            row.setTenantId(tenantId);
            row.setConfigKey(LeadConstants.CONFIG_BLOCK_COMPANY);
            row.setConfigName("线索：本公司的邮件不收");
            row.setConfigValue(block ? "1" : "0");
            row.setConfigType("BOOLEAN");
            row.setIsBuiltin(0);
            row.setIsEncrypted(0);
            row.setConfigGroup("lead");
            row.setRemark("1-本公司域名发来的邮件不进线索；0-按规则和收取范围处理");
            configMapper.insert(row);
        } else {
            row.setConfigValue(block ? "1" : "0");
            configMapper.updateById(row);
        }
        logService.recordOperateLog(MENU, "修改本公司的邮件不收", Map.of("blockCompanyMail", !block), Map.of("blockCompanyMail", block));
    }

    // ---------------------------------------------------------------- 校验

    private void fill(LeadReceiveRuleDO r, SaveRequest req) {
        int type = req.matchType();
        int action = req.action();
        if (type != LeadConstants.MATCH_BY_ADDRESS && type != LeadConstants.MATCH_BY_DOMAIN) {
            throw new BizException("请选择按地址还是按域名");
        }
        if (!LeadConstants.RULE_ACTIONS.containsKey(action)) {
            throw new BizException("请选择动作");
        }
        String value = lower(req.matchValue());
        if (type == LeadConstants.MATCH_BY_DOMAIN && value.startsWith("@")) {
            value = value.substring(1);
        }
        if (type == LeadConstants.MATCH_BY_ADDRESS ? !ADDRESS.matcher(value).matches() : !DOMAIN.matcher(value).matches()) {
            throw new BizException(value + (type == LeadConstants.MATCH_BY_ADDRESS ? " 不是正确的邮箱地址" : " 不是正确的域名"));
        }
        String domain = type == LeadConstants.MATCH_BY_ADDRESS ? SenderCheck.domainOf(value) : value;
        Platform platform = platformOfDomain(domain);
        if (type == LeadConstants.MATCH_BY_DOMAIN && ChannelRules.isPublicDomain(domain)) {
            throw new BizException(domain + " 是公共邮箱，只能按完整地址配置");
        }
        int platformChannel = 0;
        if (action == LeadConstants.RULE_PLATFORM) {
            Platform chosen = ChannelRules.PLATFORMS.stream()
                    .filter(p -> req.platformChannel() != null && p.channel() == req.platformChannel()).findFirst()
                    .orElseThrow(() -> new BizException("请选择平台"));
            if (type != LeadConstants.MATCH_BY_ADDRESS) {
                throw new BizException("平台通知只能按地址配置");
            }
            if (!SenderCheck.sameOrSub(domain, chosen.domain())) {
                throw new BizException(value + " 不是" + chosen.name() + "的邮箱，地址须以 " + chosen.domain() + " 结尾");
            }
            platformChannel = chosen.channel();
        } else if (platform != null) {
            throw new BizException(platform.name() + "的邮箱只能设为平台通知；不想收的通知不加平台通知规则即可");
        }
        boolean fixed = action == LeadConstants.RULE_FIXED_SOURCE;
        long customerId = fixed ? nz(req.customerId()) : 0;
        long ownerId = fixed ? nz(req.ownerId()) : 0;
        int channel = fixed && req.channel() != null ? req.channel() : 0;
        if (customerId > 0) {
            CustomerDO c = customerMapper.selectById(customerId);
            if (c == null || c.getDeletedAt() != null) {
                throw new BizException("预设的客户不存在，请重新选择");
            }
        }
        if (ownerId > 0 && !activeUser(ownerId)) {
            throw new BizException("预设的负责人不存在或已停用，请重新选择");
        }
        if (channel > 0 && dictItems.listByDictType(DictTypes.SOURCE_CHANNEL).stream()
                .noneMatch(i -> Objects.equals(i.getStatus(), 1) && String.valueOf(channel).equals(i.getItemValue()))) {
            throw new BizException("预设的渠道不存在或已停用，请重新选择");
        }
        r.setMatchType(type);
        r.setMatchValue(value);
        r.setAction(action);
        r.setPlatformChannel(platformChannel);
        r.setCustomerId(customerId);
        r.setOwnerId(ownerId);
        r.setChannel(channel);
        r.setRemark(req.remark() == null ? "" : req.remark().strip());
    }

    /** 每个平台至少留一条启用的平台通知 */
    private void requireAnotherPlatformRule(int platformChannel, Long exceptId) {
        long others = ruleMapper.selectCount(new LambdaQueryWrapper<LeadReceiveRuleDO>()
                .eq(LeadReceiveRuleDO::getAction, LeadConstants.RULE_PLATFORM)
                .eq(LeadReceiveRuleDO::getPlatformChannel, platformChannel)
                .eq(LeadReceiveRuleDO::getStatus, ENABLED)
                .ne(LeadReceiveRuleDO::getId, exceptId)
                .isNull(LeadReceiveRuleDO::getDeletedAt));
        if (others == 0) {
            String name = ChannelRules.PLATFORMS.stream().filter(p -> p.channel() == platformChannel)
                    .map(Platform::name).findFirst().orElse("这个平台");
            throw new BizException(name + "至少要留一个平台通知地址，否则收不到它的询盘");
        }
    }

    // ---------------------------------------------------------------- 读取

    /** 全部规则；还没有平台通知规则的平台先写入默认地址 */
    private List<LeadReceiveRuleDO> rules() {
        List<LeadReceiveRuleDO> rules = selectRules();
        boolean added = false;
        for (Platform p : ChannelRules.PLATFORMS) {
            boolean has = rules.stream().anyMatch(r -> r.getAction() == LeadConstants.RULE_PLATFORM && r.getPlatformChannel() == p.channel());
            if (!has && find(LeadConstants.MATCH_BY_ADDRESS, p.defaultSender()) == null) {
                LeadReceiveRuleDO r = new LeadReceiveRuleDO();
                r.setTenantId(TenantContext.getTenantId());
                r.setMatchType(LeadConstants.MATCH_BY_ADDRESS);
                r.setMatchValue(p.defaultSender());
                r.setAction(LeadConstants.RULE_PLATFORM);
                r.setPlatformChannel(p.channel());
                r.setCustomerId(0L);
                r.setOwnerId(0L);
                r.setChannel(0);
                r.setRemark("");
                r.setSourceLeadId(0L);
                r.setStatus(ENABLED);
                try {
                    ruleMapper.insert(r);
                    added = true;
                } catch (DuplicateKeyException e) {
                    // 并发时另一处已写入
                    added = true;
                }
            }
        }
        return added ? selectRules() : rules;
    }

    private List<LeadReceiveRuleDO> selectRules() {
        return ruleMapper.selectList(new LambdaQueryWrapper<LeadReceiveRuleDO>().isNull(LeadReceiveRuleDO::getDeletedAt));
    }

    private LeadReceiveRuleDO find(int matchType, String value) {
        return ruleMapper.selectOne(new LambdaQueryWrapper<LeadReceiveRuleDO>()
                .eq(LeadReceiveRuleDO::getMatchType, matchType)
                .eq(LeadReceiveRuleDO::getMatchValue, value)
                .isNull(LeadReceiveRuleDO::getDeletedAt)
                .last("LIMIT 1"));
    }

    private LeadReceiveRuleDO require(Long id) {
        LeadReceiveRuleDO r = ruleMapper.selectById(id);
        if (r == null || r.getDeletedAt() != null) {
            throw new BizException("规则不存在");
        }
        return r;
    }

    public boolean blockCompany() {
        SysConfigDO row = configRow(TenantContext.getTenantId());
        return row == null || !"0".equals(row.getConfigValue());
    }

    private SysConfigDO configRow(int tenantId) {
        return configMapper.selectOne(new LambdaQueryWrapper<SysConfigDO>()
                .eq(SysConfigDO::getTenantId, tenantId)
                .eq(SysConfigDO::getConfigKey, LeadConstants.CONFIG_BLOCK_COMPANY)
                .isNull(SysConfigDO::getDeletedAt)
                .last("LIMIT 1"));
    }

    /** 启用的收信邮箱的域名，去掉公共邮箱 */
    public Set<String> companyDomains() {
        Set<String> out = new LinkedHashSet<>();
        for (LeadMailboxDO m : mailboxMapper.selectList(new LambdaQueryWrapper<LeadMailboxDO>()
                .select(LeadMailboxDO::getAddress)
                .eq(LeadMailboxDO::getStatus, LeadConstants.MAILBOX_ENABLED)
                .isNull(LeadMailboxDO::getDeletedAt))) {
            String d = SenderCheck.domainOf(m.getAddress());
            if (!d.isEmpty() && !ChannelRules.isPublicDomain(d)) {
                out.add(d);
            }
        }
        return out;
    }

    /** 近 7 天：不收的按挡掉的封数，其他按收到的封数 */
    private Map<Long, Integer> recentCounts(List<LeadReceiveRuleDO> rules) {
        Map<Long, Integer> out = new HashMap<>();
        if (rules.isEmpty()) {
            return out;
        }
        LocalDate from = LocalDate.now().minusDays(RECENT_DAYS - 1L);
        for (LeadReceiveRuleHitDO h : hitMapper.selectList(new LambdaQueryWrapper<LeadReceiveRuleHitDO>()
                .select(LeadReceiveRuleHitDO::getRuleId, LeadReceiveRuleHitDO::getMailCount)
                .ge(LeadReceiveRuleHitDO::getHitDate, from)
                .isNull(LeadReceiveRuleHitDO::getDeletedAt))) {
            out.merge(h.getRuleId(), h.getMailCount(), Integer::sum);
        }
        for (Map<String, Object> row : messageMapper.selectMaps(new QueryWrapper<LeadMessageDO>()
                .select("rule_id", "COUNT(*) AS cnt")
                .gt("rule_id", 0)
                .ge("received_at", from.atStartOfDay())
                .isNull("deleted_at")
                .groupBy("rule_id"))) {
            out.merge(((Number) row.get("rule_id")).longValue(), ((Number) row.get("cnt")).intValue(), Integer::sum);
        }
        return out;
    }

    private LeadReceiveRules.Rule rule(LeadReceiveRuleDO r, Map<Long, CustomerDO> customers, Map<Long, UserBasicDO> users, int recent) {
        CustomerDO c = customers.get(r.getCustomerId());
        UserBasicDO u = users.get(r.getOwnerId());
        boolean customerInvalid = r.getCustomerId() > 0 && (c == null || c.getDeletedAt() != null);
        boolean ownerInvalid = r.getOwnerId() > 0 && (u == null || !Objects.equals(u.getStatus(), 1));
        return new LeadReceiveRules.Rule(r.getId(), r.getMatchType(), r.getMatchValue(), r.getAction(), r.getPlatformChannel(),
                r.getCustomerId() > 0 ? r.getCustomerId() : null, c == null ? null : c.getName(), customerInvalid,
                r.getOwnerId() > 0 ? r.getOwnerId() : null, u == null ? null : u.getName(), ownerInvalid,
                r.getChannel(), r.getRemark(), r.getStatus(), recent, r.getSourceLeadId() > 0 ? r.getSourceLeadId() : null,
                r.getUpdateTime());
    }

    private Map<Long, CustomerDO> customers(List<Long> ids) {
        List<Long> wanted = ids.stream().filter(i -> i != null && i > 0).distinct().toList();
        return wanted.isEmpty() ? Map.of() : customerMapper.selectBatchIds(wanted).stream()
                .collect(Collectors.toMap(CustomerDO::getId, c -> c));
    }

    private Map<Long, UserBasicDO> users(List<Long> ids) {
        List<Integer> wanted = ids.stream().filter(i -> i != null && i > 0).distinct().map(Long::intValue).toList();
        return wanted.isEmpty() ? Map.of() : userMapper.selectBatchIds(wanted).stream()
                .collect(Collectors.toMap(u -> u.getId().longValue(), u -> u));
    }

    private boolean activeUser(long id) {
        UserBasicDO u = userMapper.selectById((int) id);
        return u != null && Objects.equals(u.getStatus(), 1);
    }

    /** 近 7 天没收的平台邮件，已有平台通知规则的不再列出 */
    private List<LeadReceiveRules.Skipped> skipped(Set<String> platformAddresses) {
        Map<String, LeadReceiveRules.Skipped> byAddress = new LinkedHashMap<>();
        for (LeadSkippedSenderDO row : skippedMapper.selectList(new LambdaQueryWrapper<LeadSkippedSenderDO>()
                .isNull(LeadSkippedSenderDO::getDeletedAt)
                .gt(LeadSkippedSenderDO::getSkipDate, LocalDate.now().minusDays(RECENT_DAYS)))) {
            String a = row.getSenderAddress();
            if (!platformAddresses.contains(a)) {
                byAddress.merge(a, new LeadReceiveRules.Skipped(ChannelRules.platformOf(a, true), a, row.getMailCount(), row.getLastAt()),
                        (x, y) -> new LeadReceiveRules.Skipped(x.channel(), a, x.count() + y.count(),
                                x.lastAt().isAfter(y.lastAt()) ? x.lastAt() : y.lastAt()));
            }
        }
        return byAddress.values().stream().sorted(Comparator.comparing(LeadReceiveRules.Skipped::lastAt).reversed()).toList();
    }

    private void countSkipped(String senderAddress) {
        LocalDateTime now = LocalDateTime.now();
        if (skippedUp(senderAddress, now) > 0) {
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
            skippedUp(senderAddress, now);
        }
    }

    private int skippedUp(String senderAddress, LocalDateTime now) {
        return skippedMapper.update(null, new LambdaUpdateWrapper<LeadSkippedSenderDO>()
                .eq(LeadSkippedSenderDO::getSenderAddress, senderAddress)
                .eq(LeadSkippedSenderDO::getSkipDate, now.toLocalDate())
                .setSql("mail_count = mail_count + 1")
                .set(LeadSkippedSenderDO::getLastAt, now)
                .set(LeadSkippedSenderDO::getUpdateTime, now));
    }

    private void countHit(long ruleId) {
        LocalDate today = LocalDate.now();
        if (hitUp(ruleId, today) > 0) {
            return;
        }
        LeadReceiveRuleHitDO row = new LeadReceiveRuleHitDO();
        row.setTenantId(TenantContext.getTenantId());
        row.setRuleId(ruleId);
        row.setHitDate(today);
        row.setMailCount(1);
        try {
            hitMapper.insert(row);
        } catch (DuplicateKeyException e) {
            hitUp(ruleId, today);
        }
    }

    private int hitUp(long ruleId, LocalDate day) {
        return hitMapper.update(null, new LambdaUpdateWrapper<LeadReceiveRuleHitDO>()
                .eq(LeadReceiveRuleHitDO::getRuleId, ruleId)
                .eq(LeadReceiveRuleHitDO::getHitDate, day)
                .setSql("mail_count = mail_count + 1")
                .set(LeadReceiveRuleHitDO::getUpdateTime, LocalDateTime.now()));
    }

    private static Platform platformOfDomain(String domain) {
        return ChannelRules.PLATFORMS.stream().filter(p -> SenderCheck.sameOrSub(domain, p.domain())).findFirst().orElse(null);
    }

    private static Map<String, Object> describe(LeadReceiveRuleDO r) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("sender", r.getMatchValue());
        m.put("matchType", r.getMatchType() == LeadConstants.MATCH_BY_ADDRESS ? "地址" : "域名");
        m.put("action", LeadConstants.RULE_ACTIONS.get(r.getAction()));
        m.put("customerId", r.getCustomerId());
        m.put("ownerId", r.getOwnerId());
        m.put("channel", r.getChannel());
        m.put("remark", r.getRemark());
        m.put("status", r.getStatus() == ENABLED ? "启用" : "停用");
        if (r.getSourceLeadId() != null && r.getSourceLeadId() > 0) {
            m.put("sourceLeadId", r.getSourceLeadId());
        }
        return m;
    }

    private static String lower(String s) {
        return s == null ? "" : s.strip().toLowerCase(Locale.ROOT);
    }

    private static long nz(Long v) {
        return v == null ? 0 : v;
    }
}
