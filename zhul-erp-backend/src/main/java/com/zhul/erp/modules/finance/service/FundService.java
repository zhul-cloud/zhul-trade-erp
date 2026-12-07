package com.zhul.erp.modules.finance.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.framework.security.PermissionChecker;
import com.zhul.erp.modules.attachment.service.AttachmentService;
import com.zhul.erp.modules.finance.constants.FundConstants;
import com.zhul.erp.modules.finance.dto.FundBalanceVO;
import com.zhul.erp.modules.finance.dto.FundLedgerQuery;
import com.zhul.erp.modules.finance.dto.FundLedgerVO;
import com.zhul.erp.modules.finance.dto.FundReconcileVO;
import com.zhul.erp.modules.finance.dto.FundSettingsVO;
import com.zhul.erp.modules.finance.dto.FundTransferQuery;
import com.zhul.erp.modules.finance.dto.FundTransferVO;
import com.zhul.erp.modules.finance.dto.FundTxnVO;
import com.zhul.erp.modules.finance.dto.SaveFundReconcileRequest;
import com.zhul.erp.modules.finance.dto.SaveFundSettingsRequest;
import com.zhul.erp.modules.finance.dto.SaveFundTransferRequest;
import com.zhul.erp.modules.finance.entity.FundReconcileDO;
import com.zhul.erp.modules.finance.entity.FundTransferDO;
import com.zhul.erp.modules.finance.entity.FundTxnDO;
import com.zhul.erp.modules.finance.repository.FundReconcileMapper;
import com.zhul.erp.modules.finance.repository.FundTransferMapper;
import com.zhul.erp.modules.finance.repository.FundTxnMapper;
import com.zhul.erp.modules.finance.support.FundLedger;
import com.zhul.erp.modules.sales.support.PiStore;
import com.zhul.erp.modules.system.constants.DocumentType;
import com.zhul.erp.modules.system.doclog.DocLogs;
import com.zhul.erp.modules.system.entity.BankAccountDO;
import com.zhul.erp.modules.system.entity.FundAccountBuDO;
import com.zhul.erp.modules.system.entity.FundAccountCurrencyDO;
import com.zhul.erp.modules.system.entity.SysConfigDO;
import com.zhul.erp.modules.system.repository.BankAccountMapper;
import com.zhul.erp.modules.system.repository.FundAccountBuMapper;
import com.zhul.erp.modules.system.repository.FundAccountCurrencyMapper;
import com.zhul.erp.modules.system.repository.SysConfigMapper;
import com.zhul.erp.modules.system.service.BankAccountService;
import com.zhul.erp.modules.system.service.DocumentNumberService;
import com.zhul.erp.modules.system.service.ExchangeRateService;
import com.zhul.erp.modules.system.service.LogService;
import com.zhul.erp.modules.inquiry.support.CurrentUserResolver;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 资金余额、账户流水、转账单（ZZ）、对账、起算日与期初（openspec fund-accounts finance/fund-ledger）。
 * 余额 = 期初 + 截至当天的流水合计；折合人民币用系统汇率，HALF_UP 两位。
 */
@Service
@RequiredArgsConstructor
public class FundService {

    private static final String MENU_BALANCE = "资金余额";
    private static final String MENU_TRANSFER = "转账管理";
    private static final String CNY = "CNY";
    public static final String PERM_TRANSFER = "finance:fund:transfer";
    public static final String PERM_RECONCILE = "finance:fund:reconcile";
    private static final Set<Integer> INCOME_TYPES = Set.of(FundConstants.TXN_RECEIPT, FundConstants.TXN_SUPPLIER_REFUND,
            FundConstants.TXN_FX_IN, FundConstants.TXN_TRANSFER_IN);

    private final FundLedger ledger;
    private final FundTxnMapper txnMapper;
    private final FundTransferMapper transferMapper;
    private final FundReconcileMapper reconcileMapper;
    private final BankAccountMapper accountMapper;
    private final FundAccountCurrencyMapper currencyMapper;
    private final FundAccountBuMapper buMapper;
    private final SysConfigMapper configMapper;
    private final BankAccountService accounts;
    private final ExchangeRateService exchangeRateService;
    private final DocumentNumberService documentNumberService;
    private final AttachmentService attachments;
    private final DocLogs docLogs;
    private final LogService logService;
    private final PermissionChecker perm;
    private final CurrentUserResolver currentUser;

    // ---------------------------------------------------------------- 资金余额

