package com.zhul.erp.modules.finance.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.zhul.erp.common.utils.MoneyText;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.utils.MigratedGuard;
import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.modules.attachment.dto.AttachmentVO;
import com.zhul.erp.modules.attachment.service.AttachmentService;
import com.zhul.erp.modules.finance.constants.FinanceConstants;
import com.zhul.erp.modules.finance.dto.ExpenseQuery;
import com.zhul.erp.modules.finance.dto.ExpenseVO;
import com.zhul.erp.modules.finance.dto.PayableVO;
import com.zhul.erp.modules.finance.dto.RegisterPaymentRequest;
import com.zhul.erp.modules.finance.dto.SaveExpenseRequest;
import com.zhul.erp.modules.finance.dto.SoItemOptionVO;
import com.zhul.erp.modules.finance.entity.ExpenseAllocationDO;
import com.zhul.erp.modules.finance.entity.ExpenseDO;
import com.zhul.erp.modules.finance.entity.ReimbursementDO;
import com.zhul.erp.modules.finance.entity.ReimbursementLineDO;
import com.zhul.erp.modules.finance.repository.ExpenseAllocationMapper;
import com.zhul.erp.modules.finance.repository.ExpenseMapper;
import com.zhul.erp.modules.finance.repository.ReimbursementLineMapper;
import com.zhul.erp.modules.finance.repository.ReimbursementMapper;
import com.zhul.erp.modules.inquiry.support.CurrentUserResolver;
import com.zhul.erp.modules.inquiry.support.InquiryLookups;
import com.zhul.erp.modules.masterdata.entity.SupplierDO;
import com.zhul.erp.modules.masterdata.repository.SupplierMapper;
import com.zhul.erp.modules.purchase.constants.PurchaseConstants;
import com.zhul.erp.modules.sales.entity.SalesOrderDO;
import com.zhul.erp.modules.sales.entity.SalesOrderItemDO;
import com.zhul.erp.modules.sales.repository.SalesOrderItemMapper;
import com.zhul.erp.modules.sales.repository.SalesOrderMapper;
import com.zhul.erp.modules.sales.support.PiStore;
import com.zhul.erp.modules.system.constants.DocumentType;
import com.zhul.erp.modules.system.entity.BankAccountDO;
import com.zhul.erp.modules.system.service.DocumentNumberService;
import com.zhul.erp.modules.system.service.ExchangeRateService;
import com.zhul.erp.modules.system.service.LogService;
import com.zhul.erp.modules.system.service.BusinessUnitService;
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
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * 费用单（spec finance/expense）：偶发成本，分摊到订单型号；公司对公生成应付，员工垫付进入垫付人的待报销，
 * 私对私生成应付并在同一事务登记私对私付款（视为已付）。已付款或已进报销单后只能改名称、说明与分摊。
 */
@Service
@RequiredArgsConstructor
public class ExpenseService {

    private static final String MENU = "费用单";
    private static final String CNY = "CNY";
    private static final int MAX_PAGE_SIZE = 100;

    private final com.zhul.erp.modules.system.service.BankAccountService bankAccountService;
    private final BusinessUnitService businessUnitService;
    private final ExpenseMapper expenseMapper;
    private final ExpenseAllocationMapper allocationMapper;
    private final ReimbursementLineMapper lineMapper;
    private final ReimbursementMapper reimbursementMapper;
    private final PayableSyncService sync;
    private final PayableQueryService payableQuery;
    private final SalesOrderMapper soMapper;
    private final SalesOrderItemMapper soItemMapper;
    private final SupplierMapper supplierMapper;
    private final ExchangeRateService exchangeRateService;
    private final DocumentNumberService documentNumberService;
    private final AttachmentService attachments;
    private final CurrentUserResolver currentUser;
    private final InquiryLookups lookups;
    private final LogService logService;
    private final com.zhul.erp.modules.system.service.DictItemService dictItemService;
    private final com.zhul.erp.modules.aftersales.repository.AfterSalesMapper afterSalesMapper;
    private final com.zhul.erp.modules.aftersales.support.AfterSalesLogs afterSalesLogs;
    private final com.zhul.erp.modules.system.doclog.DocLogs docLogs;
    private final com.zhul.erp.framework.security.PermissionChecker perm;
    private final PaymentService paymentService;
    private final com.zhul.erp.modules.system.repository.BankAccountMapper bankAccountMapper;
    private final com.zhul.erp.modules.finance.repository.PartTimeSettlementMapper partTimeSettlementMapper;
    private final PayrollLinks payrollLinks;

    /** 私对私对方收款方式：1-支付宝、2-微信、3-银行卡 */
    static final Map<Integer, String> PAYEE_CHANNELS = Map.of(1, "支付宝", 2, "微信", 3, "银行卡");
    /** 对方收款方式 → 付款渠道（1-银行卡、2-支付宝、3-微信，同收款账户的 pay_channel） */
    private static final Map<Integer, Integer> PAY_CHANNEL_OF_PAYEE = Map.of(1, 2, 2, 3, 3, 1);

    public static final String DICT_CATEGORY = "expense_category";
    public static final String CATEGORY_ORDER = "ORDER";
    public static final String CATEGORY_OTHER = "OTHER";

    /** 费用类别：编码 → 名称（启用的） */
    public Map<String, String> categoryNames() {
        Map<String, String> m = new java.util.LinkedHashMap<>();
        dictItemService.listByDictType(DICT_CATEGORY).stream().filter(d -> Objects.equals(d.getStatus(), 1))
                .forEach(d -> m.put(d.getItemCode(), d.getItemName()));
        return m;
    }

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public ExpenseVO create(SaveExpenseRequest req) {
        return doCreate(req, null, null, "");
    }

    /**
     * 月度费用里的一张（openspec monthly-expense）：只生成费用单与应付单；付款由调用方在同一事务里按收款方合并登记，
     * 所以账户扣款不在这里付款，也不要求扣费截图。label 写进单据日志，如「2026-12 月度费用」。
     */
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public ExpenseVO createForMonthly(SaveExpenseRequest req, String label) {
        return doCreate(req, null, null, label);
    }

    /**
     * 兼职结算生成的私对私费用单（openspec part-time-sourcing-settlement）：凭证从结算单的附件复制过来，
     * 不另上传；与结算单在同一事务。
     */
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public ExpenseVO createForPartTime(SaveExpenseRequest req, Long settlementId) {
        return doCreate(req, AttachmentService.PART_TIME_SETTLEMENT, settlementId, "");
    }

