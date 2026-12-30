package com.zhul.erp.modules.finance.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.zhul.erp.common.utils.MoneyText;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.utils.MigratedGuard;
import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.framework.security.PermissionChecker;
import com.zhul.erp.framework.security.SecurityUtils;
import com.zhul.erp.modules.attachment.dto.AttachmentVO;
import com.zhul.erp.modules.attachment.service.AttachmentService;
import com.zhul.erp.modules.finance.constants.FinanceConstants;
import com.zhul.erp.modules.finance.dto.BatchPaymentRequest;
import com.zhul.erp.modules.finance.dto.PaymentQuery;
import com.zhul.erp.modules.finance.dto.PaymentStatsVO;
import com.zhul.erp.modules.finance.dto.PaymentVO;
import com.zhul.erp.common.utils.SensitiveDataMasker;
import com.zhul.erp.modules.finance.dto.PayeeAccountVO;
import com.zhul.erp.modules.finance.dto.PayeeQrVO;
import com.zhul.erp.modules.masterdata.constants.SupplierConstants;
import com.zhul.erp.modules.masterdata.repository.SupplierBankAccountMapper;
import com.zhul.erp.modules.masterdata.entity.SupplierBankAccountDO;
import com.zhul.erp.modules.finance.dto.ReceivedRefundRequest;
import com.zhul.erp.modules.finance.dto.RefundRequest;
import com.zhul.erp.modules.finance.dto.RegisterPaymentRequest;
import com.zhul.erp.modules.finance.entity.PayableDO;
import com.zhul.erp.modules.finance.entity.PaymentAllocationDO;
import com.zhul.erp.modules.finance.entity.PaymentDO;
import com.zhul.erp.modules.finance.repository.PayableMapper;
import com.zhul.erp.modules.finance.repository.PaymentAllocationMapper;
import com.zhul.erp.modules.finance.repository.PaymentMapper;
import com.zhul.erp.modules.sales.support.PiStore;
import com.zhul.erp.modules.system.constants.DocumentType;
import com.zhul.erp.modules.system.entity.BankAccountDO;
import com.zhul.erp.modules.system.repository.BankAccountMapper;
import com.zhul.erp.modules.system.service.BankAccountService;
import com.zhul.erp.modules.system.service.DocumentNumberService;
import com.zhul.erp.modules.system.service.LogService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * 付款单（spec finance/supplier-payment）：登记付款（公司对公、员工垫付）、欠款抵扣、供应商退款、作废。
 * 登记前按 ID 升序锁住涉及的应付单再校验；幂等键保证重复提交只生成一笔。
 */
@Service
@RequiredArgsConstructor
public class PaymentService {

    /** 付款截图的附件归属类型 */
    public static final String OWNER_TYPE = AttachmentService.PAYMENT;
    private static final String MENU = "付款单";
    private static final int MAX_PAGE_SIZE = 100;

    private final PaymentMapper paymentMapper;
    private final com.zhul.erp.modules.inventory.service.InventoryPeriods periods;
    private final PaymentAllocationMapper allocationMapper;
    private final PayableMapper payableMapper;
    private final PayableSyncService sync;
    private final PayableQueryService query;
    private final BankAccountMapper bankAccountMapper;
    private final BankAccountService bankAccountService;
    private final com.zhul.erp.modules.finance.support.FundPosting fundPosting;
    private final SupplierBankAccountMapper supplierAccountMapper;
    private final DocumentNumberService documentNumberService;
    private final AttachmentService attachments;
    private final PermissionChecker perm;
    private final LogService logService;
    private final com.zhul.erp.modules.purchase.service.PurchaseOrderService purchaseOrders;
    private final com.zhul.erp.modules.system.doclog.DocLogs docLogs;
    private final com.zhul.erp.modules.finance.repository.ReimbursementMapper reimbursementMapper;
    private final com.zhul.erp.modules.finance.repository.ReimbursementLineMapper reimbursementLineMapper;
    private final com.zhul.erp.modules.purchase.repository.PurchaseOrderMapper purchaseOrderMapper;
    private final com.zhul.erp.framework.security.DataScopeResolver dataScopeResolver;
    private final com.zhul.erp.modules.masterdata.service.impl.SupplierAttachmentSync supplierAttachments;
    private final com.zhul.erp.framework.storage.FileStorageService fileStorage;
    private final PayrollLinks payrollLinks;

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public PaymentVO register(RegisterPaymentRequest req) {
        // 工资要对应到人，只能在工资表里发放（spec finance/accounts-payable）
        payrollLinks.requireNotPayrollPayables(req.getAllocations().stream().map(RegisterPaymentRequest.Line::getPayableId).toList());
        return doRegister(req);
    }

    /** 工资表发放：核销工资应付单；调用方已锁工资表、核对人员与金额，与工资表同一事务 */
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public PaymentVO registerForPayroll(RegisterPaymentRequest req) {
        return doRegister(req);
    }

    private PaymentVO doRegister(RegisterPaymentRequest req) {
        PaymentDO dup = byKey(req.getIdempotencyKey());
        if (dup != null) {
            return toVo(dup);
        }
        int method = req.getMethod();
        if (method == FinanceConstants.METHOD_COMPANY) {
            if (!perm.has(FinanceConstants.PERM_REGISTER)) {
                throw new BizException("没有「付款登记」权限，公司对公付款由财务登记");
            }
            requireAccount(req.getBankAccountId(), method);
        } else if (method == FinanceConstants.METHOD_ADVANCE) {
            if (!perm.has(FinanceConstants.PERM_ADVANCE) && !perm.has(FinanceConstants.PERM_REGISTER)) {
                throw new BizException("没有「垫付登记」权限");
            }
        } else if (method == FinanceConstants.METHOD_PRIVATE) {
            if (!perm.has(FinanceConstants.PERM_REGISTER)) {
                throw new BizException("没有「付款登记」权限，私对私付款由财务登记");
            }
            requireAccount(req.getBankAccountId(), method);
        } else if (method == FinanceConstants.METHOD_DEDUCT) {
            if (!perm.has(FinanceConstants.PERM_REGISTER)) {
                throw new BizException("没有「付款登记」权限，账户扣款由财务登记");
            }
            requireAccount(req.getBankAccountId(), method);
        } else {
            throw new BizException("付款方式无效");
        }
        int channel = payChannel(method, req.getPayChannel(), req.getBankAccountId());
        if (req.getPayDate().isAfter(LocalDate.now())) {
            throw new BizException("付款日期不能晚于今天");
        }
        List<RegisterPaymentRequest.Line> targets = merge(req.getAllocations());
        List<RegisterPaymentRequest.Line> credits = merge(req.getCredits());
        TreeSet<Long> ids = new TreeSet<>();
        targets.forEach(l -> ids.add(l.getPayableId()));
        credits.forEach(l -> ids.add(l.getPayableId()));
        Map<Long, PayableDO> locked = lock(ids);
        PayableDO anchor = locked.get(targets.get(0).getPayableId());
        for (PayableDO p : locked.values()) {
            if (!samePayee(anchor, p)) {
                throw new BizException("只能核销同一收款方、同一币种的应付单");
            }
        }
        if (req.getDiscount() != null) {
            registerDiscount(req, targets, credits, locked);
        }
        BigDecimal amount = scale(req.getAmount());
        BigDecimal creditTotal = BigDecimal.ZERO;
        for (RegisterPaymentRequest.Line c : credits) {
            PayableDO src = locked.get(c.getPayableId());
            if (scale(c.getAmount()).compareTo(src.getCreditAmount()) > 0) {
                throw new BizException("应付单 " + src.getPayableNo() + " 的欠款只有 " + src.getCreditAmount() + "，请刷新后重试");
            }
            creditTotal = creditTotal.add(scale(c.getAmount()));
        }
        BigDecimal allocTotal = BigDecimal.ZERO;
        for (RegisterPaymentRequest.Line t : targets) {
            PayableDO p = locked.get(t.getPayableId());
            if (p.getStatus() == FinanceConstants.STATUS_CLOSED) {
                throw new BizException("应付单 " + p.getPayableNo() + " 已关闭，不能再核销");
            }
            BigDecimal unpaid = p.getAmount().subtract(p.getPaidAmount()).max(BigDecimal.ZERO);
            if (scale(t.getAmount()).compareTo(unpaid) > 0) {
                throw new BizException("应付单 " + p.getPayableNo() + " 未付金额已变化，请刷新后重试");
            }
            allocTotal = allocTotal.add(scale(t.getAmount()));
        }
        if (allocTotal.compareTo(amount.add(creditTotal)) != 0) {
            throw new BizException("核销合计须等于付款金额加欠款抵扣");
        }
        if (amount.add(creditTotal).signum() <= 0) {
            throw new BizException("付款金额须大于 0");
        }
        BigDecimal amountCny = cnyOf(anchor.getCurrencyCode(), amount, req.getAmountCny());

        PaymentDO pay = new PaymentDO();
        pay.setTenantId(PiStore.tenantId());
        pay.setPaymentNo(documentNumberService.next(DocumentType.PY));
        pay.setKind(FinanceConstants.KIND_PAYMENT);
        copyPayee(anchor, pay);
        pay.setMethod(method);
        pay.setPayChannel(channel);
        boolean viaAccount = method != FinanceConstants.METHOD_ADVANCE;
        pay.setBankAccountId(viaAccount ? req.getBankAccountId() : null);
        pay.setPayerAccount(method == FinanceConstants.METHOD_PRIVATE || method == FinanceConstants.METHOD_DEDUCT
                ? accountLabel(bankAccountMapper.selectById(req.getBankAccountId())) : "");
        pay.setAdvanceUser(method == FinanceConstants.METHOD_ADVANCE ? SecurityUtils.getCurrentUsername() : "");
        // 支付宝、微信扫对方收款码付款，不选对方银行账户，快照记「支付宝收款码」等
        SupplierBankAccountDO payeeAccount = channel == CHANNEL_BANK ? payeeAccount(anchor, method, req.getPayeeAccountId()) : null;
        pay.setPayeeAccountId(payeeAccount == null ? null : payeeAccount.getId());
        pay.setPayeeAccount(channel == CHANNEL_BANK ? payeeAccountLabel(payeeAccount) : SupplierConstants.PAY_QR_LABELS.get(channel));
        pay.setPayDate(req.getPayDate());
        pay.setCurrencyCode(anchor.getCurrencyCode());
        pay.setAmount(amount);
        pay.setAmountCny(amountCny);
        pay.setActualRate(rateOf(amount, amountCny));
        pay.setCreditUsed(creditTotal);
        pay.setRemark(req.getRemark() == null ? "" : req.getRemark().trim());
        pay.setReimburseStatus(method == FinanceConstants.METHOD_ADVANCE ? FinanceConstants.REIMBURSE_PENDING
                : FinanceConstants.REIMBURSE_NA);
        pay.setIdempotencyKey(req.getIdempotencyKey());
        periods.requireMoneyOpen(pay.getPayDate(), "登记");
        paymentMapper.insert(pay);
        fundPosting.payment(pay, null);
        allocate(pay, targets, credits);
        attachments.attach(OWNER_TYPE, pay.getId(), req.getAttachmentIds());
        // 外币采购订单付款后实际汇率变化，重算库存批次成本（openspec inventory-costing）
        com.zhul.erp.modules.inventory.service.InventoryCosting.Trigger paid = new com.zhul.erp.modules.inventory.service.InventoryCosting.Trigger(com.zhul.erp.modules.inventory.constants.InvConstants.CA_PAYMENT, "PY", pay.getId(), pay.getPaymentNo());
        ids.forEach(id -> sync.refresh(id, paid));
        logPayables(pay, allocationsOf(List.of(pay.getId())).getOrDefault(pay.getId(), List.of()), false);
        docLogs.add(DocumentType.PY, pay.getId(), "登记", "付款：" + MoneyText.of(pay.getCurrencyCode(), amount)
                + "，" + FinanceConstants.METHOD_NAMES.get(method) + "，收款方 " + pay.getPayeeName());
        logService.recordOperateLog(MENU, "登记付款", null, Map.of("paymentNo", pay.getPaymentNo(), "payee", pay.getPayeeName(),
                "amount", pay.getCurrencyCode() + " " + amount, "method", FinanceConstants.METHOD_NAMES.get(method)));
        return toVo(paymentMapper.selectById(pay.getId()));
    }