    public FundBalanceVO balances(LocalDate asOf) {
        LocalDate day = asOf == null ? LocalDate.now() : asOf;
        int t = PiStore.tenantId();
        FundBalanceVO vo = new FundBalanceVO();
        vo.setStartDate(ledger.startDate());
        vo.setAsOf(day);
        Map<Integer, BankAccountDO> byId = accountMapper.selectList(new LambdaQueryWrapper<BankAccountDO>()
                .eq(BankAccountDO::getTenantId, t)).stream().collect(Collectors.toMap(BankAccountDO::getId, a -> a));
        Map<Integer, List<FundAccountCurrencyDO>> cur = new HashMap<>();
        currencyMapper.selectList(new LambdaQueryWrapper<FundAccountCurrencyDO>().eq(FundAccountCurrencyDO::getTenantId, t)
                        .orderByAsc(FundAccountCurrencyDO::getId))
                .forEach(c -> cur.computeIfAbsent(c.getAccountId(), k -> new ArrayList<>()).add(c));
        Map<Integer, List<Integer>> units = new HashMap<>();
        buMapper.selectList(new LambdaQueryWrapper<FundAccountBuDO>().eq(FundAccountBuDO::getTenantId, t))
                .forEach(b -> units.computeIfAbsent(b.getAccountId(), k -> new ArrayList<>()).add(b.getBusinessUnitId()));
        Map<String, BigDecimal> moves = movementTo(t, day);
        Map<String, FundReconcileDO> lastRec = latestReconciles(t, day);
        Map<String, BigDecimal> rates = new HashMap<>();
        BigDecimal total = BigDecimal.ZERO.setScale(2);
        List<FundBalanceVO.Account> rows = new ArrayList<>();
        List<BankAccountDO> sorted = byId.values().stream()
                .sorted(Comparator.comparing((BankAccountDO a) -> a.getCategory() == null ? 3 : a.getCategory()).thenComparing(BankAccountDO::getId))
                .toList();
        for (BankAccountDO a : sorted) {
            boolean enabled = Objects.equals(a.getStatus(), 1);
            FundBalanceVO.Account row = new FundBalanceVO.Account();
            row.setAccountId(a.getId());
            row.setCategory(a.getCategory());
            row.setLabel(BankAccountService.label(a));
            row.setPurposeNote(a.getPurposeNote());
            row.setBusinessUnitIds(units.getOrDefault(a.getId(), List.of()));
            row.setEnabled(enabled);
            List<FundBalanceVO.Line> lines = new ArrayList<>();
            BigDecimal accountCny = BigDecimal.ZERO.setScale(2);
            for (FundAccountCurrencyDO c : cur.getOrDefault(a.getId(), List.of())) {
                String key = a.getId() + "|" + c.getCurrencyCode();
                FundBalanceVO.Line l = new FundBalanceVO.Line();
                l.setCurrencyCode(c.getCurrencyCode());
                l.setOpeningBalance(FundLedger.scale(c.getOpeningBalance()));
                l.setBalance(l.getOpeningBalance().add(moves.getOrDefault(key, BigDecimal.ZERO)).setScale(2, RoundingMode.HALF_UP));
                BigDecimal rate = rates.computeIfAbsent(c.getCurrencyCode(), this::rate);
                l.setRate(rate);
                l.setBalanceCny(rate == null ? null : l.getBalance().multiply(rate).setScale(2, RoundingMode.HALF_UP));
                FundReconcileDO r = lastRec.get(key);
                if (r != null) {
                    l.setLastReconcileDate(r.getReconcileDate());
                    l.setLastReconcileBalance(r.getActualBalance());
                    l.setTxnSinceReconcile(Math.toIntExact(txnMapper.selectCount(new LambdaQueryWrapper<FundTxnDO>()
                            .eq(FundTxnDO::getTenantId, t).eq(FundTxnDO::getAccountId, a.getId())
                            .eq(FundTxnDO::getCurrencyCode, c.getCurrencyCode())
                            .le(FundTxnDO::getTxnDate, r.getReconcileDate()).gt(FundTxnDO::getCreateTime, r.getCreateTime())
                            .ne(FundTxnDO::getSourceType, FundConstants.SRC_RECONCILE).isNull(FundTxnDO::getDeletedAt))));
                } else {
                    l.setTxnSinceReconcile(0);
                }
                if (l.getBalanceCny() != null) {
                    accountCny = accountCny.add(l.getBalanceCny());
                }
                lines.add(l);
            }
            // 停用账户余额为 0 时不再显示
            if (!enabled && lines.stream().allMatch(l -> l.getBalance().signum() == 0)) {
                continue;
            }
            row.setLines(lines);
            row.setTotalCny(accountCny);
            total = total.add(accountCny);
            rows.add(row);
        }
        vo.setAccounts(rows);
        vo.setTotalCny(total);
        return vo;
    }

    /** 截至某日的流水合计，键为「账户|币种」 */
    private Map<String, BigDecimal> movementTo(int t, LocalDate day) {
        Map<String, BigDecimal> out = new HashMap<>();
        txnMapper.selectMaps(new com.baomidou.mybatisplus.core.conditions.query.QueryWrapper<FundTxnDO>()
                        .select("account_id", "currency_code", "COALESCE(SUM(amount), 0) AS total")
                        .eq("tenant_id", t).le("txn_date", day).isNull("deleted_at")
                        .groupBy("account_id", "currency_code"))
                .forEach(m -> out.put(m.get("account_id") + "|" + m.get("currency_code"), new BigDecimal(m.get("total").toString())));
        return out;
    }

