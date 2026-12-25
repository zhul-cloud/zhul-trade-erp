package com.zhul.erp.modules.finance.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.modules.finance.constants.FinanceConstants;
import com.zhul.erp.modules.finance.entity.CustomerRefundDO;
import com.zhul.erp.modules.finance.entity.FxSettlementAllocationDO;
import com.zhul.erp.modules.finance.entity.FxSettlementDO;
import com.zhul.erp.modules.finance.entity.PaymentDO;
import com.zhul.erp.modules.finance.repository.CustomerRefundMapper;
import com.zhul.erp.modules.finance.repository.FxSettlementAllocationMapper;
import com.zhul.erp.modules.finance.repository.FxSettlementMapper;
import com.zhul.erp.modules.finance.repository.PaymentMapper;
import com.zhul.erp.modules.finance.support.VoucherDraft;
import com.zhul.erp.modules.finance.support.VoucherFxBook;
import com.zhul.erp.modules.finance.support.VoucherRules;
import com.zhul.erp.modules.sales.constants.SalesConstants;
import com.zhul.erp.modules.sales.entity.PaymentReceiptDO;
import com.zhul.erp.modules.sales.repository.PaymentReceiptMapper;
import com.zhul.erp.modules.sales.support.PiStore;
import com.zhul.erp.modules.system.entity.BankAccountDO;
import com.zhul.erp.modules.system.repository.BankAccountMapper;
import com.zhul.erp.modules.system.service.BankAccountService;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * 收付款类凭证（spec finance/business-voucher 收款、付款、结汇、客户退款凭证，design 决策 3、4、8）。
 * <p>
 * 按月份取四类单据的两种事件：业务日期在本月的单据（原凭证，含后来作废的），作废日期在本月的单据（红字凭证）。
 * 每个事件都先按规则算出草稿；迁移数据、缺少公司账户、结汇单分摊到不出凭证的到账，这些事件不出凭证，
 * 列入「不生成凭证的单据」。收付款核对的「当月单据合计」= 全部事件钱的一侧的人民币，与凭证同一套规则算，口径一致。
 * <p>
 * 舍入：外币折人民币按记账汇率 HALF_UP 两位（逐笔），合计不再舍入；只读，不写库。
 */
@Component
@RequiredArgsConstructor
public class CashVoucherBuilder {

    private static final String CNY = VoucherDraft.CNY;
    private static final int DR = VoucherRules.DR;
    private static final int CR = VoucherRules.CR;

    private final PaymentReceiptMapper receiptMapper;
    private final PaymentMapper paymentMapper;
    private final FxSettlementMapper settlementMapper;
    private final FxSettlementAllocationMapper allocationMapper;
    private final CustomerRefundMapper refundMapper;
    private final BankAccountMapper bankAccountMapper;
    private final com.zhul.erp.modules.system.repository.FundAccountCurrencyMapper currencyMapper;
    private final JdbcTemplate jdbc;

    /** 不生成凭证的单据（一个事件一行；作废事件金额为负） */
    public record Skipped(int category, String docType, Long docId, String docNo, LocalDate date, String reason,
                          String currency, BigDecimal origAmount, BigDecimal amountCny, boolean voided) {
    }

    /** 生成结果：要生成的凭证、不生成凭证的单据、各类别当月单据合计（钱的一侧，人民币） */
    public record Result(List<VoucherDraft> drafts, List<Skipped> skipped, Map<Integer, BigDecimal> docTotals) {
    }

    public Result build(YearMonth m) {
        Ctx c = new Ctx(m);
        receipts(c);
        payments(c);
        settlements(c);
        refunds(c);
        names(c);
        c.drafts.sort(Comparator.comparing((VoucherDraft d) -> d.date).thenComparing(d -> d.docNo).thenComparing(d -> d.bizType));
        for (VoucherDraft d : c.drafts) {
            if (d.total(DR).compareTo(d.total(CR)) != 0) {
                throw new IllegalStateException("业务凭证借贷不平：" + d.summary() + " 借 " + d.total(DR) + " 贷 " + d.total(CR));
            }
        }
        c.skipped.sort(Comparator.comparing(Skipped::date).thenComparing(Skipped::docNo));
        return new Result(c.drafts, c.skipped, c.totals);
    }

