package com.zhul.erp.modules.finance.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.security.PermissionChecker;
import com.zhul.erp.modules.finance.constants.FinanceConstants;
import com.zhul.erp.modules.finance.dto.ExpenseVO;
import com.zhul.erp.modules.finance.dto.MonthlyExpenseResultVO;
import com.zhul.erp.modules.finance.dto.MonthlyExpenseVO;
import com.zhul.erp.modules.finance.dto.PaymentVO;
import com.zhul.erp.modules.finance.dto.RegisterPaymentRequest;
import com.zhul.erp.modules.finance.dto.SaveExpenseRequest;
import com.zhul.erp.modules.finance.dto.SaveMonthlyExpenseRequest;
import com.zhul.erp.modules.finance.entity.ExpenseDO;
import com.zhul.erp.modules.finance.entity.PaymentDO;
import com.zhul.erp.modules.finance.repository.ExpenseMapper;
import com.zhul.erp.modules.finance.repository.PaymentMapper;
import com.zhul.erp.modules.sales.support.PiStore;
import com.zhul.erp.modules.system.entity.BankAccountDO;
import com.zhul.erp.modules.system.repository.BankAccountMapper;
import com.zhul.erp.modules.system.service.BankAccountService;
import com.zhul.erp.modules.system.service.LogService;
import com.zhul.erp.modules.tenant.entity.TenantDO;
import com.zhul.erp.modules.tenant.repository.TenantMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 月度费用（spec finance/expense「月度费用登记」，openspec monthly-expense）：按上月费用单带出每月固定费用，一次提交生成多张费用单。
 * 事务边界：一次提交的费用单、应付单、付款单、资金流水与日志同一事务，任一行失败整批回滚。金额为人民币两位小数，不涉及汇率。
 */
@Service
@RequiredArgsConstructor
public class MonthlyExpenseService {

    public static final int MODE_AUTO = 1;
    public static final int MODE_PREPAID = 2;
    public static final int MODE_LATER = 3;

    private static final String MENU = "费用单";
    private static final String CNY = "CNY";
    private static final String CATEGORY_SALARY = "SALARY";
    /** 每月到这一天为止默认登记上月，之后默认本月 */
    private static final int DEFAULT_LAST_MONTH_UNTIL = 15;
    /** 与经营统计一致：分摊最多 36 个月 */
    private static final int MAX_AMORTIZE = 36;
    private static final Pattern YEAR_MONTH_CN = Pattern.compile("(\\d{4}|\\d{2})年(0?)(\\d{1,2})月");
    private static final Pattern BARE_MONTH_CN = Pattern.compile("(?<![\\d年])(0?)(\\d{1,2})月");

    private final ExpenseMapper expenseMapper;
    private final PaymentMapper paymentMapper;
    private final ExpenseService expenses;
    private final PaymentService payments;
    private final BankAccountMapper bankAccountMapper;
    private final BankAccountService bankAccounts;
    private final TenantMapper tenantMapper;
    private final PermissionChecker perm;
    private final LogService logService;

    // ---------------------------------------------------------------- 带出

    public MonthlyExpenseVO load(String month) {
        LocalDate today = LocalDate.now();
        YearMonth target = StringUtils.hasText(month) ? parse(month, today) : defaultMonth(today);
        YearMonth source = target.minusMonths(1);
        MonthlyExpenseVO vo = new MonthlyExpenseVO();
        vo.setMonth(target.toString());
        vo.setSourceMonth(source.toString());
        vo.setOccurDate(occurDate(target, today));
        vo.setCanPay(perm.has(FinanceConstants.PERM_REGISTER));

        Map<String, String> names = expenses.categoryNames();
        names.remove(ExpenseService.CATEGORY_ORDER);
        names.remove(CATEGORY_SALARY);
        names.forEach((code, name) -> {
            MonthlyExpenseVO.Category c = new MonthlyExpenseVO.Category();
            c.setCode(code);
            c.setName(name);
            vo.getCategories().add(c);
        });

        List<ExpenseDO> last = companyExpenses(source.atDay(1), source.atEndOfMonth()).stream()
                .filter(e -> CNY.equals(e.getCurrencyCode()) && months(e) == 1)
                .sorted(Comparator.comparing(ExpenseDO::getId)).toList();
        Map<String, Long> accounts = lastAccounts(last);
        for (String code : names.keySet()) {
            if (ExpenseService.CATEGORY_OTHER.equals(code)) {
                continue;
            }
            List<ExpenseDO> rows = last.stream().filter(e -> code.equals(e.getCategory())).toList();
            rows.forEach(e -> vo.getRows().add(row(e, source, target, vo.isCanPay(), accounts)));
            if (rows.isEmpty()) {
                MonthlyExpenseVO.Row empty = new MonthlyExpenseVO.Row();
                empty.setCategory(code);
                empty.setPayMode(vo.isCanPay() ? MODE_AUTO : MODE_LATER);
                vo.getRows().add(empty);
            }
        }

        for (ExpenseDO e : companyExpenses(target.atDay(1), target.atEndOfMonth())) {
            vo.getRegistered().add(registered(e));
            if (ExpenseService.CATEGORY_OTHER.equals(e.getCategory()) && months(e) == 1) {
                vo.setOtherCount(vo.getOtherCount() + 1);
                vo.setOtherAmount(vo.getOtherAmount().add(e.getAmountCny()));
            }
        }
        companyExpenses(target.minusMonths(MAX_AMORTIZE - 1L).atDay(1), target.atEndOfMonth()).stream()
                .filter(e -> months(e) > 1).forEach(e -> {
                    BigDecimal share = shareOf(e, target);
                    if (share != null) {
                        MonthlyExpenseVO.Amortized a = new MonthlyExpenseVO.Amortized();
                        a.setId(e.getId());
                        a.setExpenseNo(e.getExpenseNo());
                        a.setName(e.getName());
                        a.setAmount(share);
                        vo.getAmortized().add(a);
                    }
                });
        return vo;
    }