    private Map<String, FundReconcileDO> latestReconciles(int t, LocalDate day) {
        Map<String, FundReconcileDO> out = new HashMap<>();
        reconcileMapper.selectList(new LambdaQueryWrapper<FundReconcileDO>().eq(FundReconcileDO::getTenantId, t)
                        .eq(FundReconcileDO::getStatus, FundConstants.DOC_VALID).le(FundReconcileDO::getReconcileDate, day)
                        .isNull(FundReconcileDO::getDeletedAt)
                        .orderByAsc(FundReconcileDO::getReconcileDate).orderByAsc(FundReconcileDO::getId))
                .forEach(r -> out.put(r.getAccountId() + "|" + r.getCurrencyCode(), r));
        return out;
    }

    private BigDecimal rate(String currency) {
        if (CNY.equals(currency)) {
            return BigDecimal.ONE;
        }
        try {
            return exchangeRateService.require(currency).rate();
        } catch (BizException e) {
            return null;
        }
    }

    // ---------------------------------------------------------------- 账户流水

    public FundLedgerVO ledger(FundLedgerQuery q) {
        BankAccountDO a = requireAccount(q.getAccountId());
        String currency = currency(q.getCurrencyCode());
        FundAccountCurrencyDO c = requireCurrency(a, currency);
        LocalDate start = ledger.startDate();
        LocalDate from = q.getDateFrom() != null ? q.getDateFrom() : start != null ? start : LocalDate.now().withDayOfMonth(1);
        LocalDate to = q.getDateTo() != null ? q.getDateTo() : LocalDate.now();
        if (to.isBefore(from)) {
            throw new BizException("结束日期不能早于开始日期");
        }
        BigDecimal opening = FundLedger.scale(c.getOpeningBalance()).add(ledger.movement(a.getId(), currency, from.minusDays(1)));
        List<FundTxnDO> rows = txnMapper.selectList(new LambdaQueryWrapper<FundTxnDO>()
                .eq(FundTxnDO::getTenantId, PiStore.tenantId()).eq(FundTxnDO::getAccountId, a.getId())
                .eq(FundTxnDO::getCurrencyCode, currency).ge(FundTxnDO::getTxnDate, from).le(FundTxnDO::getTxnDate, to)
                .isNull(FundTxnDO::getDeletedAt)
                .orderByAsc(FundTxnDO::getTxnDate).orderByAsc(FundTxnDO::getId));
        BigDecimal income = BigDecimal.ZERO;
        BigDecimal expense = BigDecimal.ZERO;
        BigDecimal adjust = BigDecimal.ZERO;
        BigDecimal running = opening;
        List<FundTxnVO> vos = new ArrayList<>(rows.size());
        for (FundTxnDO x : rows) {
            // 方向按单据类型定（冲销流水跟原单同方向、金额为负），表格的收入、支出、调整列与顶部算式一致
            int direction;
            if (x.getTxnType() == FundConstants.TXN_ADJUST) {
                adjust = adjust.add(x.getAmount());
                direction = 3;
            } else if (INCOME_TYPES.contains(x.getTxnType())) {
                income = income.add(x.getAmount());
                direction = 1;
            } else {
                expense = expense.subtract(x.getAmount());
                direction = 2;
            }
            running = running.add(x.getAmount());
            FundTxnVO v = new FundTxnVO();
            v.setDirection(direction);
            v.setId(x.getId());
            v.setTxnDate(x.getTxnDate());
            v.setTxnType(x.getTxnType());
            v.setTxnTypeName(FundConstants.TXN_NAMES.get(x.getTxnType()));
            v.setAmount(x.getAmount());
            v.setBalance(running);
            v.setSourceType(x.getSourceType());
            v.setSourceId(x.getSourceId());
            v.setSourceNo(x.getSourceNo());
            v.setCounterparty(x.getCounterparty());
            v.setBusinessUnitId(x.getBusinessUnitId());
            v.setNote(x.getNote());
            v.setReversal(x.getReversalOf() != null);
            v.setCreateTime(x.getCreateTime());
            v.setCreateBy(x.getCreateBy());
            vos.add(v);
        }
        // 列表按日期倒序；按单据类型筛选只影响明细，期初、收支、期末仍按整段日期
        java.util.Collections.reverse(vos);
        if (StringUtils.hasText(q.getSourceType())) {
            vos = vos.stream().filter(v -> q.getSourceType().equals(v.getSourceType())).collect(java.util.stream.Collectors.toList());
        }
        if (q.getBusinessUnitId() != null) {
            vos = vos.stream().filter(v -> q.getBusinessUnitId().equals(v.getBusinessUnitId())).collect(java.util.stream.Collectors.toList());
        }
        int size = q.getPageSize() == null || q.getPageSize() <= 0 ? 50 : Math.min(q.getPageSize(), 500);
        int page = Math.max(1, q.getPage() == null ? 1 : q.getPage());
        int fromIdx = Math.min(vos.size(), (page - 1) * size);
        FundLedgerVO vo = new FundLedgerVO();
        vo.setAccountId(a.getId());
        vo.setLabel(BankAccountService.label(a));
        vo.setCategory(a.getCategory());
        vo.setCurrencyCode(currency);
        vo.setDateFrom(from);
        vo.setDateTo(to);
        vo.setOpening(opening);
        vo.setIncome(income);
        vo.setExpense(expense);
        vo.setAdjust(adjust);
        vo.setClosing(running);
        vo.setTotal((long) vos.size());
        vo.setRecords(vos.subList(fromIdx, Math.min(vos.size(), fromIdx + size)));
        return vo;
    }