    /**
     * 私对私费用单保存时的付款（spec finance/expense「录入费用单」）：按付款登记规则生成私对私付款单并核销，
     * 对方收款账户用费用单填写的快照（对方没有供应商资料），付款截图复制费用单的凭证。与费用单同一事务。
     */
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public PaymentVO registerForExpense(RegisterPaymentRequest req, Long expenseId, String payeeAccount) {
        PaymentVO vo = register(req);
        paymentMapper.update(null, new LambdaUpdateWrapper<PaymentDO>()
                .set(PaymentDO::getPayeeAccount, payeeAccount)
                .eq(PaymentDO::getId, vo.getId()));
        if (attachments.listOf(OWNER_TYPE, vo.getId()).isEmpty()) {
            attachments.copyAll(AttachmentService.EXPENSE, expenseId, OWNER_TYPE, vo.getId());
        }
        return toVo(paymentMapper.selectById(vo.getId()));
    }

    /** 月度费用自动付款的幂等键前缀，也用来认出「可以不传截图」的付款单 */
    static final String MONTHLY_KEY = "MF-";

    /**
     * 月度费用的自动付款（openspec monthly-expense D3）：同一收款方、同一账户的多张费用单合成一笔，与费用单同一事务。
     * 只有这个入口可以不传付款截图，之后在付款单详情补传。
     */
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public PaymentVO registerForMonthly(RegisterPaymentRequest req, Long firstExpenseId) {
        req.setIdempotencyKey(MONTHLY_KEY + firstExpenseId);
        return register(req);
    }

    /** 批量付款一次最多核销的应付单数 */
    static final int MAX_BATCH_PAYABLES = 50;

    /**
     * 批量付款（spec「批量付款」）：每组一笔付款单，逐组复用 {@link #register}；整批同一事务，任一组失败整批回滚。
     * 组内付款金额先按各单当期应付、再按未付，都按到期日从早到晚（无到期日排最后）、再按编号依次核销；
     * 默认金额（当期应付合计）因此正好落在各单的当期应付上。幂等键为「批次键-组序号」。
     */
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public List<PaymentVO> batchRegister(BatchPaymentRequest req) {
        if (req.getMethod() != FinanceConstants.METHOD_COMPANY && req.getMethod() != FinanceConstants.METHOD_PRIVATE) {
            throw new BizException("批量付款只支持公司对公和私对私");
        }
        String key = req.getIdempotencyKey().trim();
        if (byKey(key + "-0") != null) {
            // 同一批次重复提交：返回已生成的付款单，不再按当前未付重新分配
            List<PaymentVO> done = new ArrayList<>(req.getGroups().size());
            for (int i = 0; i < req.getGroups().size(); i++) {
                PaymentDO p = byKey(key + "-" + i);
                if (p != null) {
                    done.add(toVo(p));
                }
            }
            return done;
        }
        TreeSet<Long> all = new TreeSet<>();
        int count = 0;
        for (BatchPaymentRequest.Group g : req.getGroups()) {
            for (Long id : g.getPayableIds()) {
                count++;
                if (id == null || !all.add(id)) {
                    throw new BizException("同一张应付单不能重复付款");
                }
            }
        }
        if (count > MAX_BATCH_PAYABLES) {
            throw new BizException("一次最多付 " + MAX_BATCH_PAYABLES + " 张应付单");
        }
        Map<Long, PayableDO> locked = lock(all);
        Map<Long, BigDecimal> dueNow = query.dueNowAmounts(new ArrayList<>(locked.values()));
        List<PaymentVO> out = new ArrayList<>(req.getGroups().size());
        for (int i = 0; i < req.getGroups().size(); i++) {
            BatchPaymentRequest.Group g = req.getGroups().get(i);
            List<PayableDO> rows = g.getPayableIds().stream().map(locked::get)
                    .sorted(java.util.Comparator.comparing(PayableDO::getNextDueDate,
                                    java.util.Comparator.nullsLast(java.util.Comparator.naturalOrder()))
                            .thenComparing(PayableDO::getPayableNo))
                    .toList();
            String who = rows.get(0).getPayeeName() + "（" + rows.get(0).getCurrencyCode() + "）";
            try {
                out.add(register(groupRequest(req, g, rows, i, dueNow)));
            } catch (BizException e) {
                throw new BizException(who + "：" + e.getMessage(), e);
            }
        }
        logService.recordOperateLog(MENU, "批量付款", null, Map.of("payments", out.size(), "payables", count));
        return out;
    }