    private MonthlyExpenseVO.Row row(ExpenseDO e, YearMonth source, YearMonth target, boolean canPay, Map<String, Long> accounts) {
        MonthlyExpenseVO.Row r = new MonthlyExpenseVO.Row();
        r.setCategory(e.getCategory());
        r.setName(rename(e.getName(), source, target));
        r.setBusinessUnitId(e.getBusinessUnitId());
        r.setPayeeType(e.getPayeeType());
        r.setSupplierId(e.getSupplierId());
        r.setShopChannel(StringUtils.hasText(e.getShopPlatform()) ? Integer.valueOf(e.getShopPlatform()) : null);
        r.setShopName(e.getShopName());
        r.setPayeeName(e.getPayeeName());
        r.setLastAmount(e.getAmount());
        r.setPayMode(Objects.equals(e.getMethod(), FinanceConstants.METHOD_PREPAID) ? MODE_PREPAID : canPay ? MODE_AUTO : MODE_LATER);
        Long account = accounts.get(payeeKey(e));
        r.setBankAccountId(account != null && bankAccounts.covers(Math.toIntExact(account), e.getBusinessUnitId()) ? account : null);
        return r;
    }

    private static MonthlyExpenseVO.Registered registered(ExpenseDO e) {
        MonthlyExpenseVO.Registered x = new MonthlyExpenseVO.Registered();
        x.setId(e.getId());
        x.setExpenseNo(e.getExpenseNo());
        x.setCategory(e.getCategory());
        x.setBusinessUnitId(e.getBusinessUnitId());
        x.setPayeeType(e.getPayeeType());
        x.setSupplierId(e.getSupplierId());
        x.setPayeeName(e.getPayeeName());
        x.setAmount(e.getAmountCny());
        return x;
    }

    /** 收款方 → 最近一次有效付款的账户；只给现在还能用来自动付款的（启用、能付款、有人民币） */
    private Map<String, Long> lastAccounts(List<ExpenseDO> rows) {
        List<String> payees = rows.stream().map(ExpenseDO::getPayeeName).distinct().toList();
        if (payees.isEmpty()) {
            return Map.of();
        }
        Map<String, Long> out = new LinkedHashMap<>();
        for (PaymentDO p : paymentMapper.selectList(new LambdaQueryWrapper<PaymentDO>()
                .select(PaymentDO::getPayeeType, PaymentDO::getSupplierId, PaymentDO::getPayeeName, PaymentDO::getBankAccountId)
                .eq(PaymentDO::getTenantId, PiStore.tenantId())
                .eq(PaymentDO::getKind, FinanceConstants.KIND_PAYMENT)
                .in(PaymentDO::getPayeeName, payees)
                .isNotNull(PaymentDO::getBankAccountId)
                .isNull(PaymentDO::getVoidAt)
                .isNull(PaymentDO::getDeletedAt)
                .orderByDesc(PaymentDO::getPayDate).orderByDesc(PaymentDO::getId))) {
            out.putIfAbsent(payeeKey(p.getPayeeType(), p.getSupplierId(), p.getPayeeName()), p.getBankAccountId());
        }
        out.values().removeIf(id -> {
            BankAccountDO b = bankAccountMapper.selectById(id);
            return b == null || !Objects.equals(b.getStatus(), 1) || !Objects.equals(b.getCanPay(), 1)
                    || !bankAccounts.supports(b.getId(), CNY);
        });
        return out;
    }