    // ---------------------------------------------------------------- 起算日与期初

    public FundSettingsVO settings() {
        FundSettingsVO vo = new FundSettingsVO();
        vo.setStartDate(ledger.startDate());
        vo.setStartDateLocked(hasReconcile());
        int t = PiStore.tenantId();
        Map<Integer, BankAccountDO> byId = accountMapper.selectList(new LambdaQueryWrapper<BankAccountDO>()
                .eq(BankAccountDO::getTenantId, t)).stream().collect(Collectors.toMap(BankAccountDO::getId, a -> a));
        List<FundSettingsVO.Opening> rows = new ArrayList<>();
        currencyMapper.selectList(new LambdaQueryWrapper<FundAccountCurrencyDO>().eq(FundAccountCurrencyDO::getTenantId, t)
                        .orderByAsc(FundAccountCurrencyDO::getId))
                .stream()
                .filter(c -> byId.containsKey(c.getAccountId()))
                .sorted(Comparator.comparing((FundAccountCurrencyDO c) -> {
                    Integer cat = byId.get(c.getAccountId()).getCategory();
                    return cat == null ? 3 : cat;
                }).thenComparing(FundAccountCurrencyDO::getAccountId).thenComparing(FundAccountCurrencyDO::getId))
                .forEach(c -> {
                    BankAccountDO a = byId.get(c.getAccountId());
                    if (!Objects.equals(a.getStatus(), 1) && FundLedger.scale(c.getOpeningBalance()).signum() == 0) {
                        return;
                    }
                    FundSettingsVO.Opening o = new FundSettingsVO.Opening();
                    o.setAccountId(a.getId());
                    o.setLabel(BankAccountService.label(a));
                    o.setCategory(a.getCategory());
                    o.setEnabled(Objects.equals(a.getStatus(), 1));
                    o.setCurrencyCode(c.getCurrencyCode());
                    o.setOpeningBalance(FundLedger.scale(c.getOpeningBalance()));
                    rows.add(o);
                });
        vo.setOpenings(rows);
        return vo;
    }

    @Transactional(rollbackFor = Exception.class)
    public FundSettingsVO saveSettings(SaveFundSettingsRequest req) {
        int t = PiStore.tenantId();
        LocalDate was = ledger.startDate();
        Map<String, Object> before = new LinkedHashMap<>();
        Map<String, Object> after = new LinkedHashMap<>();
        if (!Objects.equals(was, req.getStartDate())) {
            if (hasReconcile()) {
                throw new BizException("已有对账记录，资金起算日不能再改");
            }
            if (req.getStartDate() == null) {
                throw new BizException("请填写资金起算日");
            }
            // 起算日之前已登记的单据不会补记流水，设成过去的日期余额会漏掉这段时间的收付款
            if (req.getStartDate().isBefore(LocalDate.now())) {
                throw new BizException("资金起算日不能早于今天：之前已登记的单据不会补记流水");
            }
            boolean posted = txnMapper.selectCount(new LambdaQueryWrapper<FundTxnDO>().eq(FundTxnDO::getTenantId, t)
                    .isNull(FundTxnDO::getDeletedAt)) > 0;
            if (posted) {
                throw new BizException("起算日之后已经有资金流水，不能再改起算日");
            }
            writeStartDate(t, req.getStartDate());
            before.put("startDate", was == null ? "" : was.toString());
            after.put("startDate", req.getStartDate().toString());
        }
        if (req.getOpenings() != null) {
            for (SaveFundSettingsRequest.Opening o : req.getOpenings()) {
                BankAccountDO a = requireAccount(o.getAccountId());
                FundAccountCurrencyDO c = requireCurrency(a, currency(o.getCurrencyCode()));
                BigDecimal v = FundLedger.scale(o.getOpeningBalance());
                if (v.compareTo(FundLedger.scale(c.getOpeningBalance())) == 0) {
                    continue;
                }
                String key = BankAccountService.label(a) + " " + c.getCurrencyCode();
                before.put(key, FundLedger.scale(c.getOpeningBalance()).toPlainString());
                after.put(key, v.toPlainString());
                c.setOpeningBalance(v);
                currencyMapper.updateById(c);
            }
        }
        if (!after.isEmpty()) {
            logService.recordOperateLog("资金账户", "设置起算日与期初", before, after);
        }
        return settings();
    }