    private ExpenseVO doCreate(SaveExpenseRequest req, String proofType, Long proofOwnerId, String monthlyLabel) {
        boolean monthly = !monthlyLabel.isEmpty();
        // 先校验再取编号，校验不过不占用流水号
        if (req.getAllocations() != null && !req.getAllocations().isEmpty()) {
            BigDecimal sum = req.getAllocations().stream().map(x -> x.getAmount().setScale(2, RoundingMode.HALF_UP))
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            if (sum.compareTo(req.getAmount().setScale(2, RoundingMode.HALF_UP)) != 0) {
                throw new BizException("分摊合计须等于费用金额");
            }
        }
        if (req.getMethod() != null && req.getMethod() == FinanceConstants.METHOD_ADVANCE
                && (req.getAttachmentIds() == null || req.getAttachmentIds().isEmpty())) {
            throw new BizException("员工垫付的费用请上传凭证");
        }
        // 月度费用的私对私：付款由月度费用按收款方合并登记，不要求对方账户，凭证可以后补
        String payeeAccount = !monthly && req.getMethod() != null && req.getMethod() == FinanceConstants.METHOD_PRIVATE
                ? requirePrivate(req, proofType != null) : null;
        boolean deduct = req.getMethod() != null && req.getMethod() == FinanceConstants.METHOD_DEDUCT;
        if (deduct) {
            if (!perm.has("finance:payment:register")) {
                throw new BizException("账户扣款会同时登记付款，需要「付款登记」权限");
            }
            if (req.getBankAccountId() == null) {
                throw new BizException("请选择扣款账户");
            }
            bankAccountService.requirePay(Math.toIntExact(req.getBankAccountId()));
            if (!monthly && proofType == null && (req.getAttachmentIds() == null || req.getAttachmentIds().isEmpty())) {
                throw new BizException("账户扣款请上传扣费截图");
            }
        }
        ExpenseDO e = new ExpenseDO();
        e.setTenantId(PiStore.tenantId());
        e.setExpenseNo(documentNumberService.next(DocumentType.FE));
        e.setStatus(FinanceConstants.FE_VALID);
        e.setVoidReason("");
        fill(e, req, false, false);
        e.setBusinessUnitId(unitOf(req));
        expenseMapper.insert(e);
        saveAllocations(e, req.getAllocations());
        linkAfterSales(e, req.getAfterSalesId());
        if (proofType != null) {
            attachments.copyAll(proofType, proofOwnerId, AttachmentService.EXPENSE, e.getId());
        } else {
            attachments.sync(AttachmentService.EXPENSE, e.getId(), req.getAttachmentIds());
        }
        if (!monthly) {
            requireProof(e);
        }
        sync.syncExpense(e.getId());
        String paidBy = payeeAccount != null ? "（付款单 " + payPrivately(e, req.getBankAccountId(), req.getPayeeChannel(), payeeAccount) + "）"
                : deduct && !monthly ? "（付款单 " + payDeduct(e, req.getBankAccountId()) + "）" : "";
        docLogs.add(DocumentType.FE, e.getId(), "登记", MoneyText.of(e.getCurrencyCode(), e.getAmount()) + "，"
                + FinanceConstants.METHOD_NAMES.get(e.getMethod()) + paidBy + "，收款方 " + e.getPayeeName()
                + (req.getAllocations() == null || req.getAllocations().isEmpty() ? ""
                : "，分摊到 " + req.getAllocations().size() + " 个订单型号")
                + (monthly ? "（" + monthlyLabel + "）" : ""));
        logService.recordOperateLog(MENU, "新建费用单", null, Map.of("expenseNo", e.getExpenseNo(), "name", e.getName(),
                "amount", e.getCurrencyCode() + " " + e.getAmount()));
        return detail(e.getId());
    }

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public ExpenseVO update(Long id, SaveExpenseRequest req) {
        ExpenseDO e = lock(id);
        payrollLinks.requireNotPayrollExpense(id);
        MigratedGuard.requireEditable(e.getMigrated());
        if (e.getStatus() == FinanceConstants.FE_VOID) {
            throw new BizException("费用单已作废");
        }
        String before = e.getCurrencyCode() + " " + e.getAmount();
        java.util.List<String> changes = changes(e, req);
        // 生效后金额类字段不能改，录错作废重开（change finance-expense-docs）
        fill(e, req, true, locked(e));
        expenseMapper.updateById(e);
        // 事业部可在「公共」与某事业部之间改，为空也要写回
        expenseMapper.update(null, new LambdaUpdateWrapper<ExpenseDO>()
                .set(ExpenseDO::getBusinessUnitId, unitOf(req)).eq(ExpenseDO::getId, e.getId()));
        saveAllocations(e, req.getAllocations());
        linkAfterSales(e, req.getAfterSalesId());
        // 月度费用生成的私对私本来就没有凭证，改名称、备注时不要求补
        boolean hadProof = !attachments.listOf(AttachmentService.EXPENSE, id).isEmpty();
        attachments.sync(AttachmentService.EXPENSE, e.getId(), req.getAttachmentIds());
        if (hadProof || !Objects.equals(e.getMethod(), FinanceConstants.METHOD_PRIVATE)) {
            requireProof(e);
        }
        sync.syncExpense(e.getId());
        if (!changes.isEmpty()) {
            docLogs.add(DocumentType.FE, id, "修改", String.join("；", changes));
        }
        logService.recordOperateLog(MENU, "修改费用单", Map.of("expenseNo", e.getExpenseNo(), "amount", before),
                Map.of("expenseNo", e.getExpenseNo(), "amount", e.getCurrencyCode() + " " + e.getAmount()));
        return detail(id);
    }

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public ExpenseVO voidExpense(Long id, String reason) {
        // 兼职结算生成的费用单随结算单作废，不在这里单独作废
        com.zhul.erp.modules.finance.entity.PartTimeSettlementDO jz = partTimeSettlement(id);
        if (jz != null) {
            throw new BizException("这张费用单由兼职结算单 " + jz.getSettleNo() + " 生成，请到兼职结算单作废");
        }
        payrollLinks.requireNotPayrollExpense(id);
        return doVoid(id, reason);
    }

    /** 工资表撤销确认时作废它生成的费用单（spec finance/payroll），与工资表同一事务 */
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public ExpenseVO voidForPayroll(Long id, String reason) {
        return doVoid(id, reason);
    }

    /** 作废兼职结算单时连带作废它生成的费用单（私对私付款须已作废） */
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public ExpenseVO voidForPartTime(Long id, String reason) {
        return doVoid(id, reason);
    }

    /** 生成这张费用单的有效兼职结算单；没有时为空 */
    private com.zhul.erp.modules.finance.entity.PartTimeSettlementDO partTimeSettlement(Long expenseId) {
        return partTimeSettlementMapper.selectOne(new LambdaQueryWrapper<com.zhul.erp.modules.finance.entity.PartTimeSettlementDO>()
                .eq(com.zhul.erp.modules.finance.entity.PartTimeSettlementDO::getExpenseId, expenseId)
                .eq(com.zhul.erp.modules.finance.entity.PartTimeSettlementDO::getStatus, FinanceConstants.FE_VALID)
                .isNull(com.zhul.erp.modules.finance.entity.PartTimeSettlementDO::getDeletedAt)
                .last("LIMIT 1"));
    }