    /**
     * 一组的单笔登记请求：先按各单当期应付、再按剩余未付，依次（按到期日）核销，不能超过未付合计。
     * rows 已按到期日排好；dueNow 为各单当期应付。
     */
    static RegisterPaymentRequest groupRequest(BatchPaymentRequest req, BatchPaymentRequest.Group g, List<PayableDO> rows, int index,
                                               Map<Long, BigDecimal> dueNow) {
        BigDecimal left = scale(g.getAmount());
        BigDecimal unpaidTotal = BigDecimal.ZERO;
        Map<Long, BigDecimal> take = new LinkedHashMap<>();
        for (PayableDO p : rows) {
            BigDecimal unpaid = p.getAmount().subtract(p.getPaidAmount()).max(BigDecimal.ZERO);
            unpaidTotal = unpaidTotal.add(unpaid);
            BigDecimal t = left.min(dueNow.getOrDefault(p.getId(), unpaid).min(unpaid));
            take.put(p.getId(), t);
            left = left.subtract(t);
        }
        for (PayableDO p : rows) {
            BigDecimal unpaid = p.getAmount().subtract(p.getPaidAmount()).max(BigDecimal.ZERO);
            BigDecimal t = left.min(unpaid.subtract(take.get(p.getId())));
            take.merge(p.getId(), t, BigDecimal::add);
            left = left.subtract(t);
        }
        List<RegisterPaymentRequest.Line> lines = new ArrayList<>(rows.size());
        take.forEach((id, amount) -> {
            if (amount.signum() > 0) {
                RegisterPaymentRequest.Line l = new RegisterPaymentRequest.Line();
                l.setPayableId(id);
                l.setAmount(amount);
                lines.add(l);
            }
        });
        if (left.signum() > 0) {
            throw new BizException("付款金额超过未付合计 " + unpaidTotal);
        }
        RegisterPaymentRequest r = new RegisterPaymentRequest();
        r.setMethod(req.getMethod());
        r.setBankAccountId(g.getBankAccountId());
        r.setPayeeAccountId(g.getPayeeAccountId());
        r.setPayDate(req.getPayDate());
        r.setAmount(scale(g.getAmount()));
        r.setAmountCny(g.getAmountCny());
        r.setAttachmentIds(g.getAttachmentIds());
        r.setAllocations(lines);
        r.setCredits(List.of());
        r.setRemark("");
        r.setIdempotencyKey(req.getIdempotencyKey().trim() + "-" + index);
        return r;
    }

    /**
     * 付款时登记供应商优惠：未付 − 本次核销 = 优惠金额，加到采购订单上并重算应付（同一事务，应付单已加锁）。
     * 只支持单张采购订单的应付单、不用欠款抵扣。
     */
    private void registerDiscount(RegisterPaymentRequest req, List<RegisterPaymentRequest.Line> targets,
                                  List<RegisterPaymentRequest.Line> credits, Map<Long, PayableDO> locked) {
        if (targets.size() != 1 || !credits.isEmpty()) {
            throw new BizException("只有单张采购订单付款时可以登记优惠");
        }
        PayableDO p = locked.get(targets.get(0).getPayableId());
        if (!Objects.equals(p.getSourceType(), FinanceConstants.SOURCE_PURCHASE_ORDER)) {
            throw new BizException("只有采购订单的应付单可以登记优惠");
        }
        BigDecimal unpaid = p.getAmount().subtract(p.getPaidAmount()).max(BigDecimal.ZERO);
        BigDecimal discount = unpaid.subtract(scale(targets.get(0).getAmount()));
        if (discount.signum() <= 0) {
            throw new BizException("付款金额已等于未付金额，不需要登记优惠");
        }
        purchaseOrders.addDiscountOnPayment(p.getSourceId(), req.getDiscount().getName(), discount);
        locked.put(p.getId(), payableMapper.selectById(p.getId()));
    }

    /** 按顺序把「实付 + 各笔欠款抵扣」填到各应付单；实付部分按实际汇率折人民币，尾差给最后一笔 */
    private void allocate(PaymentDO pay, List<RegisterPaymentRequest.Line> targets, List<RegisterPaymentRequest.Line> credits) {
        record Source(Long creditPayableId, BigDecimal left) {
        }
        Deque<Source> sources = new ArrayDeque<>();
        if (pay.getAmount().signum() > 0) {
            sources.add(new Source(null, pay.getAmount()));
        }
        credits.forEach(c -> sources.add(new Source(c.getPayableId(), scale(c.getAmount()))));
        List<PaymentAllocationDO> actual = new ArrayList<>();
        for (RegisterPaymentRequest.Line t : targets) {
            BigDecimal need = scale(t.getAmount());
            while (need.signum() > 0 && !sources.isEmpty()) {
                Source s = sources.poll();
                BigDecimal take = need.min(s.left());
                PaymentAllocationDO a = new PaymentAllocationDO();
                a.setTenantId(pay.getTenantId());
                a.setPaymentId(pay.getId());
                a.setPayableId(t.getPayableId());
                a.setAmount(take);
                a.setFromCredit(s.creditPayableId() == null ? 0 : 1);
                a.setCreditPayableId(s.creditPayableId());
                a.setAmountCny(BigDecimal.ZERO);
                if (s.creditPayableId() == null) {
                    actual.add(a);
                }
                allocationMapper.insert(a);
                need = need.subtract(take);
                if (s.left().compareTo(take) > 0) {
                    sources.push(new Source(s.creditPayableId(), s.left().subtract(take)));
                }
            }
        }
        BigDecimal assigned = BigDecimal.ZERO;
        for (int i = 0; i < actual.size(); i++) {
            PaymentAllocationDO a = actual.get(i);
            BigDecimal c = i == actual.size() - 1 ? pay.getAmountCny().subtract(assigned)
                    : a.getAmount().multiply(pay.getActualRate()).setScale(2, RoundingMode.HALF_UP);
            assigned = assigned.add(c);
            a.setAmountCny(c);
            allocationMapper.updateById(a);
        }
    }

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public PaymentVO refund(RefundRequest req) {
        PaymentDO dup = byKey(req.getIdempotencyKey());
        if (dup != null) {
            return toVo(dup);
        }
        if (!perm.has(FinanceConstants.PERM_REGISTER)) {
            throw new BizException("没有「付款登记」权限");
        }
        requireAccount(req.getBankAccountId(), null);
        if (req.getRefundDate().isAfter(LocalDate.now())) {
            throw new BizException("退款日期不能晚于今天");
        }
        PayableDO p = lock(new TreeSet<>(List.of(req.getPayableId()))).get(req.getPayableId());
        BigDecimal amount = scale(req.getAmount());
        if (amount.compareTo(p.getCreditAmount()) > 0) {
            throw new BizException("退款不能超过欠款 " + p.getCreditAmount());
        }
        BigDecimal amountCny = cnyOf(p.getCurrencyCode(), amount, req.getAmountCny());
        PaymentDO pay = new PaymentDO();
        pay.setTenantId(PiStore.tenantId());
        pay.setPaymentNo(documentNumberService.next(DocumentType.PY));
        pay.setKind(FinanceConstants.KIND_REFUND);
        copyPayee(p, pay);
        pay.setMethod(FinanceConstants.METHOD_COMPANY);
        pay.setBankAccountId(req.getBankAccountId());
        pay.setAdvanceUser("");
        pay.setPayDate(req.getRefundDate());
        pay.setCurrencyCode(p.getCurrencyCode());
        pay.setAmount(amount);
        pay.setAmountCny(amountCny);
        pay.setActualRate(rateOf(amount, amountCny));
        pay.setCreditUsed(BigDecimal.ZERO);
        pay.setRemark(req.getRemark() == null ? "" : req.getRemark().trim());
        pay.setReimburseStatus(FinanceConstants.REIMBURSE_NA);
        pay.setIdempotencyKey(req.getIdempotencyKey());
        periods.requireMoneyOpen(pay.getPayDate(), "登记");
        paymentMapper.insert(pay);
        fundPosting.payment(pay, null);
        PaymentAllocationDO a = new PaymentAllocationDO();
        a.setTenantId(pay.getTenantId());
        a.setPaymentId(pay.getId());
        a.setPayableId(p.getId());
        a.setAmount(amount);
        a.setAmountCny(amountCny);
        a.setFromCredit(2);
        allocationMapper.insert(a);
        attachments.attach(OWNER_TYPE, pay.getId(), req.getAttachmentIds());
        sync.refresh(p.getId(), new com.zhul.erp.modules.inventory.service.InventoryCosting.Trigger(com.zhul.erp.modules.inventory.constants.InvConstants.CA_SUPPLIER_REFUND, "PY", pay.getId(), pay.getPaymentNo()));
        logPayables(pay, List.of(a), false);
        docLogs.add(DocumentType.PY, pay.getId(), "登记", "供应商退款：" + MoneyText.of(pay.getCurrencyCode(), amount)
                + "，冲减应付单 " + p.getPayableNo());
        logService.recordOperateLog(MENU, "登记供应商退款", null, Map.of("paymentNo", pay.getPaymentNo(), "payable", p.getPayableNo(),
                "amount", pay.getCurrencyCode() + " " + amount));
        return toVo(paymentMapper.selectById(pay.getId()));
    }

    /**
     * 员工登记已收到供应商退款（③b）：只能对本人垫付过、有欠款的应付单登记；冲减欠款，成为本人待报销的负数项。
     */
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public PaymentVO refundReceived(ReceivedRefundRequest req, boolean advancedByMe) {
        PaymentDO dup = byKey(req.getIdempotencyKey());
        if (dup != null) {
            return toVo(dup);
        }
        if (!advancedByMe) {
            throw new BizException("只能对你垫付过的应付单登记已收到退款");
        }
        if (req.getReceivedDate().isAfter(LocalDate.now())) {
            throw new BizException("收到日期不能晚于今天");
        }
        PayableDO p = lock(new TreeSet<>(List.of(req.getPayableId()))).get(req.getPayableId());
        BigDecimal amount = scale(req.getAmount());
        if (amount.compareTo(p.getCreditAmount()) > 0) {
            throw new BizException("退款不能超过欠款 " + p.getCreditAmount());
        }
        BigDecimal amountCny = cnyOf(p.getCurrencyCode(), amount, req.getAmountCny());
        return received(p, amount, amountCny, req.getReceivedDate(), req.getRemark(), req.getAttachmentIds(),
                SecurityUtils.getCurrentUsername(), req.getIdempotencyKey());
    }