    private void writeStartDate(int t, LocalDate date) {
        SysConfigDO own = configMapper.selectOne(new LambdaQueryWrapper<SysConfigDO>()
                .eq(SysConfigDO::getConfigKey, FundConstants.CONFIG_START_DATE).eq(SysConfigDO::getTenantId, t)
                .isNull(SysConfigDO::getDeletedAt).last("LIMIT 1"));
        if (own != null) {
            own.setConfigValue(date.toString());
            configMapper.updateById(own);
            return;
        }
        SysConfigDO row = new SysConfigDO();
        row.setTenantId(t);
        row.setConfigKey(FundConstants.CONFIG_START_DATE);
        row.setConfigName("资金起算日");
        row.setConfigValue(date.toString());
        row.setConfigType("STRING");
        row.setIsBuiltin(1);
        row.setIsEncrypted(0);
        row.setConfigGroup("finance");
        row.setRemark("这天及以后的收付款单据记资金流水、必须有我方账户；有对账记录后不能再改");
        configMapper.insert(row);
    }

    private boolean hasReconcile() {
        return reconcileMapper.selectCount(new LambdaQueryWrapper<FundReconcileDO>().eq(FundReconcileDO::getTenantId, PiStore.tenantId())
                .eq(FundReconcileDO::getStatus, FundConstants.DOC_VALID).isNull(FundReconcileDO::getDeletedAt)) > 0;
    }

    // ---------------------------------------------------------------- 转账单

    public PageResult<FundTransferVO> transfers(FundTransferQuery q) {
        LambdaQueryWrapper<FundTransferDO> w = new LambdaQueryWrapper<FundTransferDO>()
                .eq(FundTransferDO::getTenantId, PiStore.tenantId()).isNull(FundTransferDO::getDeletedAt);
        if (!Boolean.TRUE.equals(q.getIncludeVoid())) {
            w.eq(FundTransferDO::getStatus, FundConstants.DOC_VALID);
        }
        if (StringUtils.hasText(q.getKeyword())) {
            String k = q.getKeyword().trim();
            w.and(x -> x.like(FundTransferDO::getTransferNo, k).or().like(FundTransferDO::getRemark, k));
        }
        if (q.getAccountId() != null) {
            w.and(x -> x.eq(FundTransferDO::getOutAccountId, q.getAccountId()).or().eq(FundTransferDO::getInAccountId, q.getAccountId()));
        }
        if (StringUtils.hasText(q.getCurrencyCode())) {
            w.eq(FundTransferDO::getCurrencyCode, q.getCurrencyCode().trim().toUpperCase(Locale.ROOT));
        }
        if (q.getDateFrom() != null) {
            w.ge(FundTransferDO::getTransferDate, q.getDateFrom());
        }
        if (q.getDateTo() != null) {
            w.le(FundTransferDO::getTransferDate, q.getDateTo());
        }
        w.orderByDesc(FundTransferDO::getUpdateTime).orderByDesc(FundTransferDO::getId);
        int size = q.getPageSize() == null || q.getPageSize() <= 0 ? 20 : Math.min(q.getPageSize(), 100);
        Page<FundTransferDO> page = transferMapper.selectPage(new Page<>(Math.max(1, q.getPage() == null ? 1 : q.getPage()), size), w);
        return PageResult.of(page.getTotal(), toTransferVos(page.getRecords()));
    }