    private ExpenseVO doVoid(Long id, String reason) {
        ExpenseDO e = lock(id);
        MigratedGuard.requireEditable(e.getMigrated());
        if (e.getStatus() == FinanceConstants.FE_VOID) {
            throw new BizException("费用单已作废");
        }
        if (locked(e)) {
            throw new BizException(Objects.equals(e.getMethod(), FinanceConstants.METHOD_PRIVATE)
                    ? "私对私已经付款，请先在付款单里作废这笔付款"
                    : Objects.equals(e.getMethod(), FinanceConstants.METHOD_DEDUCT) ? "账户扣款已生成付款单，请先在付款单里作废这笔付款"
                    : viaPayable(e.getMethod())
                    ? "已经付款，不能作废" : "已在报销单里，不能作废");
        }
        e.setStatus(FinanceConstants.FE_VOID);
        e.setVoidReason(reason.trim());
        expenseMapper.updateById(e);
        sync.syncExpense(id);
        docLogs.add(DocumentType.FE, id, "作废", reason.trim());
        logService.recordOperateLog(MENU, "作废费用单", Map.of("expenseNo", e.getExpenseNo(), "status", "有效"),
                Map.of("expenseNo", e.getExpenseNo(), "status", "已作废", "reason", reason.trim()));
        return detail(id);
    }

    public PageResult<ExpenseVO> page(ExpenseQuery q) {
        int size = q.getPageSize() == null ? 20 : Math.min(Math.max(q.getPageSize(), 1), MAX_PAGE_SIZE);
        int page = q.getPage() == null ? 1 : Math.max(q.getPage(), 1);
        LambdaQueryWrapper<ExpenseDO> w = filter(q);
        w.orderByDesc(ExpenseDO::getUpdateTime).orderByDesc(ExpenseDO::getId);
        Page<ExpenseDO> p = expenseMapper.selectPage(new Page<>(page, size), w);
        return PageResult.of(p.getTotal(), toVos(p.getRecords()));
    }