    /**
     * 采购订单取消选「会退款」时，以垫付人名义自动登记已收到退款（openspec po-cancel-refund）：不校验当前用户是否垫付人，
     * 收到日期为当天，不要求截图；金额不超过欠款。调用方在取消的事务内，应付单已由本方法加锁。
     */
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public PaymentVO receivedOnCancel(Long payableId, String advanceUser, BigDecimal amount, BigDecimal amountCny,
                                      String remark, String idempotencyKey) {
        PaymentDO dup = byKey(idempotencyKey);
        if (dup != null) {
            return toVo(dup);
        }
        PayableDO p = lock(new TreeSet<>(List.of(payableId))).get(payableId);
        BigDecimal amt = scale(amount).min(p.getCreditAmount());
        if (amt.signum() <= 0) {
            return null;
        }
        BigDecimal cny = "CNY".equals(p.getCurrencyCode()) ? amt : scale(amountCny);
        return received(p, amt, cny, LocalDate.now(), remark, List.of(), advanceUser, idempotencyKey);
    }

    private PaymentVO received(PayableDO p, BigDecimal amount, BigDecimal amountCny, LocalDate date, String remark,
                               List<Long> attachmentIds, String advanceUser, String idempotencyKey) {
        PaymentDO pay = new PaymentDO();
        pay.setTenantId(PiStore.tenantId());
        pay.setPaymentNo(documentNumberService.next(DocumentType.PY));
        pay.setKind(FinanceConstants.KIND_REFUND);
        copyPayee(p, pay);
        pay.setMethod(FinanceConstants.METHOD_ADVANCE);
        pay.setAdvanceUser(advanceUser);
        pay.setPayDate(date);
        pay.setCurrencyCode(p.getCurrencyCode());
        pay.setAmount(amount);
        pay.setAmountCny(amountCny);
        pay.setActualRate(rateOf(amount, amountCny));
        pay.setCreditUsed(BigDecimal.ZERO);
        pay.setRemark(remark == null ? "" : remark.trim());
        pay.setReimburseStatus(FinanceConstants.REIMBURSE_PENDING);
        pay.setIdempotencyKey(idempotencyKey);
        periods.requireMoneyOpen(pay.getPayDate(), "登记");
        paymentMapper.insert(pay);
        fundPosting.payment(pay, null);
        PaymentAllocationDO a = new PaymentAllocationDO();
        a.setTenantId(pay.getTenantId());
        a.setPaymentId(pay.getId());
        a.setPayableId(p.getId());
        a.setAmount(amount);
        a.setAmountCny(amountCny);
        a.setFromCredit(2);
        allocationMapper.insert(a);
        attachments.attach(OWNER_TYPE, pay.getId(), attachmentIds);
        sync.refresh(p.getId(), new com.zhul.erp.modules.inventory.service.InventoryCosting.Trigger(com.zhul.erp.modules.inventory.constants.InvConstants.CA_SUPPLIER_REFUND, "PY", pay.getId(), pay.getPaymentNo()));
        logPayables(pay, List.of(a), false);
        docLogs.add(DocumentType.PY, pay.getId(), "登记", "已收到供应商退款：" + MoneyText.of(pay.getCurrencyCode(), amount)
                + "，冲减应付单 " + p.getPayableNo());
        logService.recordOperateLog(MENU, "登记已收到退款", null, Map.of("paymentNo", pay.getPaymentNo(), "payable", p.getPayableNo(),
                "amount", pay.getCurrencyCode() + " " + amount));
        return toVo(paymentMapper.selectById(pay.getId()));
    }

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public PaymentVO voidPayment(Long id, String reason) {
        PaymentDO pay = visible(id);
        MigratedGuard.requireEditable(pay.getMigrated());
        if (pay.getVoidAt() != null) {
            throw new BizException("付款单已作废");
        }
        if (Objects.equals(pay.getKind(), FinanceConstants.KIND_REIMBURSE)) {
            throw new BizException("报销付款请在报销单上撤销已付");
        }
        if (!hasVoidRight(pay)) {
            throw new BizException("只有登记人或有「付款登记」权限的人可以作废");
        }
        return doVoid(id, reason);
    }

    /**
     * 采购订单取消选「会退款」时，作废员工垫付（openspec po-cancel-refund）；也用于撤回待报销项。
     * 不校验「登记人或付款登记权限」，由调用方校验；已进报销单、欠款已被使用时仍拒绝。
     */
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public PaymentVO voidBySystem(Long id, String reason) {
        PaymentDO pay = visible(id);
        MigratedGuard.requireEditable(pay.getMigrated());
        if (pay.getVoidAt() != null) {
            throw new BizException("付款单已作废");
        }
        if (Objects.equals(pay.getKind(), FinanceConstants.KIND_REIMBURSE)) {
            throw new BizException("报销付款请在报销单上撤销已付");
        }
        return doVoid(id, reason);
    }

    private PaymentVO doVoid(Long id, String reason) {
        PaymentDO pay;
        // 先锁工资表再锁应付单，和发放的加锁顺序一致
        payrollLinks.lockSheetOfPayment(id);
        List<PaymentAllocationDO> allocs = allocationsOf(List.of(id)).getOrDefault(id, List.of());
        TreeSet<Long> ids = new TreeSet<>();
        allocs.forEach(a -> {
            ids.add(a.getPayableId());
            if (a.getCreditPayableId() != null) {
                ids.add(a.getCreditPayableId());
            }
        });
        lock(ids);
        pay = paymentMapper.selectOne(new LambdaQueryWrapper<PaymentDO>().eq(PaymentDO::getId, id).last("FOR UPDATE"));
        if (pay.getVoidAt() != null) {
            throw new BizException("付款单已作废");
        }
        if (Objects.equals(pay.getReimburseStatus(), FinanceConstants.REIMBURSE_CLAIMED)) {
            throw new BizException("这笔垫付已进入报销单，不能作废");
        }
        requireCreditUnused(id, allocs);
        LocalDateTime now = LocalDateTime.now();
        periods.requireMoneyOpen(pay.getPayDate(), "作废");
        pay.setVoidAt(now);
        pay.setVoidBy(SecurityUtils.getCurrentUsername());
        pay.setVoidReason(reason.trim());
        paymentMapper.updateById(pay);
        fundPosting.voidPayment(pay, pay.getVoidReason());
        allocationMapper.update(null, new LambdaUpdateWrapper<PaymentAllocationDO>()
                .eq(PaymentAllocationDO::getPaymentId, id)
                .isNull(PaymentAllocationDO::getDeletedAt)
                .set(PaymentAllocationDO::getDeletedAt, now)
                .set(PaymentAllocationDO::getUpdateTime, now)
                .set(PaymentAllocationDO::getUpdateBy, SecurityUtils.getCurrentUsername()));
        com.zhul.erp.modules.inventory.service.InventoryCosting.Trigger voided = new com.zhul.erp.modules.inventory.service.InventoryCosting.Trigger(com.zhul.erp.modules.inventory.constants.InvConstants.CA_PAYMENT_VOID, "PY", pay.getId(), pay.getPaymentNo());
        ids.forEach(payableId -> sync.refresh(payableId, voided));
        payrollLinks.paymentVoided(id, pay.getPaymentNo());
        docLogs.add(DocumentType.PY, id, "作废", reason.trim());
        logPayables(pay, allocs, true);
        logService.recordOperateLog(MENU, "作废付款", Map.of("paymentNo", pay.getPaymentNo(), "status", "有效"),
                Map.of("paymentNo", pay.getPaymentNo(), "status", "已作废", "reason", reason.trim()));
        return toVo(pay);
    }