    public FundTransferVO transfer(Long id) {
        FundTransferDO x = requireTransfer(id);
        FundTransferVO vo = toTransferVos(List.of(x)).get(0);
        vo.setFiles(attachments.listOf(AttachmentService.FUND_TRANSFER, id));
        vo.setLogs(docLogs.list(DocumentType.ZZ, id));
        vo.setEditable(x.getStatus() == FundConstants.DOC_VALID && perm.has(PERM_TRANSFER));
        return vo;
    }

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public FundTransferVO createTransfer(SaveFundTransferRequest req) {
        if (Objects.equals(req.getOutAccountId(), req.getInAccountId())) {
            throw new BizException("转出、转入不能是同一个账户");
        }
        if (req.getTransferDate().isAfter(LocalDate.now())) {
            throw new BizException("转账日期不能晚于今天");
        }
        // 起算日前的转账不记流水，保存了也不影响余额，直接拦下
        LocalDate start = ledger.startDate();
        if (start == null) {
            throw new BizException("请先在「资金账户」设置资金起算日");
        }
        if (req.getTransferDate().isBefore(start)) {
            throw new BizException("转账日期不能早于资金起算日 " + start);
        }
        String currency = currency(req.getCurrencyCode());
        BankAccountDO out = accounts.requirePay(req.getOutAccountId());
        BankAccountDO in = accounts.requireReceive(req.getInAccountId(), null);
        if (!accounts.supports(out.getId(), currency) || !accounts.supports(in.getId(), currency)) {
            throw new BizException("转账只能在同币种账户之间进行，两个账户都要有 " + currency + "；不同币种请用结汇单");
        }
        FundTransferDO x = new FundTransferDO();
        x.setTenantId(PiStore.tenantId());
        x.setTransferNo(documentNumberService.next(DocumentType.ZZ));
        x.setTransferDate(req.getTransferDate());
        x.setOutAccountId(out.getId());
        x.setInAccountId(in.getId());
        x.setCurrencyCode(currency);
        x.setAmount(FundLedger.scale(req.getAmount()));
        x.setRemark(req.getRemark() == null ? "" : req.getRemark().trim());
        x.setStatus(FundConstants.DOC_VALID);
        x.setVoidReason("");
        x.setOperatorId(currentUser.resolve());
        transferMapper.insert(x);
        ledger.post(new FundLedger.Entry(out.getId(), x.getTransferDate(), currency, x.getAmount().negate(), FundConstants.TXN_TRANSFER_OUT,
                FundConstants.SRC_TRANSFER, x.getId(), x.getTransferNo(), null, BankAccountService.label(in), x.getRemark()));
        ledger.post(new FundLedger.Entry(in.getId(), x.getTransferDate(), currency, x.getAmount(), FundConstants.TXN_TRANSFER_IN,
                FundConstants.SRC_TRANSFER, x.getId(), x.getTransferNo(), null, BankAccountService.label(out), x.getRemark()));
        attachments.attach(AttachmentService.FUND_TRANSFER, x.getId(), req.getAttachmentIds());
        // 账户已在明细里，日志只写金额（千分位、两位小数，与页面金额一致）
        docLogs.add(DocumentType.ZZ, x.getId(), "登记", currency + " " + String.format(java.util.Locale.ROOT, "%,.2f", x.getAmount()));
        logService.recordOperateLog(MENU_TRANSFER, "登记转账单", null, Map.of("transferNo", x.getTransferNo(),
                "out", BankAccountService.label(out), "in", BankAccountService.label(in), "amount", currency + " " + x.getAmount()));
        return transfer(x.getId());
    }

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public FundTransferVO voidTransfer(Long id, String reason) {
        String why = reason == null ? "" : reason.trim();
        if (why.isEmpty()) {
            throw new BizException("请填写作废原因");
        }
        FundTransferDO x = transferMapper.selectOne(new LambdaQueryWrapper<FundTransferDO>().eq(FundTransferDO::getId, id)
                .eq(FundTransferDO::getTenantId, PiStore.tenantId()).isNull(FundTransferDO::getDeletedAt).last("FOR UPDATE"));
        if (x == null) {
            throw new BizException("转账单不存在");
        }
        if (x.getStatus() == FundConstants.DOC_VOID) {
            throw new BizException("转账单已作废");
        }
        x.setStatus(FundConstants.DOC_VOID);
        x.setVoidReason(why.length() > 200 ? why.substring(0, 200) : why);
        x.setVoidedAt(LocalDateTime.now());
        transferMapper.updateById(x);
        ledger.reverse(FundConstants.SRC_TRANSFER, x.getId(), x.getVoidReason());
        docLogs.add(DocumentType.ZZ, id, "作废", x.getVoidReason());
        logService.recordOperateLog(MENU_TRANSFER, "作废转账单", Map.of("transferNo", x.getTransferNo()), Map.of("reason", x.getVoidReason()));
        return transfer(id);
    }

    @Transactional(rollbackFor = Exception.class)
    public FundTransferVO transferRemark(Long id, String remark) {
        FundTransferDO x = requireTransfer(id);
        String r = remark == null ? "" : remark.trim();
        if (r.length() > 500) {
            throw new BizException("说明不能超过 500 个字符");
        }
        if (!r.equals(x.getRemark())) {
            docLogs.add(DocumentType.ZZ, id, "修改备注", r.isEmpty() ? "清空备注" : r);
            x.setRemark(r);
            transferMapper.updateById(x);
        }
        return transfer(id);
    }

    @Transactional(rollbackFor = Exception.class)
    public FundTransferVO transferAttach(Long id, List<Long> ids) {
        requireTransfer(id);
        attachments.attach(AttachmentService.FUND_TRANSFER, id, ids);
        return transfer(id);
    }

    @Transactional(rollbackFor = Exception.class)
    public FundTransferVO transferRemoveAttachment(Long id, Long attachmentId) {
        requireTransfer(id);
        attachments.remove(AttachmentService.FUND_TRANSFER, id, attachmentId);
        return transfer(id);
    }

    private FundTransferDO requireTransfer(Long id) {
        FundTransferDO x = id == null ? null : transferMapper.selectById(id);
        if (x == null || x.getDeletedAt() != null || !Objects.equals(x.getTenantId(), PiStore.tenantId())) {
            throw new BizException("转账单不存在");
        }
        return x;
    }

    private List<FundTransferVO> toTransferVos(List<FundTransferDO> rows) {
        Set<Integer> ids = rows.stream().flatMap(x -> java.util.stream.Stream.of(x.getOutAccountId(), x.getInAccountId()))
                .collect(Collectors.toSet());
        Map<Integer, BankAccountDO> byId = ids.isEmpty() ? Map.of()
                : accountMapper.selectBatchIds(ids).stream().collect(Collectors.toMap(BankAccountDO::getId, a -> a));
        List<FundTransferVO> out = new ArrayList<>(rows.size());
        for (FundTransferDO x : rows) {
            FundTransferVO v = new FundTransferVO();
            v.setId(x.getId());
            v.setTransferNo(x.getTransferNo());
            v.setTransferDate(x.getTransferDate());
            v.setOutAccountId(x.getOutAccountId());
            v.setOutAccountName(BankAccountService.label(byId.get(x.getOutAccountId())));
            v.setInAccountId(x.getInAccountId());
            v.setInAccountName(BankAccountService.label(byId.get(x.getInAccountId())));
            v.setCurrencyCode(x.getCurrencyCode());
            v.setAmount(x.getAmount());
            v.setRemark(x.getRemark());
            v.setStatus(x.getStatus());
            v.setVoidReason(x.getVoidReason());
            v.setVoidedAt(x.getVoidedAt());
            v.setCreateTime(x.getCreateTime());
            v.setCreateBy(x.getCreateBy());
            v.setUpdateTime(x.getUpdateTime());
            v.setUpdateBy(x.getUpdateBy());
            out.add(v);
        }
        return out;
    }