    /** 某段时间内有效、不关联订单的费用单 */
    private List<ExpenseDO> companyExpenses(LocalDate from, LocalDate to) {
        return expenseMapper.selectList(new LambdaQueryWrapper<ExpenseDO>()
                .eq(ExpenseDO::getTenantId, PiStore.tenantId())
                .eq(ExpenseDO::getStatus, FinanceConstants.FE_VALID)
                .isNull(ExpenseDO::getDeletedAt)
                .ge(ExpenseDO::getOccurDate, from)
                .le(ExpenseDO::getOccurDate, to)
                .apply("NOT EXISTS (SELECT 1 FROM fin_expense_allocation a WHERE a.expense_id = fin_expense.id AND a.deleted_at IS NULL)"));
    }

    private static int months(ExpenseDO e) {
        return e.getAmortizeMonths() == null || e.getAmortizeMonths() < 1 ? 1 : e.getAmortizeMonths();
    }

    /** 分摊费用计入某月的金额：每月 HALF_UP 两位，尾差在最后一个月（与经营统计一致）；不含该月时为空 */
    static BigDecimal shareOf(ExpenseDO e, YearMonth month) {
        int n = months(e);
        YearMonth start = YearMonth.from(e.getOccurDate());
        if (month.isBefore(start) || !month.isBefore(start.plusMonths(n))) {
            return null;
        }
        BigDecimal share = e.getAmountCny().divide(BigDecimal.valueOf(n), 2, RoundingMode.HALF_UP);
        return month.equals(start.plusMonths(n - 1L)) ? e.getAmountCny().subtract(share.multiply(BigDecimal.valueOf(n - 1L))) : share;
    }

    // ---------------------------------------------------------------- 提交

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public MonthlyExpenseResultVO submit(SaveMonthlyExpenseRequest req) {
        LocalDate today = LocalDate.now();
        YearMonth month = parse(req.getMonth(), today);
        LocalDate payDate = req.getPayDate() == null ? today : req.getPayDate();
        // 先锁再读：同一租户的提交排队，后到的能看到先到的费用单。
        // 不能锁 document_sequence：单据取号在独立事务里写这张表，会等本事务的间隙锁，互相等到超时
        tenantMapper.selectOne(new LambdaQueryWrapper<TenantDO>().select(TenantDO::getId)
                .eq(TenantDO::getId, PiStore.tenantId()).last("FOR UPDATE"));
        Map<String, String> names = expenses.categoryNames();
        req.getRows().forEach(r -> check(r, names, payDate, today));

        List<ExpenseVO> created = new ArrayList<>(req.getRows().size());
        List<ExpenseDO> existing = companyExpenses(month.atDay(1), month.atEndOfMonth());
        Set<String> known = new HashSet<>(req.getKnownExpenseNos() == null ? List.of() : req.getKnownExpenseNos());
        Set<String> unseen = new HashSet<>();
        existing.stream().filter(e -> !known.contains(e.getExpenseNo())).forEach(e -> unseen.add(expenseKey(e)));

        Map<String, Group> groups = new LinkedHashMap<>();
        for (SaveMonthlyExpenseRequest.Row r : req.getRows()) {
            BankAccountDO account = r.getPayMode() == MODE_AUTO ? bankAccountMapper.selectById(r.getBankAccountId()) : null;
            ExpenseVO e;
            try {
                e = expenses.createForMonthly(toExpense(r, account, occurDate(month, today)), month + " 月度费用");
            } catch (BizException ex) {
                throw rowError(r, ex.getMessage(), ex);
            }
            // 供应商、店铺的收款方名称由费用单解析，建好后再核对重复；整批在一个事务里，拒绝时一起回滚
            if (unseen.contains(expenseKey(e.getCategory(), e.getBusinessUnitId(), e.getPayeeType(), e.getSupplierId(), e.getPayeeName()))) {
                throw new BizException(names.get(r.getCategory()) + " 已由他人登记，请刷新");
            }
            created.add(e);
            if (account != null) {
                groups.computeIfAbsent(payeeKey(e.getPayeeType(), e.getSupplierId(), e.getPayeeName()) + "|" + account.getId(),
                        k -> new Group(account, new ArrayList<>(), new ArrayList<>())).add(e, r.getAttachmentIds());
            }
        }

        MonthlyExpenseResultVO out = new MonthlyExpenseResultVO();
        out.setMonth(month.toString());
        for (ExpenseVO e : created) {
            out.getExpenses().add(doc(e.getId(), e.getExpenseNo(), e.getName(), e.getBusinessUnitId(), e.getAmount(), false));
            out.setTotal(out.getTotal().add(e.getAmount()));
        }
        for (Group g : groups.values()) {
            PaymentVO p;
            try {
                p = payments.registerForMonthly(payment(g, payDate, month), g.expenses().get(0).getId());
            } catch (BizException ex) {
                throw new BizException("付给「" + g.expenses().get(0).getPayeeName() + "」：" + ex.getMessage(), ex);
            }
            out.getPayments().add(doc(p.getId(), p.getPaymentNo(), p.getPayeeName(), null, p.getAmount(), p.isProofMissing()));
        }
        logService.recordOperateLog(MENU, "登记月度费用", null, Map.of("month", month.toString(), "expenses", created.size(),
                "payments", out.getPayments().size(), "amount", CNY + " " + out.getTotal()));
        return out;
    }

