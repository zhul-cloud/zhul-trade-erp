package com.zhul.erp.modules.system.service.impl;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.finance.entity.FundTxnDO;
import com.zhul.erp.modules.finance.repository.FundTxnMapper;
import com.zhul.erp.modules.masterdata.constants.CustomerConstants;
import com.zhul.erp.modules.sales.support.PaymentMethods;
import com.zhul.erp.modules.system.dto.BankAccountVO;
import com.zhul.erp.modules.system.dto.SaveBankAccountRequest;
import com.zhul.erp.modules.system.entity.BankAccountDO;
import com.zhul.erp.modules.system.entity.FundAccountBuDO;
import com.zhul.erp.modules.system.entity.FundAccountCurrencyDO;
import com.zhul.erp.modules.system.entity.FundAccountDefaultDO;
import com.zhul.erp.modules.system.repository.BankAccountMapper;
import com.zhul.erp.modules.system.repository.FundAccountBuMapper;
import com.zhul.erp.modules.system.repository.FundAccountCurrencyMapper;
import com.zhul.erp.modules.system.repository.FundAccountDefaultMapper;
import com.zhul.erp.modules.system.service.BankAccountService;
import com.zhul.erp.modules.system.service.BusinessUnitService;
import com.zhul.erp.modules.system.service.LogService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class BankAccountServiceImpl implements BankAccountService {

    private static final String MENU = "资金账户";
    public static final int TYPE_PUBLIC = 1;
    public static final int TYPE_PRIVATE = 2;
    public static final int CHANNEL_BANK = 1;
    public static final int CHANNEL_ALIPAY = 2;
    public static final int CHANNEL_WECHAT = 3;
    /** 平台账户（阿里巴巴、XT、PayPal 等） */
    public static final int CHANNEL_PLATFORM = 4;
    /** 状态（0-停用、1-启用、2-已删除）：已删除的不再显示，也不能再用（audit BUS-122） */
    public static final int STATUS_DELETED = 2;
    private static final String TT = "TT";
    private static final String CNY = "CNY";
    private static final Map<String, String> SCENARIO_NAMES = Map.of(PAY_CORP, "公司对公", PAY_PRIV_BANK, "私对私 · 银行卡",
            PAY_PRIV_ALIPAY, "私对私 · 支付宝", PAY_PRIV_WECHAT, "私对私 · 微信", PAY_REIMBURSE, "报销",
            PAY_PART_TIME, "兼职结算", PAY_FX_IN, "结汇入账");

    private final BankAccountMapper mapper;
    private final FundAccountCurrencyMapper currencyMapper;
    private final FundAccountBuMapper buMapper;
    private final FundAccountDefaultMapper defaultMapper;
    private final FundTxnMapper txnMapper;
    private final LogService logService;
    private final BusinessUnitService businessUnitService;
    private final PaymentMethods paymentMethods;
    private final org.springframework.jdbc.core.JdbcTemplate jdbc;

    /** 一次请求内读到的账户与子表 */
    private record Snapshot(List<BankAccountDO> accounts, Map<Integer, List<FundAccountCurrencyDO>> currencies,
                            Map<Integer, List<Integer>> units, Map<Integer, List<FundAccountDefaultDO>> defaults) {
        List<FundAccountCurrencyDO> cur(Integer id) {
            return currencies.getOrDefault(id, List.of());
        }

        Set<String> codes(Integer id) {
            return cur(id).stream().map(FundAccountCurrencyDO::getCurrencyCode).collect(Collectors.toCollection(LinkedHashSet::new));
        }

        List<Integer> unitsOf(Integer id) {
            return units.getOrDefault(id, List.of());
        }

        List<String> defaults(Integer id, int purpose) {
            return defaults.getOrDefault(id, List.of()).stream().filter(d -> d.getPurpose() == purpose).map(FundAccountDefaultDO::getCode).toList();
        }
    }

    @Override
    public List<BankAccountVO> list() {
        Snapshot s = snapshot();
        return s.accounts().stream()
                .sorted(Comparator.comparing((BankAccountDO a) -> nz(a.getCategory(), CAT_COMPANY)).thenComparing(BankAccountDO::getId))
                .map(a -> toVo(a, s, false)).toList();
    }

    @Override
    public List<BankAccountVO> enabledOptions() {
        Snapshot s = snapshot();
        return s.accounts().stream().filter(a -> Objects.equals(a.getStatus(), 1))
                .sorted(Comparator.comparing((BankAccountDO a) -> nz(a.getCategory(), CAT_COMPANY)).thenComparing(BankAccountDO::getId))
                .map(a -> toVo(a, s, true)).toList();
    }

    @Override
    public BankAccountVO get(Integer id) {
        return toVo(require(id), snapshot(), true);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public BankAccountVO create(SaveBankAccountRequest req) {
        BankAccountDO a = new BankAccountDO();
        a.setTenantId(tenantId());
        a.setStatus(1);
        a.setIsDefault(0);
        Plan plan = apply(a, req);
        mapper.insert(a);
        saveChildren(a, plan, snapshot());
        logService.recordOperateLog(MENU, "新增资金账户", null, logView(a, plan));
        return get(a.getId());
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public BankAccountVO update(Integer id, SaveBankAccountRequest req) {
        BankAccountDO a = require(id);
        Snapshot before = snapshot();
        Map<String, Object> was = logView(a, new Plan(new ArrayList<>(before.codes(id)), before.unitsOf(id),
                before.defaults(id, PURPOSE_RECEIVE), before.defaults(id, PURPOSE_PAY)));
        Plan plan = apply(a, req);
        mapper.updateById(a);
        // 旧字段 business_unit_id 可能要清空，updateById 不写空值
        mapper.update(null, new LambdaUpdateWrapper<BankAccountDO>().set(BankAccountDO::getBusinessUnitId, a.getBusinessUnitId())
                .eq(BankAccountDO::getId, a.getId()));
        saveChildren(a, plan, before);
        logService.recordOperateLog(MENU, "修改资金账户", was, logView(a, plan));
        return get(id);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void setEnabled(Integer id, boolean enabled) {
        BankAccountDO a = require(id);
        a.setStatus(enabled ? 1 : 0);
        a.setIsDefault(0);
        mapper.updateById(a);
        if (!enabled) {
            // 停用时默认用途一并清除（spec system/bank-account「默认账户」）
            defaultMapper.delete(new LambdaQueryWrapper<FundAccountDefaultDO>().eq(FundAccountDefaultDO::getAccountId, id));
        }
        logService.recordOperateLog(MENU, enabled ? "启用资金账户" : "停用资金账户", null,
                Map.of("account", BankAccountService.label(a), "enabled", enabled));
    }

    /** 用到我方资金账户的单据与流水（表、列、名称）；删除前逐个查（audit BUS-122） */
    private static final List<String[]> ACCOUNT_REFS = List.of(
            new String[]{"payment_receipt", "bank_account_id", "收款记录"},
            new String[]{"proforma_invoice_version", "bank_account_id", "PI"},
            new String[]{"fin_payment", "bank_account_id", "付款单"},
            new String[]{"fin_customer_refund", "bank_account_id", "客户退款"},
            new String[]{"fin_fx_settlement", "bank_account_id", "结汇单"},
            new String[]{"fin_fx_settlement", "out_account_id", "结汇单"},
            new String[]{"fin_part_time_settlement", "bank_account_id", "兼职结算"},
            new String[]{"fin_reimbursement", "pay_account_id", "报销单"},
            new String[]{"fin_fund_transfer", "out_account_id", "转账单"},
            new String[]{"fin_fund_transfer", "in_account_id", "转账单"},
            new String[]{"fin_fund_txn", "account_id", "资金流水"},
            new String[]{"fin_fund_reconcile", "account_id", "对账记录"});

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void delete(Integer id) {
        BankAccountDO a = require(id);
        int t = a.getTenantId();
        // 被单据、流水用过的只能停用：删除后这些单据就找不到付款或收款账户了
        Map<String, Long> used = new LinkedHashMap<>();
        for (String[] r : ACCOUNT_REFS) {
            Long n = jdbc.queryForObject("SELECT COUNT(*) FROM `" + r[0] + "` WHERE tenant_id = ? AND `" + r[1] + "` = ?",
                    Long.class, t, id);
            if (n != null && n > 0) {
                used.merge(r[2], n, Long::sum);
            }
        }
        boolean opening = snapshot().cur(id).stream().anyMatch(c -> c.getOpeningBalance() != null && c.getOpeningBalance().signum() != 0);
        if (opening) {
            used.put("期初余额", 1L);
        }
        if (!used.isEmpty()) {
            throw new BizException("这个账户已被" + used.entrySet().stream().map(e -> e.getKey().equals("期初余额") ? "期初余额"
                    : e.getKey() + " " + e.getValue() + " 条").collect(Collectors.joining("、")) + "用过，不能删除，可以停用");
        }
        // 账户表是基础表（只有 status，没有 deleted_at）：标为已删除，不物理删除；子表的币种、事业部、默认用途一并清掉
        a.setStatus(STATUS_DELETED);
        a.setIsDefault(0);
        mapper.updateById(a);
        currencyMapper.delete(new LambdaQueryWrapper<FundAccountCurrencyDO>().eq(FundAccountCurrencyDO::getAccountId, id));
        buMapper.delete(new LambdaQueryWrapper<FundAccountBuDO>().eq(FundAccountBuDO::getAccountId, id));
        defaultMapper.delete(new LambdaQueryWrapper<FundAccountDefaultDO>().eq(FundAccountDefaultDO::getAccountId, id));
        logService.recordOperateLog(MENU, "删除资金账户", Map.of("account", BankAccountService.label(a)), null);
    }

    @Override
    public BankAccountDO defaultFor(Integer businessUnitId, String currencyCode) {
        BankAccountDO a = receiveDefault(TT, currencyCode, businessUnitId);
        return a != null && hasBankInfo(a) ? a : null;
    }

    @Override
    public BankAccountDO receiveDefault(String methodCode, String currencyCode, Integer businessUnitId) {
        if (!StringUtils.hasText(methodCode) || !StringUtils.hasText(currencyCode)) {
            return null;
        }
        Snapshot s = snapshot();
        boolean units = businessUnitService.enabled();
        return s.accounts().stream()
                .filter(a -> Objects.equals(a.getStatus(), 1) && Objects.equals(a.getCanReceive(), 1))
                .filter(a -> s.defaults(a.getId(), PURPOSE_RECEIVE).contains(methodCode.trim()))
                .filter(a -> s.codes(a.getId()).contains(currencyCode))
                .filter(a -> !units || businessUnitId == null || s.unitsOf(a.getId()).isEmpty() || s.unitsOf(a.getId()).contains(businessUnitId))
                // 指定了该事业部的账户优先于「全部事业部」的账户：适用全部的平台账户不能抢走别的事业部的默认账户（BUS-119）
                .min(Comparator.comparing((BankAccountDO a) -> units && businessUnitId != null && s.unitsOf(a.getId()).isEmpty())
                        .thenComparing(BankAccountDO::getId)).orElse(null);
    }

    @Override
    public BankAccountDO payDefault(String scenario, Integer businessUnitId) {
        if (!StringUtils.hasText(scenario)) {
            return null;
        }
        Snapshot s = snapshot();
        boolean units = businessUnitService.enabled();
        // 指定了事业部的账户优先，「全部事业部」的兜底；单据没有事业部时只认全部事业部的（BUS-123）
        return s.accounts().stream()
                .filter(a -> Objects.equals(a.getStatus(), 1) && s.defaults(a.getId(), PURPOSE_PAY).contains(scenario))
                .filter(a -> !units || s.unitsOf(a.getId()).isEmpty()
                        || businessUnitId != null && s.unitsOf(a.getId()).contains(businessUnitId))
                .min(Comparator.comparing((BankAccountDO a) -> units && s.unitsOf(a.getId()).isEmpty())
                        .thenComparing(BankAccountDO::getId)).orElse(null);
    }

    @Override
    public BankAccountDO requireEnabled(Integer id) {
        BankAccountDO a = id == null ? null : mapper.selectById(id);
        if (a == null || !Objects.equals(a.getTenantId(), tenantId()) || !Objects.equals(a.getStatus(), 1)) {
            throw new BizException("资金账户不存在或已停用，请重新选择");
        }
        return a;
    }

    @Override
    public BankAccountDO requireReceive(Integer id, String currencyCode) {
        if (id == null) {
            throw new BizException("请选择收款账户");
        }
        BankAccountDO a = requireEnabled(id);
        if (!Objects.equals(a.getCanReceive(), 1)) {
            throw new BizException("「" + BankAccountService.label(a) + "」不用于收款，请换一个账户");
        }
        if (currencyCode != null && !supports(id, currencyCode)) {
            throw new BizException("「" + BankAccountService.label(a) + "」没有 " + currencyCode + "，请换一个账户或先在资金账户里加上这个币种");
        }
        return a;
    }

    @Override
    public BankAccountDO requirePay(Integer id) {
        if (id == null) {
            throw new BizException("请选择付款账户");
        }
        BankAccountDO a = requireEnabled(id);
        if (!Objects.equals(a.getCanPay(), 1)) {
            throw new BizException("「" + BankAccountService.label(a) + "」不用于付款，请换一个账户");
        }
        return a;
    }

    @Override
    public BankAccountDO requirePiAccount(Integer id) {
        BankAccountDO a = requireReceive(id, null);
        if (!hasBankInfo(a)) {
            throw new BizException("「" + BankAccountService.label(a) + "」没有填收款信息，不能用在 PI 上");
        }
        return a;
    }

    @Override
    public Set<String> currencies(Integer accountId) {
        if (accountId == null) {
            return Set.of();
        }
        return currencyMapper.selectList(new LambdaQueryWrapper<FundAccountCurrencyDO>().eq(FundAccountCurrencyDO::getAccountId, accountId))
                .stream().map(FundAccountCurrencyDO::getCurrencyCode).collect(Collectors.toCollection(LinkedHashSet::new));
    }

    @Override
    public boolean supports(Integer accountId, String currencyCode) {
        return currencyCode != null && currencies(accountId).contains(currencyCode);
    }

    @Override
    public List<Integer> units(Integer accountId) {
        if (accountId == null) {
            return List.of();
        }
        return buMapper.selectList(new LambdaQueryWrapper<FundAccountBuDO>().eq(FundAccountBuDO::getAccountId, accountId))
                .stream().map(FundAccountBuDO::getBusinessUnitId).sorted().toList();
    }

    @Override
    public boolean covers(Integer accountId, Integer businessUnitId) {
        if (businessUnitId == null || !businessUnitService.enabled()) {
            return true;
        }
        List<Integer> u = units(accountId);
        return u.isEmpty() || u.contains(businessUnitId);
    }

    @Override
    public Integer singleUnit(Integer accountId) {
        List<Integer> u = units(accountId);
        return u.size() == 1 ? u.get(0) : null;
    }

    // ---------------------------------------------------------------- 保存

    private record Plan(List<String> currencies, List<Integer> units, List<String> receive, List<String> pay) {
    }

    private Plan apply(BankAccountDO a, SaveBankAccountRequest r) {
        int category = r.getCategory() == null ? legacyCategory(r) : r.getCategory();
        if (category != CAT_PLATFORM && category != CAT_PERSONAL && category != CAT_COMPANY) {
            throw new BizException("请选择账户分类");
        }
        int channel = r.getPayChannel() == null ? CHANNEL_BANK : r.getPayChannel();
        if (category == CAT_PLATFORM) {
            channel = CHANNEL_PLATFORM;
        } else if (category == CAT_COMPANY) {
            if (channel != CHANNEL_BANK) {
                throw new BizException("支付宝、微信账户只能是个人账户");
            }
        } else if (channel != CHANNEL_BANK && channel != CHANNEL_ALIPAY && channel != CHANNEL_WECHAT) {
            throw new BizException("个人账户请选择银行卡、支付宝或微信");
        }
        boolean receive = r.getCanReceive() == null || r.getCanReceive();
        boolean pay = r.getCanPay() == null || r.getCanPay();
        if (!receive && !pay) {
            throw new BizException("用途至少选收款或付款中的一个");
        }
        String alias = trim(r.getAlias());
        String bankName = trim(r.getBankName());
        String accountName = trim(r.getAccountName());
        String accountNo = trim(r.getAccountNo());
        String platform = "";
        if (category == CAT_PLATFORM) {
            if (StringUtils.hasText(r.getPlatformMethod())) {
                platform = paymentMethods.online(r.getPlatformMethod()).code();
            }
            if (alias.isEmpty()) {
                throw new BizException("请填写平台账户的名称，如「阿里巴巴」");
            }
            if (bankName.isEmpty()) {
                bankName = alias;
            }
        } else if (channel == CHANNEL_ALIPAY || channel == CHANNEL_WECHAT) {
            bankName = channel == CHANNEL_ALIPAY ? "支付宝" : "微信";
            if (accountName.isEmpty() || accountNo.isEmpty()) {
                throw new BizException("请填写账户名称和账号");
            }
        } else {
            if (bankName.isEmpty() || accountName.isEmpty() || accountNo.isEmpty()) {
                throw new BizException(category == CAT_COMPANY ? "公司账户请填写银行名称、户名和账号" : "银行卡请填写银行名称、户名和账号");
            }
            if (!accountNo.matches("^[A-Za-z0-9 -]{4,64}$")) {
                throw new BizException("账号只能包含字母、数字、空格与连字符，4–64 位");
            }
        }
        List<String> currencies = currenciesOf(r);
        List<Integer> units = unitsOf(r);
        List<String> receiveMethods = distinct(r.getReceiveMethods());
        List<String> payScenarios = distinct(r.getPayScenarios());
        if (!receive && !receiveMethods.isEmpty()) {
            throw new BizException("不用于收款的账户不能设默认收款方式");
        }
        for (String m : receiveMethods) {
            paymentMethods.any(m);
        }
        for (String sc : payScenarios) {
            checkScenario(sc, category, channel, receive, pay, currencies);
        }
        a.setCategory(category);
        a.setAlias(alias);
        a.setCanReceive(receive ? 1 : 0);
        a.setCanPay(pay ? 1 : 0);
        a.setPurposeNote(trim(r.getPurposeNote()));
        a.setAccountType(category == CAT_PERSONAL ? TYPE_PRIVATE : TYPE_PUBLIC);
        a.setPayChannel(channel);
        a.setPlatformMethod(platform);
        a.setCurrencyCode(currencies.get(0));
        a.setBusinessUnitId(units.size() == 1 ? units.get(0) : null);
        a.setBankName(bankName);
        a.setAccountName(accountName);
        a.setAccountNo(accountNo);
        a.setSwiftCode(trim(r.getSwiftCode()).toUpperCase(Locale.ROOT));
        a.setCountry(trim(r.getCountry()));
        a.setBankAddress(trim(r.getBankAddress()));
        a.setBankCode(trim(r.getBankCode()));
        a.setBranchCode(trim(r.getBranchCode()));
        a.setRemark(trim(r.getRemark()));
        return new Plan(currencies, units, receiveMethods, payScenarios);
    }

    /** 旧页面只传账户类型与渠道 */
    private static int legacyCategory(SaveBankAccountRequest r) {
        if (Objects.equals(r.getPayChannel(), CHANNEL_PLATFORM)) {
            return CAT_PLATFORM;
        }
        return Objects.equals(r.getAccountType(), TYPE_PRIVATE) ? CAT_PERSONAL : CAT_COMPANY;
    }

    private static void checkScenario(String sc, int category, int channel, boolean receive, boolean pay, List<String> currencies) {
        if (!SCENARIO_NAMES.containsKey(sc)) {
            throw new BizException("默认付款场景不正确：" + sc);
        }
        String name = SCENARIO_NAMES.get(sc);
        if (PAY_FX_IN.equals(sc)) {
            if (!receive || !currencies.contains(CNY)) {
                throw new BizException("「结汇入账」的默认账户须能收款、有人民币");
            }
            return;
        }
        if (!pay) {
            throw new BizException("不用于付款的账户不能设为「" + name + "」的默认账户");
        }
        boolean ok = switch (sc) {
            case PAY_CORP -> category == CAT_COMPANY;
            case PAY_PRIV_BANK -> category == CAT_PERSONAL && channel == CHANNEL_BANK;
            case PAY_PRIV_ALIPAY -> category == CAT_PERSONAL && channel == CHANNEL_ALIPAY;
            case PAY_PRIV_WECHAT -> category == CAT_PERSONAL && channel == CHANNEL_WECHAT;
            case PAY_REIMBURSE -> category != CAT_PLATFORM && channel == CHANNEL_BANK;
            case PAY_PART_TIME -> category == CAT_PERSONAL;
            default -> false;
        };
        if (!ok) {
            throw new BizException(switch (sc) {
                case PAY_CORP -> "「公司对公」只能设在公司账户";
                case PAY_PRIV_BANK, PAY_PRIV_ALIPAY, PAY_PRIV_WECHAT -> "「" + name + "」只能设在同渠道的个人账户";
                case PAY_REIMBURSE -> "「报销」只能设在银行卡账户";
                default -> "「兼职结算」只能设在个人账户";
            });
        }
    }

    private List<String> currenciesOf(SaveBankAccountRequest r) {
        List<String> raw = r.getCurrencyCodes() != null && !r.getCurrencyCodes().isEmpty() ? r.getCurrencyCodes()
                : StringUtils.hasText(r.getCurrencyCode()) ? List.of(r.getCurrencyCode()) : List.of();
        List<String> out = new ArrayList<>(raw.size());
        for (String c : raw) {
            String code = c == null ? "" : c.trim().toUpperCase(Locale.ROOT);
            if (!CustomerConstants.CURRENCIES.contains(code)) {
                throw new BizException("不支持的币种：" + c);
            }
            if (!out.contains(code)) {
                out.add(code);
            }
        }
        if (out.isEmpty()) {
            throw new BizException("请选择币种");
        }
        return out;
    }

    private List<Integer> unitsOf(SaveBankAccountRequest r) {
        if (!businessUnitService.enabled()) {
            return List.of();
        }
        List<Integer> raw = r.getBusinessUnitIds() != null ? r.getBusinessUnitIds()
                : r.getBusinessUnitId() != null ? List.of(r.getBusinessUnitId()) : List.of();
        List<Integer> out = new ArrayList<>(raw.size());
        for (Integer u : raw) {
            Integer id = businessUnitService.require(u);
            if (!out.contains(id)) {
                out.add(id);
            }
        }
        return out.stream().sorted().toList();
    }

    /** 写币种、适用事业部、默认用途；检查默认冲突与去掉的币种 */
    private void saveChildren(BankAccountDO a, Plan plan, Snapshot before) {
        Integer id = a.getId();
        int t = a.getTenantId();
        // 币种：去掉的币种不能有期初或流水
        for (FundAccountCurrencyDO c : before.cur(id)) {
            if (plan.currencies().contains(c.getCurrencyCode())) {
                continue;
            }
            boolean used = c.getOpeningBalance() != null && c.getOpeningBalance().signum() != 0
                    || txnMapper.selectCount(new LambdaQueryWrapper<FundTxnDO>().eq(FundTxnDO::getTenantId, t)
                    .eq(FundTxnDO::getAccountId, id).eq(FundTxnDO::getCurrencyCode, c.getCurrencyCode())
                    .isNull(FundTxnDO::getDeletedAt)) > 0;
            if (used) {
                throw new BizException(c.getCurrencyCode() + " 已有期初余额或流水，不能去掉这个币种");
            }
            currencyMapper.deleteById(c.getId());
        }
        Set<String> had = before.codes(id);
        for (String code : plan.currencies()) {
            if (!had.contains(code)) {
                FundAccountCurrencyDO c = new FundAccountCurrencyDO();
                c.setTenantId(t);
                c.setAccountId(id);
                c.setCurrencyCode(code);
                c.setOpeningBalance(BigDecimal.ZERO.setScale(2));
                currencyMapper.insert(c);
            }
        }
        buMapper.delete(new LambdaQueryWrapper<FundAccountBuDO>().eq(FundAccountBuDO::getAccountId, id));
        for (Integer u : plan.units()) {
            FundAccountBuDO b = new FundAccountBuDO();
            b.setTenantId(t);
            b.setAccountId(id);
            b.setBusinessUnitId(u);
            buMapper.insert(b);
        }
        defaultMapper.delete(new LambdaQueryWrapper<FundAccountDefaultDO>().eq(FundAccountDefaultDO::getAccountId, id));
        if (Objects.equals(a.getStatus(), 1)) {
            requireNoConflict(a, plan, before);
            insertDefaults(t, id, PURPOSE_RECEIVE, plan.receive());
            insertDefaults(t, id, PURPOSE_PAY, plan.pay());
        }
    }

    private void insertDefaults(int t, Integer id, int purpose, List<String> codes) {
        for (String code : codes) {
            FundAccountDefaultDO d = new FundAccountDefaultDO();
            d.setTenantId(t);
            d.setAccountId(id);
            d.setPurpose(purpose);
            d.setCode(code);
            defaultMapper.insert(d);
        }
    }

    /**
     * 同一组「付款方式 + 币种 + 事业部」只能有一个默认收款账户；同一组「付款场景 + 事业部」只能有一个默认付款账户
     * （事业部财务独立核算，各事业部可以有自己的付款卡，BUS-123）。
     * 「全部事业部」的账户只作兜底：与指定了事业部的账户不算冲突，查找时指定的优先（BUS-119）。
     */
    private void requireNoConflict(BankAccountDO a, Plan plan, Snapshot s) {
        boolean units = businessUnitService.enabled();
        Map<Integer, String> unitNames = units ? businessUnitService.names() : Map.of();
        for (BankAccountDO o : s.accounts()) {
            if (o.getId().equals(a.getId()) || !Objects.equals(o.getStatus(), 1)) {
                continue;
            }
            for (String m : plan.receive()) {
                if (!s.defaults(o.getId(), PURPOSE_RECEIVE).contains(m)) {
                    continue;
                }
                List<String> shared = plan.currencies().stream().filter(s.codes(o.getId())::contains).toList();
                if (shared.isEmpty()) {
                    continue;
                }
                List<Integer> ou = s.unitsOf(o.getId());
                if (overlap(units, plan.units(), ou)) {
                    String unit = units ? " · " + unitName(plan.units(), ou, unitNames) : "";
                    throw new BizException(methodName(m) + " · " + shared.get(0) + unit + " 已由「" + BankAccountService.label(o) + "」设为默认");
                }
            }
            for (String sc : plan.pay()) {
                if (!s.defaults(o.getId(), PURPOSE_PAY).contains(sc)) {
                    continue;
                }
                List<Integer> ou = s.unitsOf(o.getId());
                if (overlap(units, plan.units(), ou)) {
                    throw new BizException("「" + SCENARIO_NAMES.get(sc) + "」" + unitText(units, plan.units(), ou, unitNames)
                            + "已由「" + BankAccountService.label(o) + "」设为默认");
                }
            }
        }
    }

    /** 两个账户的适用事业部是否重叠：都是全部事业部，或有共同的事业部；全部事业部与指定事业部不算重叠（只作兜底） */
    private static boolean overlap(boolean units, List<Integer> mine, List<Integer> other) {
        return !units || mine.isEmpty() && other.isEmpty() || mine.stream().anyMatch(other::contains);
    }

    private static String unitName(List<Integer> mine, List<Integer> other, Map<Integer, String> names) {
        if (mine.isEmpty()) {
            return other.isEmpty() ? "全部事业部" : names.getOrDefault(other.get(0), "");
        }
        return names.getOrDefault(mine.stream().filter(u -> other.isEmpty() || other.contains(u)).findFirst().orElse(mine.get(0)), "");
    }

    /** 付款冲突提示里的事业部：「（中国制造网事业部）」；未启用事业部时为空 */
    private static String unitText(boolean units, List<Integer> mine, List<Integer> other, Map<Integer, String> names) {
        return units ? "（" + unitName(mine, other, names) + "）" : "";
    }

    private String methodName(String code) {
        try {
            return paymentMethods.any(code).name();
        } catch (BizException e) {
            return code;
        }
    }

    // ---------------------------------------------------------------- 读取

    private Snapshot snapshot() {
        int t = tenantId();
        List<BankAccountDO> accounts = mapper.selectList(new LambdaQueryWrapper<BankAccountDO>().eq(BankAccountDO::getTenantId, t)
                .ne(BankAccountDO::getStatus, STATUS_DELETED));
        Map<Integer, List<FundAccountCurrencyDO>> cur = new HashMap<>();
        currencyMapper.selectList(new LambdaQueryWrapper<FundAccountCurrencyDO>().eq(FundAccountCurrencyDO::getTenantId, t)
                        .orderByAsc(FundAccountCurrencyDO::getId))
                .forEach(c -> cur.computeIfAbsent(c.getAccountId(), k -> new ArrayList<>()).add(c));
        Map<Integer, List<Integer>> units = new HashMap<>();
        buMapper.selectList(new LambdaQueryWrapper<FundAccountBuDO>().eq(FundAccountBuDO::getTenantId, t))
                .forEach(b -> units.computeIfAbsent(b.getAccountId(), k -> new ArrayList<>()).add(b.getBusinessUnitId()));
        units.values().forEach(l -> l.sort(Comparator.naturalOrder()));
        Map<Integer, List<FundAccountDefaultDO>> defaults = new HashMap<>();
        defaultMapper.selectList(new LambdaQueryWrapper<FundAccountDefaultDO>().eq(FundAccountDefaultDO::getTenantId, t)
                        .orderByAsc(FundAccountDefaultDO::getId))
                .forEach(d -> defaults.computeIfAbsent(d.getAccountId(), k -> new ArrayList<>()).add(d));
        return new Snapshot(accounts, cur, units, defaults);
    }

    private static boolean hasBankInfo(BankAccountDO a) {
        return StringUtils.hasText(a.getAccountNo()) && StringUtils.hasText(a.getBankName())
                && !Objects.equals(a.getPayChannel(), CHANNEL_ALIPAY) && !Objects.equals(a.getPayChannel(), CHANNEL_WECHAT);
    }

    private BankAccountDO require(Integer id) {
        BankAccountDO a = id == null ? null : mapper.selectById(id);
        if (a == null || !Objects.equals(a.getTenantId(), tenantId()) || Objects.equals(a.getStatus(), STATUS_DELETED)) {
            throw new BizException("资金账户不存在");
        }
        return a;
    }

    /** 日志里账号脱敏 */
    private static Map<String, Object> logView(BankAccountDO a, Plan p) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("account", BankAccountService.label(a));
        m.put("bankName", a.getBankName());
        m.put("accountNo", BankAccountService.mask(a.getAccountNo()));
        m.put("currencies", String.join("、", p.currencies()));
        m.put("units", p.units());
        m.put("receive", p.receive());
        m.put("pay", p.pay());
        m.put("enabled", Objects.equals(a.getStatus(), 1));
        return m;
    }

    private static BankAccountVO toVo(BankAccountDO a, Snapshot s, boolean full) {
        BankAccountVO vo = new BankAccountVO();
        vo.setId(a.getId());
        vo.setCategory(nz(a.getCategory(), CAT_COMPANY));
        vo.setAlias(a.getAlias() == null ? "" : a.getAlias());
        vo.setLabel(BankAccountService.label(a));
        vo.setCanReceive(Objects.equals(a.getCanReceive(), 1));
        vo.setCanPay(Objects.equals(a.getCanPay(), 1));
        vo.setPurposeNote(a.getPurposeNote() == null ? "" : a.getPurposeNote());
        vo.setCurrencies(s.cur(a.getId()).stream().map(c -> {
            BankAccountVO.CurrencyLine l = new BankAccountVO.CurrencyLine();
            l.setCurrencyCode(c.getCurrencyCode());
            l.setOpeningBalance(c.getOpeningBalance());
            return l;
        }).toList());
        vo.setBusinessUnitIds(s.unitsOf(a.getId()));
        vo.setReceiveMethods(s.defaults(a.getId(), PURPOSE_RECEIVE));
        vo.setPayScenarios(s.defaults(a.getId(), PURPOSE_PAY));
        vo.setAccountType(a.getAccountType() == null ? TYPE_PUBLIC : a.getAccountType());
        vo.setPayChannel(a.getPayChannel() == null ? CHANNEL_BANK : a.getPayChannel());
        vo.setPlatformMethod(a.getPlatformMethod() == null ? "" : a.getPlatformMethod());
        List<String> codes = new ArrayList<>(s.codes(a.getId()));
        vo.setCurrencyCode(codes.isEmpty() ? a.getCurrencyCode() : codes.get(0));
        vo.setBankName(a.getBankName());
        vo.setAccountName(a.getAccountName());
        vo.setAccountNo(full ? a.getAccountNo() : null);
        vo.setAccountNoMasked(BankAccountService.mask(a.getAccountNo()));
        vo.setSwiftCode(a.getSwiftCode());
        vo.setCountry(a.getCountry());
        vo.setBankAddress(a.getBankAddress());
        vo.setBankCode(a.getBankCode());
        vo.setBranchCode(a.getBranchCode());
        vo.setRemark(a.getRemark());
        vo.setBusinessUnitId(a.getBusinessUnitId());
        vo.setIsDefault(!vo.getReceiveMethods().isEmpty() || !vo.getPayScenarios().isEmpty());
        vo.setEnabled(Objects.equals(a.getStatus(), 1));
        vo.setUpdateTime(a.getUpdateTime());
        vo.setUpdateBy(a.getUpdateBy());
        return vo;
    }

    private static List<String> distinct(List<String> in) {
        if (in == null) {
            return List.of();
        }
        return in.stream().filter(StringUtils::hasText).map(String::trim).distinct().toList();
    }

    private static int nz(Integer v, int d) {
        return v == null ? d : v;
    }

    private static String trim(String s) {
        return s == null ? "" : s.trim();
    }

    private static int tenantId() {
        Integer t = TenantContext.getTenantId();
        return t == null ? 0 : t;
    }
}