    /**
     * 这笔付款实付进去的应付若已形成欠款并被其他有效单据使用（抵扣到别的应付，或收到供应商退款），不能直接作废：
     * 作废会让来源少了这笔钱，后续抵扣却仍算已付。需先作废那些单据（audit BUS-009）。调用方已锁住相关应付。
     */
    private void requireCreditUnused(Long paymentId, List<PaymentAllocationDO> allocs) {
        Set<Long> paidInto = allocs.stream()
                .filter(a -> a.getFromCredit() == null || a.getFromCredit() == 0)
                .map(PaymentAllocationDO::getPayableId)
                .collect(Collectors.toCollection(TreeSet::new));
        if (paidInto.isEmpty()) {
            return;
        }
        List<Long> users = allocationMapper.selectList(new LambdaQueryWrapper<PaymentAllocationDO>()
                        .select(PaymentAllocationDO::getPaymentId)
                        .ne(PaymentAllocationDO::getPaymentId, paymentId)
                        .isNull(PaymentAllocationDO::getDeletedAt)
                        .and(w -> w.nested(x -> x.eq(PaymentAllocationDO::getFromCredit, 1)
                                        .in(PaymentAllocationDO::getCreditPayableId, paidInto))
                                .or().nested(x -> x.eq(PaymentAllocationDO::getFromCredit, 2)
                                        .in(PaymentAllocationDO::getPayableId, paidInto))))
                .stream().map(PaymentAllocationDO::getPaymentId).distinct().toList();
        if (users.isEmpty()) {
            return;
        }
        List<String> nos = paymentMapper.selectBatchIds(users).stream()
                .filter(p -> p.getVoidAt() == null && p.getDeletedAt() == null)
                .map(PaymentDO::getPaymentNo).sorted().toList();
        if (!nos.isEmpty()) {
            throw new BizException("这笔付款形成的欠款已被 " + String.join("、", nos) + " 使用，请先作废这些单据");
        }
    }

    public PageResult<PaymentVO> page(PaymentQuery q) {
        int size = q.getPageSize() == null ? 20 : Math.min(Math.max(q.getPageSize(), 1), MAX_PAGE_SIZE);
        int page = q.getPage() == null ? 1 : Math.max(q.getPage(), 1);
        LambdaQueryWrapper<PaymentDO> w = listFilter(q);
        w.orderByDesc(PaymentDO::getUpdateTime).orderByDesc(PaymentDO::getId);
        Page<PaymentDO> p = paymentMapper.selectPage(new Page<>(page, size), w);
        return PageResult.of(p.getTotal(), toVos(p.getRecords()));
    }

    /** 符合列表条件的张数，口径同 page（默认不含已作废） */
    public long count(PaymentQuery q) {
        return paymentMapper.selectCount(listFilter(q));
    }

    /** 列表条件：筛选项加「不看已作废」 */
    private LambdaQueryWrapper<PaymentDO> listFilter(PaymentQuery q) {
        LambdaQueryWrapper<PaymentDO> w = filter(q);
        if (!Boolean.TRUE.equals(q.getShowVoid())) {
            w.isNull(PaymentDO::getVoidAt);
        }
        return w;
    }

    /** 付款人民币合计：没有选日期时取本月；只算有效的付款（不含退款） */
    public PaymentStatsVO stats(PaymentQuery q) {
        PaymentQuery scope = q == null ? new PaymentQuery() : q;
        if (scope.getDateFrom() == null && scope.getDateTo() == null) {
            LocalDate today = LocalDate.now();
            scope.setDateFrom(today.withDayOfMonth(1));
            scope.setDateTo(today.withDayOfMonth(today.lengthOfMonth()));
        }
        LambdaQueryWrapper<PaymentDO> w = filter(scope).isNull(PaymentDO::getVoidAt)
                .in(PaymentDO::getKind, FinanceConstants.KIND_PAYMENT, FinanceConstants.KIND_REIMBURSE)
                .select(PaymentDO::getKind, PaymentDO::getMethod, PaymentDO::getAmountCny);
        PaymentStatsVO vo = new PaymentStatsVO();
        for (PaymentDO p : paymentMapper.selectList(w)) {
            // 报销付款单独统计，不计入付款合计（垫付时已经算过一次）
            if (p.getKind() == FinanceConstants.KIND_REIMBURSE) {
                vo.setReimburse(vo.getReimburse().add(p.getAmountCny()));
                continue;
            }
            vo.setTotal(vo.getTotal().add(p.getAmountCny()));
            if (p.getMethod() == FinanceConstants.METHOD_ADVANCE) {
                vo.setAdvance(vo.getAdvance().add(p.getAmountCny()));
            } else if (p.getMethod() == FinanceConstants.METHOD_PRIVATE) {
                vo.setPersonal(vo.getPersonal().add(p.getAmountCny()));
            } else {
                vo.setCompany(vo.getCompany().add(p.getAmountCny()));
            }
            vo.setCount(vo.getCount() + 1);
        }
        return vo;
    }

    private LambdaQueryWrapper<PaymentDO> filter(PaymentQuery q) {
        LambdaQueryWrapper<PaymentDO> w = new LambdaQueryWrapper<PaymentDO>()
                .eq(PaymentDO::getTenantId, PiStore.tenantId())
                .isNull(PaymentDO::getDeletedAt);
        if (StringUtils.hasText(q.getKeyword())) {
            String k = q.getKeyword().trim();
            w.and(x -> x.like(PaymentDO::getPaymentNo, k).or().like(PaymentDO::getPayeeName, k));
        }
        if (q.getDateFrom() != null) {
            w.ge(PaymentDO::getPayDate, q.getDateFrom());
        }
        if (q.getDateTo() != null) {
            w.le(PaymentDO::getPayDate, q.getDateTo());
        }
        if (q.getMethod() != null) {
            w.eq(PaymentDO::getMethod, q.getMethod());
        }
        if (StringUtils.hasText(q.getAdvanceUser())) {
            w.eq(PaymentDO::getAdvanceUser, q.getAdvanceUser().trim());
        }
        if (StringUtils.hasText(q.getCurrencyCode())) {
            w.eq(PaymentDO::getCurrencyCode, q.getCurrencyCode());
        }
        if (q.getKind() != null) {
            w.eq(PaymentDO::getKind, q.getKind());
        }
        if (q.getSupplierId() != null) {
            w.eq(PaymentDO::getSupplierId, q.getSupplierId());
        }
        return w;
    }

    /** 应付单操作日志（change finance-ap-fx-docs）：付款核销、欠款抵扣转入转出、供应商退款、付款作废 */
    private void logPayables(PaymentDO pay, List<PaymentAllocationDO> allocs, boolean voided) {
        Set<Long> ids = new TreeSet<>();
        allocs.forEach(a -> {
            ids.add(a.getPayableId());
            if (a.getCreditPayableId() != null) {
                ids.add(a.getCreditPayableId());
            }
        });
        if (ids.isEmpty()) {
            return;
        }
        Map<Long, String> nos = payableMapper.selectBatchIds(ids).stream()
                .collect(Collectors.toMap(PayableDO::getId, PayableDO::getPayableNo));
        for (PaymentAllocationDO a : allocs) {
            String amt = MoneyText.of(pay.getCurrencyCode(), a.getAmount());
            int from = a.getFromCredit() == null ? 0 : a.getFromCredit();
            if (voided) {
                docLogs.add(DocumentType.AP, a.getPayableId(), "付款作废", pay.getPaymentNo() + " 作废，撤回 " + amt);
                if (a.getCreditPayableId() != null) {
                    docLogs.add(DocumentType.AP, a.getCreditPayableId(), "付款作废",
                            pay.getPaymentNo() + " 作废，欠款抵扣 " + amt + " 退回本单");
                }
            } else if (from == 1) {
                docLogs.add(DocumentType.AP, a.getPayableId(), "欠款抵扣转入",
                        pay.getPaymentNo() + " 从 " + nos.get(a.getCreditPayableId()) + " 抵扣 " + amt);
                docLogs.add(DocumentType.AP, a.getCreditPayableId(), "欠款抵扣转出",
                        pay.getPaymentNo() + " 抵扣到 " + nos.get(a.getPayableId()) + " " + amt);
            } else if (from == 2) {
                docLogs.add(DocumentType.AP, a.getPayableId(), "供应商退款", pay.getPaymentNo() + " 退回 " + amt);
            } else {
                docLogs.add(DocumentType.AP, a.getPayableId(), "付款核销", pay.getPaymentNo() + " 核销 " + amt);
            }
        }
    }

    // ---------------------------------------------------------------- 详情、备注与附件（change finance-cash-docs）

    private static final Map<Integer, String> AP_STATUS_NAMES = Map.of(1, "未付", 2, "部分付款", 3, "已付清", 4, "已关闭");
    private static final Map<Integer, String> BX_STATUS_NAMES = Map.of(FinanceConstants.BX_PENDING, "待付款",
            FinanceConstants.BX_PAID, "已报销", FinanceConstants.BX_WITHDRAWN, "已撤回");