    /** 筛选范围内（默认本月）有效费用的人民币合计 */
    public BigDecimal monthTotal(ExpenseQuery q) {
        ExpenseQuery scope = q == null ? new ExpenseQuery() : q;
        if (scope.getDateFrom() == null && scope.getDateTo() == null) {
            LocalDate today = LocalDate.now();
            scope.setDateFrom(today.withDayOfMonth(1));
            scope.setDateTo(today.withDayOfMonth(today.lengthOfMonth()));
        }
        scope.setShowVoid(false);
        return expenseMapper.selectList(filter(scope).select(ExpenseDO::getAmountCny)).stream()
                .map(ExpenseDO::getAmountCny).reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    public ExpenseVO detail(Long id) {
        ExpenseDO e = expenseMapper.selectOne(new LambdaQueryWrapper<ExpenseDO>()
                .eq(ExpenseDO::getId, id)
                .eq(ExpenseDO::getTenantId, PiStore.tenantId())
                .isNull(ExpenseDO::getDeletedAt));
        if (e == null) {
            throw new BizException("费用单不存在");
        }
        return doc(toVos(List.of(e)).get(0));
    }

    /** 修改费用单时变化的非金额字段（单据日志用；说明与凭证另记） */
    private static int channelOf(SaveExpenseRequest req) {
        return req.getSourceChannel() == null || req.getSourceChannel() < 0 ? 0 : req.getSourceChannel();
    }

    private java.util.List<String> changes(ExpenseDO e, SaveExpenseRequest req) {
        java.util.List<String> out = new ArrayList<>();
        String name = req.getName() == null ? "" : req.getName().trim();
        if (!name.equals(e.getName())) {
            out.add("名称 " + e.getName() + " → " + name);
        }
        if (StringUtils.hasText(req.getCategory()) && !req.getCategory().trim().equals(e.getCategory())) {
            Map<String, String> names = categoryNames();
            out.add("类别 " + names.getOrDefault(e.getCategory(), e.getCategory()) + " → "
                    + names.getOrDefault(req.getCategory().trim(), req.getCategory().trim()));
        }
        int months = req.getAmortizeMonths() == null ? 1 : req.getAmortizeMonths();
        if (!Objects.equals(months, e.getAmortizeMonths())) {
            out.add("分摊月数 " + e.getAmortizeMonths() + " → " + months);
        }
        if (!Objects.equals(channelOf(req), e.getSourceChannel() == null ? 0 : e.getSourceChannel())) {
            Map<Integer, String> channels = dictItemService.intLabels(com.zhul.erp.common.constants.DictTypes.SOURCE_CHANNEL);
            out.add("获客渠道 " + channels.getOrDefault(e.getSourceChannel(), "无") + " → "
                    + channels.getOrDefault(channelOf(req), "无"));
        }
        if (!Objects.equals(unitOf(req), e.getBusinessUnitId())) {
            out.add("所属事业部");
        }
        if (!Objects.equals(req.getAfterSalesId(), e.getAfterSalesId())) {
            out.add("关联售后单");
        }
        String before = allocationMapper.selectList(new LambdaQueryWrapper<ExpenseAllocationDO>()
                        .eq(ExpenseAllocationDO::getExpenseId, e.getId()).isNull(ExpenseAllocationDO::getDeletedAt))
                .stream().map(a -> a.getSoItemId() + ":" + a.getAmount().setScale(2, RoundingMode.HALF_UP).toPlainString())
                .sorted().collect(Collectors.joining(","));
        String after = req.getAllocations() == null ? "" : req.getAllocations().stream()
                .map(a -> a.getSoItemId() + ":" + a.getAmount().setScale(2, RoundingMode.HALF_UP).toPlainString())
                .sorted().collect(Collectors.joining(","));
        if (!before.equals(after)) {
            out.add("分摊");
        }
        String remark = req.getRemark() == null ? "" : req.getRemark().trim();
        if (!remark.equals(e.getRemark())) {
            out.add("说明");
        }
        return out;
    }

    // ---------------------------------------------------------------- 详情、说明与凭证（change finance-expense-docs）

    private ExpenseVO doc(ExpenseVO vo) {
        java.util.List<com.zhul.erp.modules.system.doclog.DocRefVO> related = new ArrayList<>();
        // 兼职结算生成的：来源单号为结算单（openspec part-time-sourcing-settlement）
        com.zhul.erp.modules.finance.entity.PartTimeSettlementDO jz = partTimeSettlement(vo.getId());
        if (jz != null) {
            vo.setPartTimeSettlementId(jz.getId());
            vo.setPartTimeSettlementNo(jz.getSettleNo());
            related.add(new com.zhul.erp.modules.system.doclog.DocRefVO(DocumentType.JZ.name(), jz.getId(), jz.getSettleNo(),
                    null, null));
        }
        com.zhul.erp.modules.finance.entity.PaySheetDO gz = payrollLinks.sheetOfExpense(vo.getId());
        if (gz != null) {
            vo.setPaySheetId(gz.getId());
            vo.setPaySheetNo(gz.getSheetNo());
            related.add(new com.zhul.erp.modules.system.doclog.DocRefVO(DocumentType.GZ.name(), gz.getId(), gz.getSheetNo(), null, null));
        }
        if (vo.getPayableId() != null) {
            related.add(new com.zhul.erp.modules.system.doclog.DocRefVO(DocumentType.AP.name(), vo.getPayableId(), null,
                    vo.getPayStatus(), null));
        }
        // 私对私、账户扣款：保存时登记的那笔付款（作废后不再显示）
        if ((Objects.equals(vo.getMethod(), FinanceConstants.METHOD_PRIVATE) || Objects.equals(vo.getMethod(), FinanceConstants.METHOD_DEDUCT))
                && vo.getPayableId() != null) {
            payableQuery.detail(vo.getPayableId()).getPayments().stream()
                    .filter(l -> !l.isVoided() && Objects.equals(l.getRelation(), 0)
                            && Objects.equals(l.getMethod(), vo.getMethod()))
                    .findFirst().ifPresent(l -> {
                        vo.setPaymentId(l.getPaymentId());
                        vo.setPaymentNo(l.getPaymentNo());
                        vo.setPayDate(l.getPayDate());
                        vo.setPayerAccount(l.getPayerAccount());
                        vo.setPayeeAccount(l.getPayeeAccount());
                        related.add(new com.zhul.erp.modules.system.doclog.DocRefVO(DocumentType.PY.name(), l.getPaymentId(),
                                l.getPaymentNo(), null, null));
                    });
        }
        if (vo.getReimbursementId() != null) {
            related.add(new com.zhul.erp.modules.system.doclog.DocRefVO(DocumentType.BX.name(), vo.getReimbursementId(),
                    vo.getReimburseNo(), vo.getReimburseStatus(), null));
        }
        if (vo.getAfterSalesId() != null) {
            related.add(new com.zhul.erp.modules.system.doclog.DocRefVO(DocumentType.AS.name(), vo.getAfterSalesId(),
                    vo.getAsNo(), null, null));
        }
        java.util.Set<Long> seen = new HashSet<>();
        vo.getAllocations().stream().filter(a -> seen.add(a.getSoId())).forEach(a -> related.add(
                new com.zhul.erp.modules.system.doclog.DocRefVO(DocumentType.SO.name(), a.getSoId(), a.getSoNo(), null, null)));
        vo.setRelated(related);
        vo.setFiles(attachments.listOf(AttachmentService.EXPENSE, vo.getId()));
        vo.setLogs(docLogs.list(DocumentType.FE, vo.getId()));
        vo.setEditable(Objects.equals(vo.getStatus(), FinanceConstants.FE_VALID) && !Boolean.TRUE.equals(vo.getMigrated())
                && gz == null && perm.has("finance:expense:edit"));
        return vo;
    }

    @Transactional(rollbackFor = Exception.class)
    public ExpenseVO remark(Long id, String remark) {
        ExpenseDO e = editable(id);
        String text = remark == null ? "" : remark.trim();
        if (text.length() > 500) {
            throw new BizException("说明最多 500 字");
        }
        e.setRemark(text);
        expenseMapper.updateById(e);
        docLogs.add(DocumentType.FE, id, "修改说明", text.isEmpty() ? "清空说明" : text);
        return detail(id);
    }

    @Transactional(rollbackFor = Exception.class)
    public ExpenseVO attach(Long id, List<Long> ids) {
        editable(id);
        attachments.attach(AttachmentService.EXPENSE, id, ids);
        docLogs.add(DocumentType.FE, id, "上传附件", ids.size() + " 个");
        return detail(id);
    }

    @Transactional(rollbackFor = Exception.class)
    public ExpenseVO removeAttachment(Long id, Long attachmentId) {
        ExpenseDO e = editable(id);
        attachments.remove(AttachmentService.EXPENSE, id, attachmentId);
        requireProof(e);
        docLogs.add(DocumentType.FE, id, "删除附件", "");
        return detail(id);
    }

    private ExpenseDO editable(Long id) {
        ExpenseDO e = lock(id);
        MigratedGuard.requireEditable(e.getMigrated());
        if (e.getStatus() == FinanceConstants.FE_VOID) {
            throw new BizException("费用单已作废");
        }
        return e;
    }

    /** 分摊时选订单型号：按订单号或型号搜索最近的订单 */
    public List<SoItemOptionVO> soItems(String keyword) {
        LambdaQueryWrapper<SalesOrderDO> w = new LambdaQueryWrapper<SalesOrderDO>()
                .eq(SalesOrderDO::getTenantId, PiStore.tenantId())
                .isNull(SalesOrderDO::getDeletedAt)
                .orderByDesc(SalesOrderDO::getId)
                .last("LIMIT 20");
        if (StringUtils.hasText(keyword)) {
            w.like(SalesOrderDO::getSoNo, keyword.trim());
        }
        Map<Long, SalesOrderDO> orders = soMapper.selectList(w).stream()
                .collect(Collectors.toMap(SalesOrderDO::getId, Function.identity(), (a, b) -> a, LinkedHashMap::new));
        if (orders.isEmpty()) {
            return List.of();
        }
        List<SoItemOptionVO> out = new ArrayList<>();
        for (SalesOrderItemDO i : soItemMapper.selectList(new LambdaQueryWrapper<SalesOrderItemDO>()
                .in(SalesOrderItemDO::getSoId, orders.keySet())
                .isNull(SalesOrderItemDO::getDeletedAt)
                .orderByDesc(SalesOrderItemDO::getSoId)
                .orderByAsc(SalesOrderItemDO::getLineNo))) {
            SoItemOptionVO o = new SoItemOptionVO();
            o.setSoId(i.getSoId());
            o.setSoNo(orders.get(i.getSoId()).getSoNo());
            o.setSoItemId(i.getId());
            o.setLineNo(i.getLineNo());
            o.setModel(i.getModel());
            o.setBrand(i.getBrand());
            o.setQuantity(i.getQuantity());
            out.add(o);
        }
        return out;
    }

    /** 已付款（公司对公、私对私）或已进有效报销单（员工垫付） */
    boolean locked(ExpenseDO e) {
        if (viaPayable(e.getMethod())) {
            PayableVO p = payableQuery.bySource(FinanceConstants.SOURCE_EXPENSE, e.getId());
            return p != null && (p.getPaidAmount().signum() != 0 || p.getCreditAmount().signum() > 0);
        }
        return activeLine(e.getId()) != null;
    }

    private ReimbursementLineDO activeLine(Long expenseId) {
        return lineMapper.selectOne(new LambdaQueryWrapper<ReimbursementLineDO>()
                .eq(ReimbursementLineDO::getTenantId, PiStore.tenantId())
                .eq(ReimbursementLineDO::getSourceType, FinanceConstants.ITEM_EXPENSE)
                .eq(ReimbursementLineDO::getSourceId, expenseId)
                .eq(ReimbursementLineDO::getReleaseSeq, 0L)
                .isNull(ReimbursementLineDO::getDeletedAt)
                .last("LIMIT 1"));
    }

    /** locked 时只改名称、说明（分摊另行保存），金额、收款方、付款方式保持 */
    /**
     * 关联售后单（spec finance/expense「费用单关联售后单」）：只能选分摊订单的、没撤销的售后单；为空时取消关联。
     * 新关联时在售后单时间线记一条。
     */
    private void linkAfterSales(ExpenseDO e, Long afterSalesId) {
        Long before = e.getAfterSalesId();
        if (afterSalesId != null) {
            java.util.Set<Long> soIds = allocationMapper.selectList(new LambdaQueryWrapper<ExpenseAllocationDO>()
                            .eq(ExpenseAllocationDO::getExpenseId, e.getId())
                            .isNull(ExpenseAllocationDO::getDeletedAt))
                    .stream().map(ExpenseAllocationDO::getSoId).collect(java.util.stream.Collectors.toSet());
            com.zhul.erp.modules.aftersales.entity.AfterSalesDO a = afterSalesMapper.selectById(afterSalesId);
            if (a == null || a.getDeletedAt() != null || !java.util.Objects.equals(a.getTenantId(), PiStore.tenantId())
                    || !soIds.contains(a.getSoId())) {
                throw new BizException("售后单不属于分摊的订单");
            }
            if (a.getStatus() == com.zhul.erp.modules.aftersales.constants.AfterSalesConstants.AS_CANCELLED) {
                throw new BizException("售后单已撤销");
            }
        }
        e.setAfterSalesId(afterSalesId);
        expenseMapper.updateById(e);
        if (afterSalesId != null && !afterSalesId.equals(before)) {
            afterSalesLogs.add(afterSalesId, com.zhul.erp.modules.aftersales.constants.AfterSalesConstants.LOG_EXPENSE,
                    "费用单 " + e.getExpenseNo() + "：" + e.getName() + " " + MoneyText.of(e.getCurrencyCode(), e.getAmount()), null);
        }
    }

    private void fill(ExpenseDO e, SaveExpenseRequest req, boolean locked, boolean paid) {
        if (req.getOccurDate().isAfter(LocalDate.now())) {
            throw new BizException("发生日期不能晚于今天");
        }
        e.setName(req.getName().trim());
        e.setRemark(req.getRemark() == null ? "" : req.getRemark().trim());
        boolean linked = req.getAllocations() != null && !req.getAllocations().isEmpty();
        String category = StringUtils.hasText(req.getCategory()) ? req.getCategory().trim() : linked ? CATEGORY_ORDER : CATEGORY_OTHER;
        if (categoryNames().get(category) == null) {
            throw new BizException("费用类别不存在");
        }
        e.setCategory(category);
        e.setAmortizeMonths(req.getAmortizeMonths() == null ? 1 : req.getAmortizeMonths());
        int channel = channelOf(req);
        if (channel > 0 && !dictItemService.intLabels(com.zhul.erp.common.constants.DictTypes.SOURCE_CHANNEL)
                .containsKey(channel)) {
            throw new BizException("获客渠道不存在");
        }
        if (channel > 0 && linked) {
            throw new BizException("获客投入不关联订单，请去掉关联订单或不选获客渠道");
        }
        if (linked && Objects.equals(req.getMethod(), FinanceConstants.METHOD_PREPAID)) {
            throw new BizException("「之前已付」的费用不能关联订单型号");
        }
        e.setSourceChannel(channel);
        if (locked) {
            BigDecimal amount = req.getAmount().setScale(2, RoundingMode.HALF_UP);
            boolean changed = amount.compareTo(e.getAmount()) != 0 || !Objects.equals(req.getMethod(), e.getMethod())
                    || !Objects.equals(req.getCurrencyCode(), e.getCurrencyCode()) || !samePayee(e, req)
                    || !Objects.equals(req.getOccurDate(), e.getOccurDate())
                    || Objects.equals(e.getMethod(), FinanceConstants.METHOD_ADVANCE) && req.getAdvanceUserId() != null
                    && !Objects.equals(req.getAdvanceUserId(), e.getAdvanceUserId());
            if (changed) {
                throw new BizException(!paid ? "金额、币种、收款方、付款方式与发生日期不能修改，录错请作废后重新登记"
                        : viaPayable(e.getMethod())
                        ? "已经付款，不能修改金额与收款方" : "已在报销单里，不能修改金额与收款方");
            }
            return;
        }
        e.setOccurDate(req.getOccurDate());
        fillPayee(e, req);
        e.setCurrencyCode(req.getCurrencyCode());
        BigDecimal rate = CNY.equals(req.getCurrencyCode()) ? BigDecimal.ONE : exchangeRateService.require(req.getCurrencyCode()).rate();
        e.setExchangeRate(rate);
        e.setAmount(req.getAmount().setScale(2, RoundingMode.HALF_UP));
        e.setAmountCny(e.getAmount().multiply(rate).setScale(2, RoundingMode.HALF_UP));
        int method = req.getMethod();
        if (method != FinanceConstants.METHOD_COMPANY && method != FinanceConstants.METHOD_ADVANCE
                && method != FinanceConstants.METHOD_PRIVATE && method != FinanceConstants.METHOD_DEDUCT
                && method != FinanceConstants.METHOD_PREPAID) {
            throw new BizException("付款方式无效");
        }
        e.setMethod(method);
        e.setAdvanceUserId(method == FinanceConstants.METHOD_ADVANCE
                ? (req.getAdvanceUserId() != null ? req.getAdvanceUserId() : currentUser.resolve()) : null);
        if (method == FinanceConstants.METHOD_ADVANCE && e.getAdvanceUserId() == null) {
            throw new BizException("请选择垫付人");
        }
    }

    private boolean samePayee(ExpenseDO e, SaveExpenseRequest req) {
        ExpenseDO probe = new ExpenseDO();
        fillPayee(probe, req);
        return Objects.equals(probe.getPayeeType(), e.getPayeeType()) && Objects.equals(probe.getSupplierId(), e.getSupplierId())
                && Objects.equals(probe.getShopName(), e.getShopName()) && Objects.equals(probe.getPayeeName(), e.getPayeeName());
    }

    private void fillPayee(ExpenseDO e, SaveExpenseRequest req) {
        int type = req.getPayeeType();
        e.setPayeeType(type);
        e.setSupplierId(null);
        e.setShopPlatform("");
        e.setShopName("");
        switch (type) {
            case FinanceConstants.PAYEE_SUPPLIER, FinanceConstants.PAYEE_FORWARDER -> {
                SupplierDO s = req.getSupplierId() == null ? null : supplierMapper.selectById(req.getSupplierId());
                if (s == null || !Objects.equals(s.getTenantId(), PiStore.tenantId())) {
                    throw new BizException("请选择收款方");
                }
                e.setSupplierId(s.getId());
                e.setPayeeName(StringUtils.hasText(s.getShortName()) ? s.getShortName() : s.getName());
            }
            case FinanceConstants.PAYEE_SHOP -> {
                Integer ch = req.getShopChannel();
                if (ch == null || ch == PurchaseConstants.CHANNEL_SUPPLIER || !PurchaseConstants.CHANNEL_NAMES.containsKey(ch)
                        || !StringUtils.hasText(req.getShopName())) {
                    throw new BizException("请选择平台并填写店铺名称");
                }
                e.setShopPlatform(String.valueOf(ch));
                e.setShopName(cut(req.getShopName().trim(), 128));
                e.setPayeeName(cut(PurchaseConstants.CHANNEL_NAMES.get(ch) + " · " + e.getShopName(), 128));
            }
            case FinanceConstants.PAYEE_OTHER -> {
                if (!StringUtils.hasText(req.getPayeeName())) {
                    throw new BizException("请填写收款方名称");
                }
                e.setPayeeName(cut(req.getPayeeName().trim(), 128));
            }
            default -> throw new BizException("收款方类型无效");
        }
    }

    /** 分摊：整份替换；合计须等于金额；人民币按费用单汇率折算，尾差放最后一行 */
    /**
     * 所属事业部（spec finance/expense「费用归属事业部」）：关联了订单型号的跟随订单，分摊行的订单须属于同一事业部；
     * 不关联的取所选事业部，没选为「公共」。公司没有事业部时为空。
     */
    private Integer unitOf(SaveExpenseRequest req) {
        if (req.getAllocations() == null || req.getAllocations().isEmpty()) {
            return businessUnitService.forOptional(req.getBusinessUnitId());
        }
        List<Long> itemIds = req.getAllocations().stream().map(SaveExpenseRequest.Alloc::getSoItemId).distinct().toList();
        Set<Long> soIds = soItemMapper.selectBatchIds(itemIds).stream().map(SalesOrderItemDO::getSoId).collect(Collectors.toSet());
        Set<Integer> units = soIds.isEmpty() ? Set.of() : soMapper.selectBatchIds(soIds).stream()
                .map(SalesOrderDO::getBusinessUnitId).collect(Collectors.toCollection(HashSet::new));
        if (units.size() > 1) {
            throw new BizException("分摊的订单须属于同一个事业部");
        }
        return units.isEmpty() ? null : units.iterator().next();
    }

    private void saveAllocations(ExpenseDO e, List<SaveExpenseRequest.Alloc> rows) {
        List<SaveExpenseRequest.Alloc> list = rows == null ? List.of() : rows;
        Set<Long> seen = new HashSet<>();
        BigDecimal sum = BigDecimal.ZERO;
        for (SaveExpenseRequest.Alloc a : list) {
            if (!seen.add(a.getSoItemId())) {
                throw new BizException("同一个订单型号只能分摊一次");
            }
            sum = sum.add(a.getAmount().setScale(2, RoundingMode.HALF_UP));
        }
        if (!list.isEmpty() && sum.compareTo(e.getAmount()) != 0) {
            throw new BizException("分摊合计须等于费用金额");
        }
        Map<Long, SalesOrderItemDO> items = list.isEmpty() ? Map.of()
                : soItemMapper.selectBatchIds(seen).stream()
                .filter(i -> Objects.equals(i.getTenantId(), PiStore.tenantId()) && i.getDeletedAt() == null)
                .collect(Collectors.toMap(SalesOrderItemDO::getId, Function.identity()));
        if (items.size() != seen.size()) {
            throw new BizException("订单型号不存在");
        }
        LocalDateTime now = LocalDateTime.now();
        allocationMapper.selectList(new LambdaQueryWrapper<ExpenseAllocationDO>()
                        .eq(ExpenseAllocationDO::getExpenseId, e.getId())
                        .isNull(ExpenseAllocationDO::getDeletedAt))
                .forEach(old -> {
                    old.setDeletedAt(now);
                    allocationMapper.updateById(old);
                });
        BigDecimal assigned = BigDecimal.ZERO;
        for (int i = 0; i < list.size(); i++) {
            SaveExpenseRequest.Alloc a = list.get(i);
            BigDecimal amount = a.getAmount().setScale(2, RoundingMode.HALF_UP);
            BigDecimal cny = i == list.size() - 1 ? e.getAmountCny().subtract(assigned)
                    : amount.multiply(e.getExchangeRate()).setScale(2, RoundingMode.HALF_UP);
            assigned = assigned.add(cny);
            ExpenseAllocationDO row = new ExpenseAllocationDO();
            row.setTenantId(e.getTenantId());
            row.setExpenseId(e.getId());
            row.setSoItemId(a.getSoItemId());
            row.setSoId(items.get(a.getSoItemId()).getSoId());
            row.setAmount(amount);
            row.setAmountCny(cny);
            allocationMapper.insert(row);
        }
    }

    /** 员工垫付、私对私的费用单要有凭证（报销时、付款单上作为截图） */
    private void requireProof(ExpenseDO e) {
        if (attachments.listOf(AttachmentService.EXPENSE, e.getId()).isEmpty()) {
            if (Objects.equals(e.getMethod(), FinanceConstants.METHOD_ADVANCE)) {
                throw new BizException("员工垫付的费用请上传凭证");
            }
            if (Objects.equals(e.getMethod(), FinanceConstants.METHOD_PRIVATE)) {
                throw new BizException("私对私请上传付款凭证");
            }
        }
    }

    /** 走应付单付款的付款方式：公司对公、私对私、账户扣款 */
    private static boolean viaPayable(Integer method) {
        return Objects.equals(method, FinanceConstants.METHOD_COMPANY) || Objects.equals(method, FinanceConstants.METHOD_PRIVATE)
                || Objects.equals(method, FinanceConstants.METHOD_DEDUCT);
    }

    /**
     * 账户扣款（openspec fund-accounts D11）：平台从余额直接扣会员费、推广费，或银行直接扣费，视为已付。
     * 同一事务里生成付款单核销应付，付款日期为发生日期；幂等键按费用单 ID。返回付款单号供日志使用。
     */
    private String payDeduct(ExpenseDO e, Long bankAccountId) {
        PayableVO payable = payableQuery.bySource(FinanceConstants.SOURCE_EXPENSE, e.getId());
        RegisterPaymentRequest r = new RegisterPaymentRequest();
        r.setMethod(FinanceConstants.METHOD_DEDUCT);
        r.setBankAccountId(bankAccountId);
        r.setPayDate(e.getOccurDate());
        r.setAmount(e.getAmount());
        r.setAmountCny(e.getAmountCny());
        r.setRemark("费用单 " + e.getExpenseNo() + "（账户扣款）");
        r.setAttachmentIds(List.of());
        RegisterPaymentRequest.Line line = new RegisterPaymentRequest.Line();
        line.setPayableId(payable.getId());
        line.setAmount(e.getAmount());
        r.setAllocations(List.of(line));
        r.setCredits(List.of());
        r.setIdempotencyKey("FE-" + e.getId());
        return paymentService.registerForExpense(r, e.getId(), "").getPaymentNo();
    }

    /** 私对私录入校验：付款账户是本公司的对私账户，对方收款方式、户名、账号、凭证必填；返回对方收款账户快照 */
    private String requirePrivate(SaveExpenseRequest req, boolean proofCopied) {
        BankAccountDO b = req.getBankAccountId() == null ? null : bankAccountMapper.selectById(req.getBankAccountId());
        if (b == null || !Objects.equals(b.getTenantId(), PiStore.tenantId())) {
            throw new BizException("请选择付款账户");
        }
        if (!com.zhul.erp.modules.system.service.BankAccountService.isPersonal(b)) {
            throw new BizException("私对私请选择个人账户");
        }
        String channel = req.getPayeeChannel() == null ? null : PAYEE_CHANNELS.get(req.getPayeeChannel());
        if (channel == null) {
            throw new BizException("请选择对方收款方式");
        }
        if (!StringUtils.hasText(req.getPayeeAccountName()) || !StringUtils.hasText(req.getPayeeAccountNo())) {
            throw new BizException("请填写对方户名和账号");
        }
        if (!proofCopied && (req.getAttachmentIds() == null || req.getAttachmentIds().isEmpty())) {
            throw new BizException("私对私请上传付款凭证");
        }
        return payeeAccountLabel(channel, req.getPayeeAccountName().trim(), req.getPayeeAccountNo());
    }

    /** 对方收款账户快照：方式 · 户名 · 脱敏账号，如「支付宝 · 李工 · 138****0000」 */
    static String payeeAccountLabel(String channel, String name, String accountNo) {
        String no = accountNo == null ? "" : accountNo.replace(" ", "").trim();
        String masked = no.length() > 7 ? no.substring(0, 3) + "****" + no.substring(no.length() - 4)
                : no.length() > 4 ? "****" + no.substring(no.length() - 4) : no;
        return cut(channel + " · " + name + " · " + masked, 200);
    }

    /**
     * 私对私：在同一事务里登记付款，核销这张费用单的应付（视为已付）。付款日期为发生日期，
     * 人民币用费用单的折算金额；幂等键按费用单 ID，重复提交不会重复付款。返回付款单号供日志使用。
     */
    private String payPrivately(ExpenseDO e, Long bankAccountId, Integer payeeChannel, String payeeAccount) {
        PayableVO payable = payableQuery.bySource(FinanceConstants.SOURCE_EXPENSE, e.getId());
        RegisterPaymentRequest r = new RegisterPaymentRequest();
        r.setMethod(FinanceConstants.METHOD_PRIVATE);
        // 付款渠道跟着对方收款方式走：转到对方支付宝就是支付宝付款，可用我方支付宝余额或绑定的对私银行卡（之前没传，一律按银行卡，选钱包账户会被拒）
        r.setPayChannel(PAY_CHANNEL_OF_PAYEE.get(payeeChannel));
        r.setBankAccountId(bankAccountId);
        r.setPayDate(e.getOccurDate());
        r.setAmount(e.getAmount());
        r.setAmountCny(e.getAmountCny());
        r.setRemark("费用单 " + e.getExpenseNo());
        r.setAttachmentIds(List.of());
        RegisterPaymentRequest.Line line = new RegisterPaymentRequest.Line();
        line.setPayableId(payable.getId());
        line.setAmount(e.getAmount());
        r.setAllocations(List.of(line));
        r.setCredits(List.of());
        r.setIdempotencyKey("FE-" + e.getId());
        return paymentService.registerForExpense(r, e.getId(), payeeAccount).getPaymentNo();
    }

    private ExpenseDO lock(Long id) {
        ExpenseDO e = expenseMapper.selectOne(new LambdaQueryWrapper<ExpenseDO>()
                .eq(ExpenseDO::getId, id)
                .eq(ExpenseDO::getTenantId, PiStore.tenantId())
                .isNull(ExpenseDO::getDeletedAt)
                .last("FOR UPDATE"));
        if (e == null) {
            throw new BizException("费用单不存在");
        }
        return e;
    }

    private LambdaQueryWrapper<ExpenseDO> filter(ExpenseQuery q) {
        LambdaQueryWrapper<ExpenseDO> w = new LambdaQueryWrapper<ExpenseDO>()
                .eq(ExpenseDO::getTenantId, PiStore.tenantId())
                .isNull(ExpenseDO::getDeletedAt);
        if (!Boolean.TRUE.equals(q.getShowVoid())) {
            w.eq(ExpenseDO::getStatus, FinanceConstants.FE_VALID);
        }
        if (StringUtils.hasText(q.getKeyword())) {
            String k = q.getKeyword().trim();
            w.and(x -> x.like(ExpenseDO::getExpenseNo, k).or().like(ExpenseDO::getName, k).or().like(ExpenseDO::getPayeeName, k));
        }
        if (q.getDateFrom() != null) {
            w.ge(ExpenseDO::getOccurDate, q.getDateFrom());
        }
        if (q.getDateTo() != null) {
            w.le(ExpenseDO::getOccurDate, q.getDateTo());
        }
        if (q.getMethod() != null) {
            w.eq(ExpenseDO::getMethod, q.getMethod());
        }
        if (q.getBusinessUnitId() != null) {
            if (q.getBusinessUnitId() == 0) {
                w.isNull(ExpenseDO::getBusinessUnitId);
            } else {
                w.eq(ExpenseDO::getBusinessUnitId, q.getBusinessUnitId());
            }
        }
        if (StringUtils.hasText(q.getCategory())) {
            w.eq(ExpenseDO::getCategory, q.getCategory().trim());
        }
        if (q.getLinked() != null) {
            w.apply((q.getLinked() ? "" : "NOT ") + "EXISTS (SELECT 1 FROM fin_expense_allocation a WHERE a.expense_id = fin_expense.id "
                    + "AND a.deleted_at IS NULL)");
        }
        if (StringUtils.hasText(q.getSoNo())) {
            w.apply("id IN (SELECT a.expense_id FROM fin_expense_allocation a JOIN sales_order s ON s.id = a.so_id "
                    + "WHERE a.deleted_at IS NULL AND s.so_no LIKE CONCAT('%', {0}, '%'))", q.getSoNo().trim());
        }
        return w;
    }

    private List<ExpenseVO> toVos(List<ExpenseDO> rows) {
        Map<String, String> categories = categoryNames();
        Map<Integer, String> channelNames = dictItemService.intLabels(com.zhul.erp.common.constants.DictTypes.SOURCE_CHANNEL);
        if (rows.isEmpty()) {
            return List.of();
        }
        List<Long> ids = rows.stream().map(ExpenseDO::getId).toList();
        Map<Long, List<ExpenseAllocationDO>> allocs = allocationMapper.selectList(new LambdaQueryWrapper<ExpenseAllocationDO>()
                        .in(ExpenseAllocationDO::getExpenseId, ids)
                        .isNull(ExpenseAllocationDO::getDeletedAt)
                        .orderByAsc(ExpenseAllocationDO::getId))
                .stream().collect(Collectors.groupingBy(ExpenseAllocationDO::getExpenseId));
        Set<Long> itemIds = new HashSet<>();
        Set<Long> soIds = new HashSet<>();
        allocs.values().forEach(l -> l.forEach(a -> {
            itemIds.add(a.getSoItemId());
            soIds.add(a.getSoId());
        }));
        Map<Long, SalesOrderItemDO> items = itemIds.isEmpty() ? Map.of()
                : soItemMapper.selectBatchIds(itemIds).stream().collect(Collectors.toMap(SalesOrderItemDO::getId, Function.identity()));
        Map<Long, String> soNos = soIds.isEmpty() ? Map.of()
                : soMapper.selectBatchIds(soIds).stream().collect(Collectors.toMap(SalesOrderDO::getId, SalesOrderDO::getSoNo));
        Map<Long, PayableVO> pays = payableQuery.statusBySources(FinanceConstants.SOURCE_EXPENSE, ids);
        Map<Long, String> users = lookups.userNames(rows.stream().map(ExpenseDO::getAdvanceUserId).toList());
        Map<Long, List<AttachmentVO>> files = attachments.list(AttachmentService.EXPENSE, ids);
        Map<Long, ReimbursementLineDO> lines = lineMapper.selectList(new LambdaQueryWrapper<ReimbursementLineDO>()
                        .eq(ReimbursementLineDO::getTenantId, PiStore.tenantId())
                        .eq(ReimbursementLineDO::getSourceType, FinanceConstants.ITEM_EXPENSE)
                        .in(ReimbursementLineDO::getSourceId, ids)
                        .eq(ReimbursementLineDO::getReleaseSeq, 0L)
                        .isNull(ReimbursementLineDO::getDeletedAt))
                .stream().collect(Collectors.toMap(ReimbursementLineDO::getSourceId, Function.identity(), (a, b) -> a));
        Map<Long, ReimbursementDO> bxs = lines.isEmpty() ? Map.of()
                : reimbursementMapper.selectBatchIds(lines.values().stream().map(ReimbursementLineDO::getReimbursementId).toList())
                .stream().collect(Collectors.toMap(ReimbursementDO::getId, Function.identity()));
        List<Long> asIds = rows.stream().map(ExpenseDO::getAfterSalesId).filter(java.util.Objects::nonNull).distinct().toList();
        Map<Long, String> asNos = asIds.isEmpty() ? Map.of() : afterSalesMapper.selectBatchIds(asIds).stream()
                .collect(Collectors.toMap(com.zhul.erp.modules.aftersales.entity.AfterSalesDO::getId,
                        com.zhul.erp.modules.aftersales.entity.AfterSalesDO::getAsNo));
        List<ExpenseVO> out = new ArrayList<>();
        for (ExpenseDO e : rows) {
            ExpenseVO vo = new ExpenseVO();
            vo.setAfterSalesId(e.getAfterSalesId());
            vo.setAsNo(e.getAfterSalesId() == null ? null : asNos.get(e.getAfterSalesId()));
            vo.setMigrated(MigratedGuard.isMigrated(e.getMigrated()));
            vo.setId(e.getId());
            vo.setExpenseNo(e.getExpenseNo());
            vo.setName(e.getName());
            vo.setBusinessUnitId(e.getBusinessUnitId());
            vo.setCategory(e.getCategory());
            vo.setCategoryName(categories.getOrDefault(e.getCategory(), e.getCategory()));
            vo.setAmortizeMonths(e.getAmortizeMonths());
            vo.setSourceChannel(e.getSourceChannel());
            vo.setSourceChannelName(e.getSourceChannel() == null || e.getSourceChannel() == 0 ? ""
                    : channelNames.getOrDefault(e.getSourceChannel(), ""));
            vo.setOccurDate(e.getOccurDate());
            vo.setPayeeType(e.getPayeeType());
            vo.setSupplierId(e.getSupplierId());
            vo.setShopPlatform(e.getShopPlatform());
            vo.setShopName(e.getShopName());
            vo.setPayeeName(e.getPayeeName());
            vo.setCurrencyCode(e.getCurrencyCode());
            vo.setAmount(e.getAmount());
            vo.setExchangeRate(e.getExchangeRate());
            vo.setAmountCny(e.getAmountCny());
            vo.setMethod(e.getMethod());
            vo.setAdvanceUserId(e.getAdvanceUserId());
            vo.setAdvanceUserName(users.get(e.getAdvanceUserId()));
            vo.setRemark(e.getRemark());
            vo.setStatus(e.getStatus());
            vo.setVoidReason(e.getVoidReason());
            PayableVO pay = pays.get(e.getId());
            if (pay != null) {
                vo.setPayableId(pay.getId());
                vo.setPayStatus(pay.getStatus());
                vo.setPaidAmount(pay.getPaidAmount());
            }
            ReimbursementLineDO line = lines.get(e.getId());
            ReimbursementDO bx = line == null ? null : bxs.get(line.getReimbursementId());
            if (bx != null) {
                vo.setReimbursementId(bx.getId());
                vo.setReimburseNo(bx.getReimburseNo());
                vo.setReimburseStatus(bx.getStatus());
            }
            vo.setLocked(viaPayable(e.getMethod())
                    ? pay != null && (pay.getPaidAmount().signum() != 0 || pay.getCreditAmount().signum() > 0) : bx != null);
            for (ExpenseAllocationDO a : allocs.getOrDefault(e.getId(), List.of())) {
                ExpenseVO.Alloc av = new ExpenseVO.Alloc();
                SalesOrderItemDO item = items.get(a.getSoItemId());
                av.setSoId(a.getSoId());
                av.setSoNo(soNos.get(a.getSoId()));
                av.setSoItemId(a.getSoItemId());
                av.setModel(item == null ? null : item.getModel());
                av.setBrand(item == null ? null : item.getBrand());
                av.setAmount(a.getAmount());
                av.setAmountCny(a.getAmountCny());
                vo.getAllocations().add(av);
            }
            vo.setLinked(!vo.getAllocations().isEmpty());
            vo.setAttachments(PayableQueryService.refs(files.getOrDefault(e.getId(), List.of())));
            vo.setCreateTime(e.getCreateTime());
            vo.setCreateBy(e.getCreateBy());
            vo.setUpdateTime(e.getUpdateTime());
            vo.setUpdateBy(e.getUpdateBy());
            out.add(vo);
        }
        return out;
    }

    private static String cut(String s, int max) {
        return s.length() > max ? s.substring(0, max) : s;
    }
}