    /**
     * 钱的一侧的人民币（收付款核对的口径）：收款、结汇取借方的公司账户；客户退款取贷方的公司账户；
     * 付款取贷方的公司账户与其他应付款 · 员工，减去借方的（供应商退款）。
     */
    public static BigDecimal money(int category, String item, int side, BigDecimal amount) {
        boolean bank = VoucherRules.BANK.equals(item);
        return switch (category) {
            case VoucherRules.CAT_RECEIPT, VoucherRules.CAT_FX -> bank && side == DR ? amount : BigDecimal.ZERO;
            case VoucherRules.CAT_REFUND -> bank && side == CR ? amount : BigDecimal.ZERO;
            case VoucherRules.CAT_PAYMENT -> bank || VoucherRules.EMP_PAYABLE.equals(item)
                    ? (side == CR ? amount : amount.negate()) : BigDecimal.ZERO;
            default -> BigDecimal.ZERO;
        };
    }

    private static BigDecimal money(VoucherDraft d) {
        return d.lines().entrySet().stream()
                .map(e -> money(d.category, e.getKey().item(), e.getKey().side(), e.getValue().amount()))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    // ---------------------------------------------------------------- 上下文

    private final class Ctx {
        final int tenant = PiStore.tenantId();
        final LocalDate start;
        final LocalDate end;
        final LocalDateTime startAt;
        final LocalDateTime endAt;
        final List<VoucherDraft> drafts = new ArrayList<>();
        final List<Skipped> skipped = new ArrayList<>();
        final Map<Integer, BigDecimal> totals = new LinkedHashMap<>();
        final Map<Integer, BankAccountDO> banks = new HashMap<>();
        /** 资金账户的币种（多币种账户） */
        final Map<Integer, java.util.Set<String>> currencies = new HashMap<>();
        /** 客户 ID 写在应收分录上，名称最后统一查 */
        final Map<VoucherDraft, Long> customerOf = new HashMap<>();

        Ctx(YearMonth m) {
            start = m.atDay(1);
            end = m.plusMonths(1).atDay(1);
            startAt = start.atStartOfDay();
            endAt = end.atStartOfDay();
            VoucherRules.CASH_CATEGORIES.forEach(k -> totals.put(k, BigDecimal.ZERO.setScale(2)));
            bankAccountMapper.selectList(new LambdaQueryWrapper<BankAccountDO>().eq(BankAccountDO::getTenantId, tenant))
                    .forEach(b -> banks.put(b.getId(), b));
            currencyMapper.selectList(new LambdaQueryWrapper<com.zhul.erp.modules.system.entity.FundAccountCurrencyDO>()
                            .eq(com.zhul.erp.modules.system.entity.FundAccountCurrencyDO::getTenantId, tenant))
                    .forEach(x -> currencies.computeIfAbsent(x.getAccountId(), k -> new java.util.HashSet<>()).add(x.getCurrencyCode()));
        }

        boolean inMonth(LocalDate d) {
            return d != null && !d.isBefore(start) && d.isBefore(end);
        }

        boolean inMonth(LocalDateTime t) {
            return t != null && !t.isBefore(startAt) && t.isBefore(endAt);
        }

        /** 一个事件：原凭证或红字凭证；有不出凭证的原因时列入清单，否则生成；都计入单据合计 */
        void emit(VoucherDraft original, boolean voided, LocalDate voidDate, String bizVoid, String reason) {
            VoucherDraft d = voided ? original.reversed(voidDate, bizVoid) : original;
            Long customer = customerOf.get(original);
            if (customer != null) {
                customerOf.put(d, customer);
            }
            BigDecimal amount = money(d);
            totals.merge(d.category, amount, BigDecimal::add);
            if (reason == null) {
                drafts.add(d);
                return;
            }
            Map.Entry<VoucherDraft.LineKey, VoucherDraft.Line> bank = d.lines().entrySet().stream()
                    .filter(e -> money(d.category, e.getKey().item(), e.getKey().side(), BigDecimal.ONE).signum() != 0)
                    .findFirst().orElse(null);
            String currency = bank == null ? CNY : bank.getKey().currency();
            BigDecimal orig = d.lines().entrySet().stream()
                    .filter(e -> e.getKey().currency().equals(currency))
                    .map(e -> money(d.category, e.getKey().item(), e.getKey().side(), e.getValue().orig()))
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            skipped.add(new Skipped(d.category, d.docType, d.docId, d.docNo, d.date, reason, currency,
                    CNY.equals(currency) ? amount : orig, amount, voided));
        }

        /** 公司账户分录：账户有单据币种时记单据原币与汇率，否则按人民币记（原币就是人民币） */
        void bankLine(VoucherDraft d, Integer accountId, int side, String docCurrency, BigDecimal orig, BigDecimal cny) {
            BankAccountDO b = accountId == null ? null : banks.get(accountId);
            java.util.Set<String> own = accountId == null ? java.util.Set.of() : currencies.getOrDefault(accountId, java.util.Set.of());
            String currency = b == null ? docCurrency : own.contains(docCurrency) ? docCurrency
                    : own.contains(CNY) ? CNY : b.getCurrencyCode() == null ? docCurrency : b.getCurrencyCode();
            BigDecimal o = CNY.equals(currency) && !CNY.equals(docCurrency) ? cny : orig;
            d.add(VoucherRules.BANK, VoucherRules.PARTNER_ACCOUNT, accountId == null ? null : accountId.longValue(),
                    accountLabel(b), side, currency, o, cny);
        }
    }

    /** 公司账户在分录上显示的名称：对私账户带户名，如「法人 · 招商银行 CNY ****1234」 */
    static String accountLabel(BankAccountDO b) {
        if (b == null) {
            return "";
        }
        if (!nz(b.getAlias()).isEmpty()) {
            return (b.getAlias().trim() + " " + BankAccountService.mask(b.getAccountNo())).trim();
        }
        String bank = (nz(b.getBankName()) + " " + nz(b.getCurrencyCode()) + " " + BankAccountService.mask(b.getAccountNo())).trim();
        return Objects.equals(b.getAccountType(), 2) && !nz(b.getAccountName()).isEmpty() ? b.getAccountName() + " · " + bank : bank;
    }

    // ---------------------------------------------------------------- 收款

    /**
     * 借 公司账户（到账月末前已结汇的部分用结汇汇率，其余用下单汇率，见 VoucherFxBook）、
     * 借 财务费用 · 手续费（银行中转手续费 + 平台手续费，× 凭证汇率），贷 应收账款 · 客户（两者合计）。人民币收款（外币单据用人民币账户收）按实收人民币记，汇率登记时已定。
     * 余额抵扣不出凭证。
     */
    private void receipts(Ctx c) {
        List<PaymentReceiptDO> rows = receiptMapper.selectList(new LambdaQueryWrapper<PaymentReceiptDO>()
                .eq(PaymentReceiptDO::getTenantId, c.tenant)
                .eq(PaymentReceiptDO::getKind, SalesConstants.KIND_RECEIPT)
                .isNull(PaymentReceiptDO::getDeletedAt)
                .isNull(PaymentReceiptDO::getCreditEntryId)
                .ne(PaymentReceiptDO::getPaymentMethod, SalesConstants.METHOD_CREDIT)
                .and(w -> w.ge(PaymentReceiptDO::getReceiptDate, c.start).lt(PaymentReceiptDO::getReceiptDate, c.end)
                        .or(x -> x.eq(PaymentReceiptDO::getStatus, SalesConstants.RECORD_VOID)
                                .ge(PaymentReceiptDO::getVoidedAt, c.startAt).lt(PaymentReceiptDO::getVoidedAt, c.endAt))));
        Map<Long, Order> orders = orders(rows.stream().map(PaymentReceiptDO::getSoId).toList());
        Map<Long, Order> pis = pis(rows.stream().filter(r -> r.getSoId() == null).map(PaymentReceiptDO::getPiId).toList());
        Map<Long, VoucherFxBook.Book> books = books(c, rows);
        for (PaymentReceiptDO r : rows) {
            VoucherDraft d = receiptDraft(c, r, books.get(r.getId()), r.getSoId() != null ? orders.get(r.getSoId())
                    : r.getPiId() != null ? pis.get(r.getPiId()) : null);
            String reason = Objects.equals(r.getMigrated(), 1) ? "历史迁移" : r.getBankAccountId() == null ? "缺少收款账户" : null;
            if (c.inMonth(r.getReceiptDate())) {
                c.emit(d, false, null, null, reason);
            }
            if (Objects.equals(r.getStatus(), SalesConstants.RECORD_VOID) && c.inMonth(r.getVoidedAt())) {
                c.emit(d, true, r.getVoidedAt().toLocalDate(), "RECEIPT_VOID", reason);
            }
        }
    }

    private VoucherDraft receiptDraft(Ctx c, PaymentReceiptDO r, VoucherFxBook.Book book, Order o) {
        VoucherDraft d = new VoucherDraft(VoucherRules.CAT_RECEIPT, "SK", r.getId(), r.getReceiptNo(), "RECEIPT", r.getReceiptDate(), "收款");
        String currency = r.getCurrencyCode();
        BigDecimal fee = nz(r.getFeeDiff()).add(nz(r.getPlatformFee()));
        BigDecimal bankCny;
        BigDecimal feeCny;
        if (com.zhul.erp.modules.sales.support.ReceiptMoney.isRmb(r)) {
            bankCny = nz(r.getReceivedAmount());
            feeCny = cny(fee, r.getExchangeRate());
        } else {
            bankCny = book.bankCny();
            feeCny = cny(fee, book.rate());
        }
        c.bankLine(d, r.getBankAccountId(), DR, currency, nz(r.getNetAmount()), bankCny);
        d.add(VoucherRules.FIN_FEE, DR, feeCny);
        Long customer = o == null ? null : o.customerId;
        d.add(VoucherRules.AR, customer == null ? VoucherRules.PARTNER_NONE : VoucherRules.PARTNER_CUSTOMER, customer, "", CR, CNY,
                bankCny.add(feeCny), bankCny.add(feeCny));
        if (customer != null) {
            c.customerOf.put(d, customer);
        } else {
            d.partnerText = "未认领";
        }
        d.businessUnitId = r.getBusinessUnitId();
        d.soId = r.getSoId();
        d.salespersonId = o == null ? null : o.ownerId;
        return d;
    }

    /** 每笔到账在凭证里的人民币：收款凭证与以后的结汇凭证都从这里取，两边一定对得上 */
    private Map<Long, VoucherFxBook.Book> books(Ctx c, Collection<PaymentReceiptDO> receipts) {
        List<Long> ids = receipts.stream().map(PaymentReceiptDO::getId).toList();
        List<FxSettlementAllocationDO> allocs = ids.isEmpty() ? List.of()
                : allocationMapper.selectList(new LambdaQueryWrapper<FxSettlementAllocationDO>()
                        .eq(FxSettlementAllocationDO::getTenantId, c.tenant)
                        .in(FxSettlementAllocationDO::getReceiptId, ids)
                        .isNull(FxSettlementAllocationDO::getDeletedAt)
                        .orderByAsc(FxSettlementAllocationDO::getId));
        Map<Long, FxSettlementDO> settlements = allocs.isEmpty() ? Map.of()
                : settlementMapper.selectList(new LambdaQueryWrapper<FxSettlementDO>()
                        .eq(FxSettlementDO::getTenantId, c.tenant)
                        .in(FxSettlementDO::getId, allocs.stream().map(FxSettlementAllocationDO::getSettlementId).distinct().toList()))
                .stream().collect(Collectors.toMap(FxSettlementDO::getId, Function.identity()));
        Map<Long, List<VoucherFxBook.Part>> parts = allocs.stream().collect(Collectors.groupingBy(FxSettlementAllocationDO::getReceiptId,
                Collectors.mapping(a -> new VoucherFxBook.Part(a.getId(), YearMonth.from(settlements.get(a.getSettlementId()).getSettleDate()),
                        nz(a.getAmount()), nz(a.getAmountCny())), Collectors.toList())));
        // v1.102.0 及以前生成的凭证整笔按记账汇率，核对与以后的结转沿用当时的口径
        Set<String> oldRule = Set.copyOf(jdbc.queryForList("SELECT period_month FROM fin_voucher_month WHERE tenant_id = ? AND fx_rule = 1"
                + " AND deleted_at IS NULL", String.class, c.tenant));
        return receipts.stream().collect(Collectors.toMap(PaymentReceiptDO::getId, r -> {
            YearMonth month = YearMonth.from(r.getReceiptDate());
            return VoucherFxBook.of(nz(r.getNetAmount()), voucherRate(r), month, !oldRule.contains(month.toString()),
                    parts.getOrDefault(r.getId(), List.of()));
        }));
    }

    /** 未结汇部分的汇率：已生成收款凭证的取凭证当时用的，没有的取记账汇率（下单汇率） */
    private static BigDecimal voucherRate(PaymentReceiptDO r) {
        if (CNY.equals(r.getCurrencyCode())) {
            return BigDecimal.ONE;
        }
        return r.getVoucherRate() != null ? r.getVoucherRate() : r.getBookRate() != null ? r.getBookRate() : r.getExchangeRate();
    }

    // ---------------------------------------------------------------- 付款

    /**
     * 付款：借 应付账款 · 往来单位（实付人民币），贷 公司账户（对公、私对私）或其他应付款 · 员工（员工垫付）。
     * 供应商退款方向相反。欠款抵扣不出凭证，凭证只按实际付出的金额记。报销、费用等付款第二期再做，这里不取。
     */
    private void payments(Ctx c) {
        List<PaymentDO> rows = paymentMapper.selectList(new LambdaQueryWrapper<PaymentDO>()
                .eq(PaymentDO::getTenantId, c.tenant)
                .isNull(PaymentDO::getDeletedAt)
                .in(PaymentDO::getKind, List.of(FinanceConstants.KIND_PAYMENT, FinanceConstants.KIND_REFUND))
                .in(PaymentDO::getPayeeType, List.of(FinanceConstants.PAYEE_SUPPLIER, FinanceConstants.PAYEE_SHOP,
                        FinanceConstants.PAYEE_FORWARDER))
                .and(w -> w.ge(PaymentDO::getPayDate, c.start).lt(PaymentDO::getPayDate, c.end)
                        .or(x -> x.ge(PaymentDO::getVoidAt, c.startAt).lt(PaymentDO::getVoidAt, c.endAt))));
        Map<String, Employee> employees = employees(rows.stream().map(PaymentDO::getAdvanceUser).toList());
        for (PaymentDO p : rows) {
            boolean refund = Objects.equals(p.getKind(), FinanceConstants.KIND_REFUND);
            boolean advance = Objects.equals(p.getMethod(), FinanceConstants.METHOD_ADVANCE);
            VoucherDraft d = new VoucherDraft(VoucherRules.CAT_PAYMENT, "PY", p.getId(), p.getPaymentNo(), refund ? "SUPPLIER_REFUND" : "PAYMENT",
                    p.getPayDate(), refund ? "供应商退款" : "付款");
            int apSide = refund ? CR : DR;
            int moneySide = refund ? DR : CR;
            BigDecimal cny = nz(p.getAmountCny());
            if (Objects.equals(p.getPayeeType(), FinanceConstants.PAYEE_SHOP)) {
                String shop = nz(p.getShopName());
                d.add(VoucherRules.AP, VoucherRules.PARTNER_SHOP, null, shop, apSide, CNY, cny, cny);
                d.partnerText = shop;
            } else {
                d.addSupplier(VoucherRules.AP, p.getSupplierId(), apSide, cny);
            }
            if (advance) {
                Employee e = employees.getOrDefault(p.getAdvanceUser(), new Employee(null, nz(p.getAdvanceUser())));
                d.add(VoucherRules.EMP_PAYABLE, VoucherRules.PARTNER_EMPLOYEE, e.id(), e.name(), moneySide, CNY, cny, cny);
            } else {
                Integer account = p.getBankAccountId() == null ? null : p.getBankAccountId().intValue();
                c.bankLine(d, account, moneySide, p.getCurrencyCode(), nz(p.getAmount()), cny);
                BankAccountDO b = account == null ? null : c.banks.get(account);
                d.businessUnitId = b == null ? null : b.getBusinessUnitId();
            }
            String reason = Objects.equals(p.getMigrated(), 1) ? "历史迁移"
                    : !advance && p.getBankAccountId() == null ? "缺少付款账户" : null;
            if (c.inMonth(p.getPayDate())) {
                c.emit(d, false, null, null, reason);
            }
            if (c.inMonth(p.getVoidAt())) {
                c.emit(d, true, p.getVoidAt().toLocalDate(), d.bizType + "_VOID", reason);
            }
        }
    }

    // ---------------------------------------------------------------- 结汇

    /**
     * 借 人民币入账账户（实际入账人民币）、借 财务费用 · 手续费（手续费人民币），贷 外币账户（按被分摊到账的收款账户分行，
     * 人民币 = 收款凭证入账的人民币按分摊转出，即账面价值，见 VoucherFxBook；到账当月结汇的没有汇兑损益），差额借记 财务费用 · 汇兑损益（损失为正、收益为负）。
     * 作废的结汇单分摊已删除（删除时间与作废时间相同），按作废时间取回。
     */
    private void settlements(Ctx c) {
        List<FxSettlementDO> rows = settlementMapper.selectList(new LambdaQueryWrapper<FxSettlementDO>()
                .eq(FxSettlementDO::getTenantId, c.tenant)
                .isNull(FxSettlementDO::getDeletedAt)
                .and(w -> w.ge(FxSettlementDO::getSettleDate, c.start).lt(FxSettlementDO::getSettleDate, c.end)
                        .or(x -> x.eq(FxSettlementDO::getStatus, FinanceConstants.FX_VOID)
                                .ge(FxSettlementDO::getVoidedAt, c.startAt).lt(FxSettlementDO::getVoidedAt, c.endAt))));
        if (rows.isEmpty()) {
            return;
        }
        Map<Long, FxSettlementDO> byId = rows.stream().collect(Collectors.toMap(FxSettlementDO::getId, Function.identity()));
        Map<Long, List<FxSettlementAllocationDO>> allocs = allocationMapper.selectList(new LambdaQueryWrapper<FxSettlementAllocationDO>()
                        .eq(FxSettlementAllocationDO::getTenantId, c.tenant)
                        .in(FxSettlementAllocationDO::getSettlementId, byId.keySet())
                        .orderByAsc(FxSettlementAllocationDO::getSortOrder))
                .stream()
                .filter(a -> {
                    FxSettlementDO s = byId.get(a.getSettlementId());
                    boolean voided = Objects.equals(s.getStatus(), FinanceConstants.FX_VOID);
                    return voided ? Objects.equals(a.getDeletedAt(), s.getVoidedAt()) : a.getDeletedAt() == null;
                })
                .collect(Collectors.groupingBy(FxSettlementAllocationDO::getSettlementId));
        Set<Long> receiptIds = allocs.values().stream().flatMap(List::stream).map(FxSettlementAllocationDO::getReceiptId)
                .collect(Collectors.toSet());
        Map<Long, PaymentReceiptDO> receipts = receiptIds.isEmpty() ? Map.of()
                : receiptMapper.selectList(new LambdaQueryWrapper<PaymentReceiptDO>()
                        .eq(PaymentReceiptDO::getTenantId, c.tenant)
                        .in(PaymentReceiptDO::getId, receiptIds))
                .stream().collect(Collectors.toMap(PaymentReceiptDO::getId, Function.identity()));
        Map<Long, VoucherFxBook.Book> books = books(c, receipts.values());
        for (FxSettlementDO s : rows) {
            VoucherDraft d = new VoucherDraft(VoucherRules.CAT_FX, "JH", s.getId(), s.getSettleNo(), "FX_SETTLE", s.getSettleDate(), "结汇");
            d.partnerText = s.getCurrencyCode() + " " + String.format("%,.2f", s.getAmount());
            d.businessUnitId = s.getBusinessUnitId();
            BigDecimal in = nz(s.getAmountCny());
            BigDecimal fee = nz(s.getFeeAmountCny());
            c.bankLine(d, s.getBankAccountId(), DR, CNY, in, in);
            d.add(VoucherRules.FIN_FEE, DR, fee);
            BigDecimal book = BigDecimal.ZERO;
            boolean receiptSkipped = false;
            for (FxSettlementAllocationDO a : allocs.getOrDefault(s.getId(), List.of())) {
                PaymentReceiptDO r = receipts.get(a.getReceiptId());
                // 已作废的结汇单不影响收款凭证，原凭证与红字都按未结汇部分的汇率
                BigDecimal value = r == null ? cny(a.getAmount(), s.getExchangeRate())
                        : books.get(r.getId()).values().getOrDefault(a.getId(), cny(a.getAmount(), voucherRate(r)));
                book = book.add(value);
                c.bankLine(d, r == null ? null : r.getBankAccountId(), CR, s.getCurrencyCode(), nz(a.getAmount()), value);
                receiptSkipped |= r == null || Objects.equals(r.getMigrated(), 1) || r.getBankAccountId() == null;
            }
            // 借贷平衡：入账 + 手续费 + 汇兑损益 = 账面价值，入账多于账面（收益）时为负
            d.add(VoucherRules.FX_GAIN, DR, book.subtract(in).subtract(fee));
            String reason = Objects.equals(s.getMigrated(), 1) ? "历史迁移"
                    : s.getBankAccountId() == null ? "缺少入账账户"
                    : receiptSkipped ? "分摊的到账没有凭证" : null;
            if (c.inMonth(s.getSettleDate())) {
                c.emit(d, false, null, null, reason);
            }
            if (Objects.equals(s.getStatus(), FinanceConstants.FX_VOID) && c.inMonth(s.getVoidedAt())) {
                c.emit(d, true, s.getVoidedAt().toLocalDate(), "FX_SETTLE_VOID", reason);
            }
        }
    }

    // ---------------------------------------------------------------- 客户退款

    /** 借 应收账款 · 客户（实际退出人民币），贷 退款账户。转客户余额不出钱，不出凭证。 */
    private void refunds(Ctx c) {
        List<CustomerRefundDO> rows = refundMapper.selectList(new LambdaQueryWrapper<CustomerRefundDO>()
                .eq(CustomerRefundDO::getTenantId, c.tenant)
                .isNull(CustomerRefundDO::getDeletedAt)
                .ne(CustomerRefundDO::getMethod, FinanceConstants.REFUND_TO_CREDIT)
                .and(w -> w.ge(CustomerRefundDO::getRefundDate, c.start).lt(CustomerRefundDO::getRefundDate, c.end)
                        .or(x -> x.eq(CustomerRefundDO::getStatus, FinanceConstants.RECORD_VOID)
                                .ge(CustomerRefundDO::getVoidedAt, c.startAt).lt(CustomerRefundDO::getVoidedAt, c.endAt))));
        Map<Long, Order> orders = orders(rows.stream().map(CustomerRefundDO::getSoId).toList());
        for (CustomerRefundDO f : rows) {
            VoucherDraft d = new VoucherDraft(VoucherRules.CAT_REFUND, "TK", f.getId(), f.getRefundNo(), "CUSTOMER_REFUND",
                    f.getRefundDate(), "客户退款");
            BigDecimal cny = nz(f.getAmountCny());
            Long customer = f.getCustomerId();
            d.add(VoucherRules.AR, customer == null ? VoucherRules.PARTNER_NONE : VoucherRules.PARTNER_CUSTOMER, customer, "", DR, CNY,
                    cny, cny);
            c.bankLine(d, f.getBankAccountId(), CR, f.getCurrencyCode(), nz(f.getAmount()), cny);
            if (customer != null) {
                c.customerOf.put(d, customer);
            }
            Order o = f.getSoId() == null ? null : orders.get(f.getSoId());
            d.businessUnitId = f.getBusinessUnitId();
            d.soId = f.getSoId();
            d.salespersonId = o == null ? null : o.ownerId;
            String reason = Objects.equals(f.getMigrated(), 1) ? "历史迁移" : f.getBankAccountId() == null ? "缺少退款账户" : null;
            if (c.inMonth(f.getRefundDate())) {
                c.emit(d, false, null, null, reason);
            }
            if (Objects.equals(f.getStatus(), FinanceConstants.RECORD_VOID) && c.inMonth(f.getVoidedAt())) {
                c.emit(d, true, f.getVoidedAt().toLocalDate(), "CUSTOMER_REFUND_VOID", reason);
            }
        }
    }

    // ---------------------------------------------------------------- 名称与关联

    /** 摘要里的往来单位：客户写客户名称，供应商写供应商名称 */
    private void names(Ctx c) {
        Map<Long, String> customers = names("SELECT id, name FROM customer WHERE tenant_id = ? AND id IN ", c.customerOf.values());
        Set<Long> supplierIds = new LinkedHashSet<>();
        c.drafts.forEach(d -> supplierIds.addAll(d.suppliers));
        Map<Long, String> suppliers = names("SELECT id, name FROM supplier WHERE tenant_id = ? AND id IN ", supplierIds);
        for (VoucherDraft d : c.drafts) {
            Long customer = c.customerOf.get(d);
            if (customer != null) {
                d.partnerText = customers.getOrDefault(customer, "");
            } else if (!d.suppliers.isEmpty()) {
                d.partnerText = suppliers.getOrDefault(d.suppliers.iterator().next(), "");
            }
        }
    }

    private record Order(Long customerId, Long ownerId) {
    }

    private Map<Long, Order> orders(Collection<Long> ids) {
        return orderLike("SELECT id, customer_id, owner_id FROM sales_order WHERE tenant_id = ? AND id IN ", ids);
    }

    private Map<Long, Order> pis(Collection<Long> ids) {
        return orderLike("SELECT id, customer_id, owner_id FROM proforma_invoice WHERE tenant_id = ? AND id IN ", ids);
    }

    private Map<Long, Order> orderLike(String sqlPrefix, Collection<Long> ids) {
        List<Long> list = ids.stream().filter(Objects::nonNull).distinct().toList();
        Map<Long, Order> out = new HashMap<>();
        if (list.isEmpty()) {
            return out;
        }
        List<Object> args = new ArrayList<>(List.of(PiStore.tenantId()));
        args.addAll(list);
        jdbc.query(sqlPrefix + "(" + marks(list.size()) + ")", rs -> {
            long customer = rs.getLong(2);
            Long cust = rs.wasNull() ? null : customer;
            long owner = rs.getLong(3);
            out.put(rs.getLong(1), new Order(cust, rs.wasNull() ? null : owner));
        }, args.toArray());
        return out;
    }

    private Map<Long, String> names(String sqlPrefix, Collection<Long> ids) {
        List<Long> list = ids.stream().filter(Objects::nonNull).distinct().toList();
        Map<Long, String> out = new HashMap<>();
        if (list.isEmpty()) {
            return out;
        }
        List<Object> args = new ArrayList<>(List.of(PiStore.tenantId()));
        args.addAll(list);
        jdbc.query(sqlPrefix + "(" + marks(list.size()) + ")", rs -> {
            out.put(rs.getLong(1), rs.getString(2));
        }, args.toArray());
        return out;
    }

    private record Employee(Long id, String name) {
    }

    /** 员工垫付记的是登录名：往来单位取用户 ID 与姓名 */
    private Map<String, Employee> employees(Collection<String> usernames) {
        List<String> list = usernames.stream().filter(u -> u != null && !u.isBlank()).distinct().toList();
        Map<String, Employee> out = new HashMap<>();
        if (list.isEmpty()) {
            return out;
        }
        List<Object> args = new ArrayList<>(List.of(PiStore.tenantId()));
        args.addAll(list);
        jdbc.query("SELECT username, id, name FROM user_basic WHERE tenant_id = ? AND username IN (" + marks(list.size()) + ")",
                rs -> {
                    out.put(rs.getString(1), new Employee(rs.getLong(2), rs.getString(3)));
                }, args.toArray());
        return out;
    }

    private static BigDecimal cny(BigDecimal orig, BigDecimal rate) {
        return nz(orig).multiply(rate == null ? BigDecimal.ONE : rate).setScale(2, RoundingMode.HALF_UP);
    }

    private static BigDecimal nz(BigDecimal v) {
        return v == null ? BigDecimal.ZERO : v;
    }

    private static String nz(String v) {
        return v == null ? "" : v;
    }

    private static String marks(int n) {
        return String.join(",", java.util.Collections.nCopies(n, "?"));
    }
}