    /** 「付款管理」菜单看全部；只有采购订单菜单的，看核销到自己数据权限内采购订单的付款单 */
    public PaymentVO detail(Long id) {
        PaymentDO p = visible(id);
        boolean finance = perm.canAccessMenu("/finance/payments");
        List<PaymentAllocationDO> allocs = allocationsOf(List.of(id)).getOrDefault(id, List.of());
        Map<Long, PayableDO> payables = payablesOf(allocs);
        if (!finance && !purchaseVisible(payables.values())) {
            throw new BizException("付款单不存在");
        }
        PaymentVO vo = toVo(p);
        vo.setFiles(attachments.listOf(OWNER_TYPE, id));
        List<com.zhul.erp.modules.finance.entity.ReimbursementDO> bxs = reimbursementsOf(p);
        vo.setRelated(related(allocs, payables, bxs));
        vo.setLogs(docLogs.list(DocumentType.PY, id));
        vo.setEditable(finance && p.getVoidAt() == null && !MigratedGuard.isMigrated(p.getMigrated()));
        if (p.getVoidAt() == null && !vo.isCanVoid() && hasVoidRight(p)) {
            String bx = bxs.stream().filter(b -> b.getStatus() != FinanceConstants.BX_WITHDRAWN)
                    .map(com.zhul.erp.modules.finance.entity.ReimbursementDO::getReimburseNo).findFirst().orElse(null);
            if (Objects.equals(p.getKind(), FinanceConstants.KIND_REIMBURSE)) {
                vo.setVoidBlockedReason("报销付款请在报销单" + (bx == null ? "" : " " + bx) + " 上撤销已付");
            } else if (Objects.equals(p.getReimburseStatus(), FinanceConstants.REIMBURSE_CLAIMED)) {
                vo.setVoidBlockedReason("这笔垫付已进入报销单" + (bx == null ? "" : " " + bx) + "，不能作废");
            } else if (MigratedGuard.isMigrated(p.getMigrated())) {
                vo.setVoidBlockedReason(MigratedGuard.MESSAGE);
            }
            // 没有作废权限的不提示（不显示作废按钮）
        }
        return vo;
    }

    @Transactional(rollbackFor = Exception.class)
    public PaymentVO remark(Long id, String remark) {
        PaymentDO p = editable(id);
        String text = remark == null ? "" : remark.trim();
        if (text.length() > 500) {
            throw new BizException("备注最多 500 字");
        }
        p.setRemark(text);
        paymentMapper.updateById(p);
        docLogs.add(DocumentType.PY, id, "修改备注", text.isEmpty() ? "清空备注" : text);
        return detail(id);
    }

    @Transactional(rollbackFor = Exception.class)
    public PaymentVO attach(Long id, List<Long> ids) {
        editable(id);
        attachments.attach(OWNER_TYPE, id, ids);
        docLogs.add(DocumentType.PY, id, "上传附件", ids.size() + " 个");
        return detail(id);
    }

    @Transactional(rollbackFor = Exception.class)
    public PaymentVO removeAttachment(Long id, Long attachmentId) {
        editable(id);
        attachments.remove(OWNER_TYPE, id, attachmentId);
        docLogs.add(DocumentType.PY, id, "删除附件", "");
        return detail(id);
    }

    private PaymentDO editable(Long id) {
        visible(id);
        PaymentDO p = paymentMapper.selectOne(new LambdaQueryWrapper<PaymentDO>().eq(PaymentDO::getId, id).last("FOR UPDATE"));
        MigratedGuard.requireEditable(p.getMigrated());
        if (p.getVoidAt() != null) {
            throw new BizException("付款单已作废");
        }
        return p;
    }

    private Map<Long, PayableDO> payablesOf(List<PaymentAllocationDO> allocs) {
        List<Long> ids = allocs.stream().map(PaymentAllocationDO::getPayableId).distinct().toList();
        return ids.isEmpty() ? Map.of() : payableMapper.selectBatchIds(ids).stream()
                .collect(Collectors.toMap(PayableDO::getId, Function.identity()));
    }

    /**
     * 付款单附件的访问链接（audit SEC-005）：与详情、报销一致——付款与应付管理看全部；只有采购订单菜单的按核销到的采购订单采购员；
     * 运费账单菜单看核销到运费账单应付的；报销菜单看自己垫付的，有报销付款权限的看全部
     */
    public boolean attachmentVisible(Long id) {
        PaymentDO p = id == null ? null : paymentMapper.selectById(id);
        if (p == null || p.getDeletedAt() != null || !Objects.equals(p.getTenantId(), PiStore.tenantId())) {
            return false;
        }
        if (perm.canAccessMenu("/finance/payments") || perm.canAccessMenu("/finance/payables")) {
            return true;
        }
        if (perm.canAccessMenu("/finance/reimbursements") && (perm.has(FinanceConstants.PERM_REIMBURSE_PAY)
                || StringUtils.hasText(p.getAdvanceUser()) && p.getAdvanceUser().equals(SecurityUtils.getCurrentUsername()))) {
            return true;
        }
        java.util.Collection<PayableDO> payables = payablesOf(allocationsOf(List.of(id)).getOrDefault(id, List.of())).values();
        return purchaseVisible(payables) || perm.canAccessMenu("/logistics/statements")
                && payables.stream().anyMatch(x -> Objects.equals(x.getSourceType(), FinanceConstants.SOURCE_STATEMENT));
    }

    private boolean purchaseVisible(java.util.Collection<PayableDO> payables) {
        if (!perm.canAccessMenu("/purchase/orders")) {
            return false;
        }
        List<Long> poIds = payables.stream().filter(x -> Objects.equals(x.getSourceType(), FinanceConstants.SOURCE_PURCHASE_ORDER))
                .map(PayableDO::getSourceId).filter(Objects::nonNull).distinct().toList();
        if (poIds.isEmpty()) {
            return false;
        }
        com.zhul.erp.framework.security.DataScope scope = dataScopeResolver.current();
        return purchaseOrderMapper.selectBatchIds(poIds).stream()
                .anyMatch(po -> po.getDeletedAt() == null && scope.canSee(po.getPurchaserId()));
    }

    /** 垫付进入的报销单（未撤回的行），或报销付款对应的报销单 */
    private List<com.zhul.erp.modules.finance.entity.ReimbursementDO> reimbursementsOf(PaymentDO p) {
        List<Long> bxIds = new ArrayList<>();
        if (Objects.equals(p.getKind(), FinanceConstants.KIND_REIMBURSE)) {
            reimbursementMapper.selectList(new LambdaQueryWrapper<com.zhul.erp.modules.finance.entity.ReimbursementDO>()
                            .eq(com.zhul.erp.modules.finance.entity.ReimbursementDO::getTenantId, p.getTenantId())
                            .eq(com.zhul.erp.modules.finance.entity.ReimbursementDO::getPaymentId, p.getId())
                            .isNull(com.zhul.erp.modules.finance.entity.ReimbursementDO::getDeletedAt))
                    .forEach(b -> bxIds.add(b.getId()));
        } else if (Objects.equals(p.getMethod(), FinanceConstants.METHOD_ADVANCE)) {
            reimbursementLineMapper.selectList(new LambdaQueryWrapper<com.zhul.erp.modules.finance.entity.ReimbursementLineDO>()
                            .eq(com.zhul.erp.modules.finance.entity.ReimbursementLineDO::getTenantId, p.getTenantId())
                            .in(com.zhul.erp.modules.finance.entity.ReimbursementLineDO::getSourceType,
                                    FinanceConstants.ITEM_PAYMENT, FinanceConstants.ITEM_REFUND)
                            .eq(com.zhul.erp.modules.finance.entity.ReimbursementLineDO::getSourceId, p.getId())
                            .isNull(com.zhul.erp.modules.finance.entity.ReimbursementLineDO::getDeletedAt))
                    .forEach(l -> bxIds.add(l.getReimbursementId()));
        }
        if (bxIds.isEmpty()) {
            return List.of();
        }
        return reimbursementMapper.selectBatchIds(bxIds.stream().distinct().toList()).stream()
                .sorted(java.util.Comparator.comparing(com.zhul.erp.modules.finance.entity.ReimbursementDO::getId).reversed())
                .toList();
    }

    /** 关联单据：应付单、应付单的来源（采购订单 / 运费账单 / 费用单）、报销单 */
    private List<com.zhul.erp.modules.system.doclog.DocRefVO> related(List<PaymentAllocationDO> allocs, Map<Long, PayableDO> payables,
                                                                      List<com.zhul.erp.modules.finance.entity.ReimbursementDO> bxs) {
        List<com.zhul.erp.modules.system.doclog.DocRefVO> out = new ArrayList<>();
        java.util.Set<String> seen = new java.util.HashSet<>();
        for (PaymentAllocationDO a : allocs) {
            PayableDO ap = payables.get(a.getPayableId());
            if (ap == null || !seen.add("AP" + ap.getId())) {
                continue;
            }
            out.add(new com.zhul.erp.modules.system.doclog.DocRefVO(DocumentType.AP.name(), ap.getId(), ap.getPayableNo(),
                    ap.getStatus(), AP_STATUS_NAMES.get(ap.getStatus())));
        }
        for (PayableDO ap : payables.values()) {
            String type = Objects.equals(ap.getSourceType(), FinanceConstants.SOURCE_PURCHASE_ORDER) ? DocumentType.PO.name()
                    : Objects.equals(ap.getSourceType(), FinanceConstants.SOURCE_STATEMENT) ? DocumentType.ST.name()
                    : Objects.equals(ap.getSourceType(), FinanceConstants.SOURCE_EXPENSE) ? DocumentType.FE.name() : null;
            if (type != null && ap.getSourceId() != null && seen.add(type + ap.getSourceId())) {
                out.add(new com.zhul.erp.modules.system.doclog.DocRefVO(type, ap.getSourceId(), ap.getSourceNo(), null, null));
            }
        }
        bxs.forEach(b -> out.add(new com.zhul.erp.modules.system.doclog.DocRefVO(DocumentType.BX.name(), b.getId(),
                b.getReimburseNo(), b.getStatus(), BX_STATUS_NAMES.get(b.getStatus()))));
        return out;
    }