    /** 一笔付款：同一收款方、同一账户的费用单 */
    private record Group(BankAccountDO account, List<ExpenseVO> expenses, List<Long> files) {
        void add(ExpenseVO e, List<Long> ids) {
            expenses.add(e);
            if (ids != null) {
                files.addAll(ids);
            }
        }
    }

    private void check(SaveMonthlyExpenseRequest.Row r, Map<String, String> names, LocalDate payDate, LocalDate today) {
        if (CATEGORY_SALARY.equals(r.getCategory())) {
            throw rowError(r, "人员工资由工资表确认后生成，不能在这里登记", null);
        }
        if (ExpenseService.CATEGORY_ORDER.equals(r.getCategory()) || !names.containsKey(r.getCategory())) {
            throw rowError(r, "费用类别不能在这里登记", null);
        }
        if (r.getPayMode() != MODE_AUTO && r.getPayMode() != MODE_PREPAID && r.getPayMode() != MODE_LATER) {
            throw rowError(r, "付款处理无效", null);
        }
        if (r.getPayMode() != MODE_AUTO) {
            return;
        }
        if (!perm.has(FinanceConstants.PERM_REGISTER)) {
            throw rowError(r, "自动付款需要「付款登记」权限", null);
        }
        if (payDate.isAfter(today)) {
            throw new BizException("付款日期不能晚于今天");
        }
        if (r.getBankAccountId() == null) {
            throw rowError(r, "请选择付款账户", null);
        }
        BankAccountDO b;
        try {
            b = bankAccounts.requirePay(Math.toIntExact(r.getBankAccountId()));
        } catch (BizException ex) {
            throw rowError(r, ex.getMessage(), ex);
        }
        if (!bankAccounts.supports(b.getId(), CNY)) {
            throw rowError(r, "付款账户没有人民币", null);
        }
    }

    private static SaveExpenseRequest toExpense(SaveMonthlyExpenseRequest.Row r, BankAccountDO account, LocalDate occurDate) {
        SaveExpenseRequest e = new SaveExpenseRequest();
        e.setName(r.getName());
        e.setCategory(r.getCategory());
        e.setAmortizeMonths(1);
        e.setOccurDate(occurDate);
        e.setPayeeType(r.getPayeeType());
        e.setSupplierId(r.getSupplierId());
        e.setShopChannel(r.getShopChannel());
        e.setShopName(r.getShopName());
        e.setPayeeName(r.getPayeeName());
        e.setCurrencyCode(CNY);
        e.setAmount(r.getAmount());
        e.setBusinessUnitId(r.getBusinessUnitId());
        e.setMethod(r.getPayMode() == MODE_PREPAID ? FinanceConstants.METHOD_PREPAID : methodOf(account));
        e.setBankAccountId(account == null ? null : r.getBankAccountId());
        return e;
    }

    /** 平台账户为账户扣款，个人账户为私对私，公司账户（含稍后付）为公司对公 */
    private static int methodOf(BankAccountDO account) {
        if (account != null && BankAccountService.isPersonal(account)) {
            return FinanceConstants.METHOD_PRIVATE;
        }
        return BankAccountService.isPlatform(account) ? FinanceConstants.METHOD_DEDUCT : FinanceConstants.METHOD_COMPANY;
    }