    // ---------------------------------------------------------------- 对账

    public List<FundReconcileVO> reconciles(Integer accountId, String currencyCode) {
        BankAccountDO a = requireAccount(accountId);
        String currency = currency(currencyCode);
        List<FundReconcileDO> rows = reconcileMapper.selectList(new LambdaQueryWrapper<FundReconcileDO>()
                .eq(FundReconcileDO::getTenantId, PiStore.tenantId()).eq(FundReconcileDO::getAccountId, a.getId())
                .eq(FundReconcileDO::getCurrencyCode, currency).isNull(FundReconcileDO::getDeletedAt)
                .orderByDesc(FundReconcileDO::getReconcileDate).orderByDesc(FundReconcileDO::getId));
        Long latest = rows.stream().filter(r -> r.getStatus() == FundConstants.DOC_VALID).findFirst().map(FundReconcileDO::getId).orElse(null);
        return rows.stream().map(r -> {
            FundReconcileVO v = toReconcileVo(r, a, Objects.equals(r.getId(), latest));
            v.setFiles(attachments.listOf(AttachmentService.FUND_RECONCILE, r.getId()));
            return v;
        }).toList();
    }

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public FundReconcileVO reconcile(SaveFundReconcileRequest req) {
        LocalDate start = ledger.startDate();
        if (start == null) {
            throw new BizException("请先在「资金账户」设置资金起算日");
        }
        BankAccountDO a = requireAccount(req.getAccountId());
        String currency = currency(req.getCurrencyCode());
        // 锁住「账户 + 币种」行：同一账户币种的对账排队进行，不会两人同时各记一笔差额调整
        FundAccountCurrencyDO c = lockCurrency(a, currency);
        LocalDate day = req.getReconcileDate();
        if (day.isBefore(start)) {
            throw new BizException("对账日期不能早于资金起算日 " + start);
        }
        if (day.isAfter(LocalDate.now())) {
            throw new BizException("对账日期不能晚于今天");
        }
        FundReconcileDO last = latestValid(a.getId(), currency);
        if (last != null && day.isBefore(last.getReconcileDate())) {
            throw new BizException("对账日期不能早于上次对账日期 " + last.getReconcileDate());
        }
        BigDecimal system = FundLedger.scale(c.getOpeningBalance()).add(ledger.movement(a.getId(), currency, day));
        BigDecimal actual = FundLedger.scale(req.getActualBalance());
        BigDecimal diff = actual.subtract(system);
        String note = req.getNote() == null ? "" : req.getNote().trim();
        boolean personal = BankAccountService.isPersonal(a);
        if (diff.signum() != 0 && !personal && note.isEmpty()) {
            throw new BizException("平台、公司账户有差额时请写明原因");
        }
        FundReconcileDO r = new FundReconcileDO();
        r.setTenantId(PiStore.tenantId());
        r.setAccountId(a.getId());
        r.setCurrencyCode(currency);
        r.setReconcileDate(day);
        r.setActualBalance(actual);
        r.setSystemBalance(system);
        r.setDiffAmount(diff);
        r.setNote(note);
        r.setStatus(FundConstants.DOC_VALID);
        r.setVoidReason("");
        reconcileMapper.insert(r);
        if (req.getAttachmentIds() != null && !req.getAttachmentIds().isEmpty()) {
            attachments.attach(AttachmentService.FUND_RECONCILE, r.getId(), req.getAttachmentIds());
        }
        String kind = diffKind(a);
        ledger.post(new FundLedger.Entry(a.getId(), day, currency, diff, FundConstants.TXN_ADJUST, FundConstants.SRC_RECONCILE,
                r.getId(), "", null, "", kind + (note.isEmpty() ? "" : "：" + note)));
        logService.recordOperateLog(MENU_BALANCE, "对账登记", null, Map.of("account", BankAccountService.label(a), "currency", currency,
                "date", day.toString(), "actual", actual.toPlainString(), "system", system.toPlainString(), "diff", diff.toPlainString()));
        return toReconcileVo(r, a, true);
    }

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public FundReconcileVO voidReconcile(Long id, String reason) {
        String why = reason == null ? "" : reason.trim();
        if (why.isEmpty()) {
            throw new BizException("请填写作废原因");
        }
        FundReconcileDO r = reconcileMapper.selectOne(new LambdaQueryWrapper<FundReconcileDO>().eq(FundReconcileDO::getId, id)
                .eq(FundReconcileDO::getTenantId, PiStore.tenantId()).isNull(FundReconcileDO::getDeletedAt).last("FOR UPDATE"));
        if (r == null) {
            throw new BizException("对账记录不存在");
        }
        if (r.getStatus() == FundConstants.DOC_VOID) {
            throw new BizException("对账记录已作废");
        }
        FundReconcileDO last = latestValid(r.getAccountId(), r.getCurrencyCode());
        if (last != null && !last.getId().equals(r.getId())) {
            throw new BizException("只能作废最近一次对账（" + last.getReconcileDate() + "）");
        }
        r.setStatus(FundConstants.DOC_VOID);
        r.setVoidReason(why.length() > 200 ? why.substring(0, 200) : why);
        r.setVoidedAt(LocalDateTime.now());
        reconcileMapper.updateById(r);
        // 调整冲在对账日当天，余额回到对账前
        ledger.reverse(FundConstants.SRC_RECONCILE, r.getId(), r.getVoidReason(), r.getReconcileDate());
        BankAccountDO a = accountMapper.selectById(r.getAccountId());
        logService.recordOperateLog(MENU_BALANCE, "作废对账", Map.of("account", BankAccountService.label(a), "date", r.getReconcileDate().toString()),
                Map.of("reason", r.getVoidReason()));
        return toReconcileVo(r, a, false);
    }