    private PaymentDO visible(Long id) {
        PaymentDO p = paymentMapper.selectOne(new LambdaQueryWrapper<PaymentDO>()
                .eq(PaymentDO::getId, id)
                .eq(PaymentDO::getTenantId, PiStore.tenantId())
                .isNull(PaymentDO::getDeletedAt));
        if (p == null) {
            throw new BizException("付款单不存在");
        }
        return p;
    }

    private boolean canVoid(PaymentDO p) {
        return p.getVoidAt() == null && !Objects.equals(p.getReimburseStatus(), FinanceConstants.REIMBURSE_CLAIMED)
                && !Objects.equals(p.getKind(), FinanceConstants.KIND_REIMBURSE) && !MigratedGuard.isMigrated(p.getMigrated())
                && hasVoidRight(p);
    }

    /** 登记人本人或有付款登记权限的人 */
    private boolean hasVoidRight(PaymentDO p) {
        return Objects.equals(p.getCreateBy(), SecurityUtils.getCurrentUsername()) || perm.has(FinanceConstants.PERM_REGISTER);
    }

    private PaymentDO byKey(String key) {
        return paymentMapper.selectOne(new LambdaQueryWrapper<PaymentDO>()
                .eq(PaymentDO::getTenantId, PiStore.tenantId())
                .eq(PaymentDO::getIdempotencyKey, key));
    }

    /** 按 ID 升序逐个加锁，避免并发登记互相等待成环 */
    private Map<Long, PayableDO> lock(TreeSet<Long> ids) {
        Map<Long, PayableDO> out = new LinkedHashMap<>();
        for (Long id : ids) {
            PayableDO p = payableMapper.selectOne(new LambdaQueryWrapper<PayableDO>()
                    .eq(PayableDO::getId, id)
                    .eq(PayableDO::getTenantId, PiStore.tenantId())
                    .isNull(PayableDO::getDeletedAt)
                    .last("FOR UPDATE"));
            if (p == null) {
                throw new BizException("应付单不存在");
            }
            out.put(id, p);
        }
        return out;
    }

    static final int CHANNEL_BANK = 1;

    /**
     * 付款渠道：只有私对私能用支付宝、微信。我方付款账户：银行卡付款要是银行账户；
     * 支付宝、微信付款可以是同一渠道的余额账户，也可以是对私银行卡（绑在支付宝、微信里扣款，audit BUS-096）
     */
    private int payChannel(int method, Integer requested, Long bankAccountId) {
        int channel = requested == null ? CHANNEL_BANK : requested;
        if (!SupplierConstants.PAY_QR_LABELS.containsKey(channel) && channel != CHANNEL_BANK) {
            throw new BizException("付款渠道不正确");
        }
        if (method != FinanceConstants.METHOD_PRIVATE) {
            if (channel != CHANNEL_BANK) {
                throw new BizException("只有私对私能用支付宝、微信付款");
            }
            return CHANNEL_BANK;
        }
        BankAccountDO b = bankAccountMapper.selectById(bankAccountId);
        int own = b == null || b.getPayChannel() == null ? CHANNEL_BANK : b.getPayChannel();
        if (own != channel && !(channel != CHANNEL_BANK && own == CHANNEL_BANK)) {
            throw new BizException(channel == CHANNEL_BANK ? "银行卡付款请选择我方的对私银行账户"
                    : "用" + (channel == 2 ? "支付宝" : "微信") + "付款请选择我方的" + (channel == 2 ? "支付宝" : "微信") + "账户或对私银行卡");
        }
        return channel;
    }

    /** 登记付款时显示对方的支付宝、微信收款码：收款方为供应商或货代时取供应商资料里上传的 */
    public List<PayeeQrVO> payeeQrCodes(Long payableId) {
        PayableDO p = payableId == null ? null : payableMapper.selectById(payableId);
        if (p == null || p.getDeletedAt() != null || !Objects.equals(p.getTenantId(), PiStore.tenantId())) {
            throw new BizException("应付单不存在");
        }
        if (!hasSupplierAccounts(p)) {
            return List.of();
        }
        List<PayeeQrVO> out = new ArrayList<>(2);
        for (var row : supplierAttachments.payQrRows(p.getSupplierId())) {
            PayeeQrVO vo = new PayeeQrVO();
            SupplierConstants.PAY_QR_CATEGORY.forEach((channel, category) -> {
                if (category.equals(row.getCategory())) {
                    vo.setPayChannel(channel);
                    vo.setLabel(SupplierConstants.PAY_QR_LABELS.get(channel));
                }
            });
            vo.setUrl(fileStorage.link(row.getStorage(), row.getFileKey(), row.getFileName(), false).url());
            vo.setCreateBy(row.getCreateBy());
            vo.setCreateTime(row.getCreateTime());
            out.add(vo);
        }
        return out;
    }

    /** 付款账户：公司对公选对公账户，私对私选对私账户；personal 为空时（供应商退款收款）不限类型 */
    /**
     * 我方账户（openspec fund-accounts）：公司对公须选公司账户、私对私须选个人账户，账户扣款可选任意能付款的账户（含平台）；
     * method 为空时是供应商退款收回，只要求账户启用。
     */
    private void requireAccount(Long id, Integer method) {
        if (id == null) {
            throw new BizException(method == null ? "请选择收款账户" : "请选择付款账户");
        }
        BankAccountDO b = method == null ? bankAccountService.requireEnabled(Math.toIntExact(id))
                : bankAccountService.requirePay(Math.toIntExact(id));
        if (method != null && method == FinanceConstants.METHOD_COMPANY && !Objects.equals(b.getCategory(), BankAccountService.CAT_COMPANY)) {
            throw new BizException(BankAccountService.isPlatform(b) ? "平台账户不能付供应商，请选择公司账户" : "公司对公请选择公司账户");
        }
        if (method != null && method == FinanceConstants.METHOD_PRIVATE && !BankAccountService.isPersonal(b)) {
            throw new BizException("私对私请选择个人账户");
        }
    }

    /** 付款账户的文字快照：银行 · 户名 尾号 */
    /** 登记付款可选的对方收款账户：收款方为供应商或货代时取供应商资料的收款账户，默认账户在前 */
    public List<PayeeAccountVO> payeeAccounts(Long payableId) {
        PayableDO p = payableId == null ? null : payableMapper.selectById(payableId);
        if (p == null || p.getDeletedAt() != null || !Objects.equals(p.getTenantId(), PiStore.tenantId())) {
            throw new BizException("应付单不存在");
        }
        if (!hasSupplierAccounts(p)) {
            return List.of();
        }
        return supplierAccountMapper.selectList(new LambdaQueryWrapper<SupplierBankAccountDO>()
                        .eq(SupplierBankAccountDO::getTenantId, p.getTenantId())
                        .eq(SupplierBankAccountDO::getSupplierId, p.getSupplierId())
                        .isNull(SupplierBankAccountDO::getDeletedAt)
                        .orderByDesc(SupplierBankAccountDO::getIsDefault)
                        .orderByAsc(SupplierBankAccountDO::getSortOrder)
                        .orderByAsc(SupplierBankAccountDO::getId))
                .stream().map(a -> {
                    PayeeAccountVO vo = new PayeeAccountVO();
                    vo.setId(a.getId());
                    vo.setAccountType(a.getAccountType());
                    vo.setAccountName(a.getAccountName());
                    vo.setBankName(a.getBankName());
                    vo.setAccountNo(a.getAccountNo());
                    vo.setPayeePhoneMasked(StringUtils.hasText(a.getPayeePhone()) ? SensitiveDataMasker.maskPhone(a.getPayeePhone()) : "");
                    vo.setDefaultAccount(Objects.equals(a.getIsDefault(), 1));
                    return vo;
                }).toList();
    }

    private static boolean hasSupplierAccounts(PayableDO p) {
        return p.getSupplierId() != null && (p.getPayeeType() == FinanceConstants.PAYEE_SUPPLIER
                || p.getPayeeType() == FinanceConstants.PAYEE_FORWARDER);
    }