    private static RegisterPaymentRequest payment(Group g, LocalDate payDate, YearMonth month) {
        List<RegisterPaymentRequest.Line> lines = new ArrayList<>(g.expenses().size());
        BigDecimal total = BigDecimal.ZERO;
        for (ExpenseVO e : g.expenses()) {
            RegisterPaymentRequest.Line l = new RegisterPaymentRequest.Line();
            l.setPayableId(e.getPayableId());
            l.setAmount(e.getAmount());
            lines.add(l);
            total = total.add(e.getAmount());
        }
        RegisterPaymentRequest p = new RegisterPaymentRequest();
        p.setMethod(methodOf(g.account()));
        p.setBankAccountId(g.account().getId().longValue());
        if (BankAccountService.isPersonal(g.account())) {
            p.setPayChannel(g.account().getPayChannel());
        }
        p.setPayDate(payDate);
        p.setAmount(total);
        p.setAmountCny(total);
        p.setAllocations(lines);
        p.setCredits(List.of());
        p.setAttachmentIds(g.files());
        p.setRemark(month + " 月度费用");
        return p;
    }

    private static MonthlyExpenseResultVO.Doc doc(Long id, String no, String name, Integer unit, BigDecimal amount, boolean proofMissing) {
        MonthlyExpenseResultVO.Doc d = new MonthlyExpenseResultVO.Doc();
        d.setId(id);
        d.setNo(no);
        d.setName(name);
        d.setBusinessUnitId(unit);
        d.setAmount(amount);
        d.setProofMissing(proofMissing);
        return d;
    }

    private static BizException rowError(SaveMonthlyExpenseRequest.Row r, String message, BizException cause) {
        String text = "「" + r.getName().trim() + "」" + message;
        return cause == null ? new BizException(text) : new BizException(text, cause);
    }

    // ---------------------------------------------------------------- 月份、名称与识别键

    static YearMonth defaultMonth(LocalDate today) {
        YearMonth now = YearMonth.from(today);
        return today.getDayOfMonth() <= DEFAULT_LAST_MONTH_UNTIL ? now.minusMonths(1) : now;
    }

    static LocalDate occurDate(YearMonth month, LocalDate today) {
        LocalDate end = month.atEndOfMonth();
        return end.isAfter(today) ? today : end;
    }

    private static YearMonth parse(String month, LocalDate today) {
        YearMonth m;
        try {
            m = YearMonth.parse(month);
        } catch (DateTimeException e) {
            throw new BizException("月份格式不正确", e);
        }
        if (m.isAfter(YearMonth.from(today))) {
            throw new BizException("不能登记以后的月份");
        }
        return m;
    }

    /** 名称里的上月月份改为所选月份：2026-11、2026年11月、26年11月、11月；其他年份的月份不动 */
    static String rename(String name, YearMonth from, YearMonth to) {
        String s = name.replace(from.toString(), to.toString());
        s = YEAR_MONTH_CN.matcher(s).replaceAll(m -> {
            String year = m.group(1);
            boolean hit = Integer.parseInt(m.group(3)) == from.getMonthValue()
                    && Integer.parseInt(year) == (year.length() == 2 ? from.getYear() % 100 : from.getYear());
            return Matcher.quoteReplacement(!hit ? m.group()
                    : (year.length() == 2 ? String.format("%02d", to.getYear() % 100) : String.valueOf(to.getYear()))
                    + "年" + monthText(m.group(2), to));
        });
        return BARE_MONTH_CN.matcher(s).replaceAll(m -> Matcher.quoteReplacement(
                Integer.parseInt(m.group(2)) == from.getMonthValue() ? monthText(m.group(1), to) : m.group()));
    }

    private static String monthText(String zero, YearMonth to) {
        return (zero.isEmpty() || to.getMonthValue() > 9 ? "" : "0") + to.getMonthValue() + "月";
    }

    private static String expenseKey(ExpenseDO e) {
        return expenseKey(e.getCategory(), e.getBusinessUnitId(), e.getPayeeType(), e.getSupplierId(), e.getPayeeName());
    }

    private static String expenseKey(String category, Integer unit, Integer payeeType, Long supplierId, String payeeName) {
        return category + "|" + unit + "|" + payeeKey(payeeType, supplierId, payeeName);
    }

    private static String payeeKey(ExpenseDO e) {
        return payeeKey(e.getPayeeType(), e.getSupplierId(), e.getPayeeName());
    }

    /** 供应商、货代按 ID，线上店铺（名称含平台）与其他按名称 */
    private static String payeeKey(Integer type, Long supplierId, String name) {
        return type + "|" + (supplierId != null ? supplierId : name);
    }
}