    private FundReconcileDO latestValid(Integer accountId, String currency) {
        return reconcileMapper.selectOne(new LambdaQueryWrapper<FundReconcileDO>()
                .eq(FundReconcileDO::getTenantId, PiStore.tenantId()).eq(FundReconcileDO::getAccountId, accountId)
                .eq(FundReconcileDO::getCurrencyCode, currency).eq(FundReconcileDO::getStatus, FundConstants.DOC_VALID)
                .isNull(FundReconcileDO::getDeletedAt)
                .orderByDesc(FundReconcileDO::getReconcileDate).orderByDesc(FundReconcileDO::getId).last("LIMIT 1"));
    }

    /** 差额去向（D7）：个人账户记「非业务收支」，平台与公司账户记「未登记收支」 */
    private static String diffKind(BankAccountDO a) {
        return BankAccountService.isPersonal(a) ? "非业务收支" : "未登记收支";
    }

    private static FundReconcileVO toReconcileVo(FundReconcileDO r, BankAccountDO a, boolean latest) {
        FundReconcileVO v = new FundReconcileVO();
        v.setId(r.getId());
        v.setAccountId(r.getAccountId());
        v.setAccountName(BankAccountService.label(a));
        v.setCurrencyCode(r.getCurrencyCode());
        v.setReconcileDate(r.getReconcileDate());
        v.setActualBalance(r.getActualBalance());
        v.setSystemBalance(r.getSystemBalance());
        v.setDiffAmount(r.getDiffAmount());
        v.setDiffKind(r.getDiffAmount() == null || r.getDiffAmount().signum() == 0 ? "" : diffKind(a));
        v.setNote(r.getNote());
        v.setStatus(r.getStatus());
        v.setVoidReason(r.getVoidReason());
        v.setLatest(latest && r.getStatus() == FundConstants.DOC_VALID);
        v.setCreateTime(r.getCreateTime());
        v.setCreateBy(r.getCreateBy());
        return v;
    }

    // ---------------------------------------------------------------- 公共

    private BankAccountDO requireAccount(Integer id) {
        BankAccountDO a = id == null ? null : accountMapper.selectById(id);
        if (a == null || !Objects.equals(a.getTenantId(), PiStore.tenantId())) {
            throw new BizException("资金账户不存在");
        }
        return a;
    }

    private FundAccountCurrencyDO lockCurrency(BankAccountDO a, String currency) {
        FundAccountCurrencyDO c = currencyMapper.selectOne(new LambdaQueryWrapper<FundAccountCurrencyDO>()
                .eq(FundAccountCurrencyDO::getAccountId, a.getId()).eq(FundAccountCurrencyDO::getCurrencyCode, currency)
                .last("LIMIT 1 FOR UPDATE"));
        if (c == null) {
            throw new BizException("「" + BankAccountService.label(a) + "」没有 " + currency);
        }
        return c;
    }

    private FundAccountCurrencyDO requireCurrency(BankAccountDO a, String currency) {
        FundAccountCurrencyDO c = currencyMapper.selectOne(new LambdaQueryWrapper<FundAccountCurrencyDO>()
                .eq(FundAccountCurrencyDO::getAccountId, a.getId()).eq(FundAccountCurrencyDO::getCurrencyCode, currency).last("LIMIT 1"));
        if (c == null) {
            throw new BizException("「" + BankAccountService.label(a) + "」没有 " + currency);
        }
        return c;
    }

    private static String currency(String code) {
        if (!StringUtils.hasText(code)) {
            throw new BizException("请选择币种");
        }
        return code.trim().toUpperCase(Locale.ROOT);
    }
}