    /** 校验对方收款账户：属于这个收款方；公司对公只能选对公、私对私只能选对私，员工垫付不限 */
    private SupplierBankAccountDO payeeAccount(PayableDO anchor, int method, Long accountId) {
        if (accountId == null) {
            return null;
        }
        SupplierBankAccountDO a = supplierAccountMapper.selectById(accountId);
        if (a == null || a.getDeletedAt() != null || !hasSupplierAccounts(anchor)
                || !Objects.equals(a.getTenantId(), anchor.getTenantId()) || !Objects.equals(a.getSupplierId(), anchor.getSupplierId())) {
            throw new BizException("对方收款账户不存在，请刷新后重试");
        }
        boolean personal = Objects.equals(a.getAccountType(), 2);
        if (method == FinanceConstants.METHOD_COMPANY && personal) {
            throw new BizException("公司对公请选择对方的对公账户");
        }
        if (method == FinanceConstants.METHOD_PRIVATE && !personal) {
            throw new BizException("私对私请选择对方的对私账户");
        }
        return a;
    }

    /** 对方账户快照：类型 · 开户行 · 户名 ****后四位 */
    static String payeeAccountLabel(SupplierBankAccountDO a) {
        if (a == null) {
            return "";
        }
        String no = a.getAccountNo() == null ? "" : a.getAccountNo().replace(" ", "");
        String tail = no.length() > 4 ? no.substring(no.length() - 4) : no;
        String s = (Objects.equals(a.getAccountType(), 2) ? "对私" : "对公") + " · " + a.getBankName() + " · " + a.getAccountName()
                + (tail.isEmpty() ? "" : " ****" + tail);
        return s.length() > 200 ? s.substring(0, 200) : s;
    }

    static String accountLabel(BankAccountDO b) {
        return BankAccountService.label(b);
    }

    private static boolean samePayee(PayableDO a, PayableDO b) {
        if (!Objects.equals(a.getPayeeType(), b.getPayeeType()) || !Objects.equals(a.getCurrencyCode(), b.getCurrencyCode())) {
            return false;
        }
        if (a.getPayeeType() == FinanceConstants.PAYEE_SHOP) {
            return Objects.equals(a.getShopPlatform(), b.getShopPlatform()) && Objects.equals(a.getShopName(), b.getShopName());
        }
        return a.getPayeeType() == FinanceConstants.PAYEE_OTHER ? Objects.equals(a.getPayeeName(), b.getPayeeName())
                : Objects.equals(a.getSupplierId(), b.getSupplierId());
    }

    private static void copyPayee(PayableDO from, PaymentDO to) {
        to.setPayeeType(from.getPayeeType());
        to.setSupplierId(from.getSupplierId());
        to.setShopPlatform(from.getShopPlatform());
        to.setShopName(from.getShopName());
        to.setPayeeName(from.getPayeeName());
    }

    /** 同一张应付单的多行合并 */
    private static List<RegisterPaymentRequest.Line> merge(List<RegisterPaymentRequest.Line> lines) {
        Map<Long, BigDecimal> m = new LinkedHashMap<>();
        if (lines != null) {
            lines.forEach(l -> m.merge(l.getPayableId(), scale(l.getAmount()), BigDecimal::add));
        }
        return m.entrySet().stream().map(e -> {
            RegisterPaymentRequest.Line l = new RegisterPaymentRequest.Line();
            l.setPayableId(e.getKey());
            l.setAmount(e.getValue());
            return l;
        }).toList();
    }

    /** 人民币付款的实付人民币等于付款金额；外币必须填写 */
    private static BigDecimal cnyOf(String currency, BigDecimal amount, BigDecimal input) {
        if ("CNY".equals(currency)) {
            return amount;
        }
        if (amount.signum() == 0) {
            return BigDecimal.ZERO;
        }
        if (input == null || input.signum() <= 0) {
            throw new BizException("外币付款请填写实付人民币");
        }
        return scale(input);
    }

    private static BigDecimal rateOf(BigDecimal amount, BigDecimal cny) {
        return amount.signum() == 0 ? BigDecimal.ONE : cny.divide(amount, 6, RoundingMode.HALF_UP);
    }

    private static BigDecimal scale(BigDecimal v) {
        return v == null ? BigDecimal.ZERO : v.setScale(2, RoundingMode.HALF_UP);
    }

    private Map<Long, List<PaymentAllocationDO>> allocationsOf(List<Long> paymentIds) {
        if (paymentIds.isEmpty()) {
            return Map.of();
        }
        return allocationMapper.selectList(new LambdaQueryWrapper<PaymentAllocationDO>()
                        .in(PaymentAllocationDO::getPaymentId, paymentIds)
                        .orderByAsc(PaymentAllocationDO::getId))
                .stream().collect(Collectors.groupingBy(PaymentAllocationDO::getPaymentId));
    }

    private PaymentVO toVo(PaymentDO p) {
        return toVos(List.of(p)).get(0);
    }

    private List<PaymentVO> toVos(List<PaymentDO> rows) {
        if (rows.isEmpty()) {
            return List.of();
        }
        List<Long> ids = rows.stream().map(PaymentDO::getId).toList();
        Map<Long, List<PaymentAllocationDO>> allocs = allocationsOf(ids);
        List<Long> payableIds = new ArrayList<>();
        allocs.values().forEach(l -> l.forEach(a -> {
            payableIds.add(a.getPayableId());
            if (a.getCreditPayableId() != null) {
                payableIds.add(a.getCreditPayableId());
            }
        }));
        Map<Long, PayableDO> payables = payableIds.isEmpty() ? Map.of()
                : payableMapper.selectBatchIds(payableIds.stream().distinct().toList()).stream()
                .collect(Collectors.toMap(PayableDO::getId, Function.identity()));
        Map<Long, String> accounts = query.accountNames(rows.stream().map(PaymentDO::getBankAccountId).toList());
        Map<Long, List<AttachmentVO>> files = attachments.list(OWNER_TYPE, ids);
        List<PaymentVO> out = new ArrayList<>(rows.size());
        for (PaymentDO p : rows) {
            PaymentVO vo = new PaymentVO();
            vo.setId(p.getId());
            vo.setPaymentNo(p.getPaymentNo());
            vo.setKind(p.getKind());
            vo.setPayeeType(p.getPayeeType());
            vo.setPayeeName(p.getPayeeName());
            vo.setMethod(p.getMethod());
            vo.setPayChannel(p.getPayChannel() == null ? CHANNEL_BANK : p.getPayChannel());
            vo.setBankAccountId(p.getBankAccountId());
            vo.setAccountName(accounts.get(p.getBankAccountId()));
            vo.setPayerAccount(p.getPayerAccount());
            vo.setPayeeAccount(p.getPayeeAccount());
            vo.setAdvanceUser(p.getAdvanceUser());
            vo.setReimburseStatus(p.getReimburseStatus());
            vo.setPayDate(p.getPayDate());
            vo.setCurrencyCode(p.getCurrencyCode());
            vo.setAmount(p.getAmount());
            vo.setAmountCny(p.getAmountCny());
            vo.setActualRate(p.getActualRate());
            vo.setCreditUsed(p.getCreditUsed());
            vo.setRemark(p.getRemark());
            vo.setVoided(p.getVoidAt() != null);
            vo.setVoidAt(p.getVoidAt());
            vo.setVoidBy(p.getVoidBy());
            vo.setVoidReason(p.getVoidReason());
            vo.setCanVoid(canVoid(p));
            vo.setCreateTime(p.getCreateTime());
            vo.setCreateBy(p.getCreateBy());
            vo.setUpdateTime(p.getUpdateTime());
            vo.setUpdateBy(p.getUpdateBy());
            Map<String, PaymentVO.Allocation> merged = new LinkedHashMap<>();
            for (PaymentAllocationDO a : allocs.getOrDefault(p.getId(), List.of())) {
                PayableDO target = payables.get(a.getPayableId());
                PayableDO src = a.getCreditPayableId() == null ? null : payables.get(a.getCreditPayableId());
                String key = a.getPayableId() + ":" + a.getFromCredit() + ":" + a.getCreditPayableId();
                PaymentVO.Allocation v = merged.computeIfAbsent(key, k -> {
                    PaymentVO.Allocation n = new PaymentVO.Allocation();
                    n.setPayableId(a.getPayableId());
                    n.setPayableNo(target == null ? "" : target.getPayableNo());
                    n.setSourceNo(target == null ? "" : target.getSourceNo());
                    n.setFromCredit(a.getFromCredit());
                    n.setCreditPayableNo(src == null ? null : src.getPayableNo());
                    n.setAmount(BigDecimal.ZERO);
                    n.setAmountCny(BigDecimal.ZERO);
                    return n;
                });
                v.setAmount(v.getAmount().add(a.getAmount()));
                v.setAmountCny(v.getAmountCny().add(a.getAmountCny() == null ? BigDecimal.ZERO : a.getAmountCny()));
            }
            vo.setAllocations(new ArrayList<>(merged.values()));
            vo.setAttachments(PayableQueryService.refs(files.getOrDefault(p.getId(), List.of())));
            vo.setProofMissing(p.getVoidAt() == null && vo.getAttachments().isEmpty()
                    && p.getIdempotencyKey() != null && p.getIdempotencyKey().startsWith(MONTHLY_KEY));
            out.add(vo);
        }
        return out;
    }
}
