package com.zhul.erp.modules.finance.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.zhul.erp.common.utils.MoneyText;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.utils.MigratedGuard;
import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.modules.attachment.dto.AttachmentVO;
import com.zhul.erp.modules.attachment.service.AttachmentService;
import com.zhul.erp.modules.finance.constants.FinanceConstants;
import com.zhul.erp.modules.finance.dto.RefundBriefVO;
import com.zhul.erp.modules.finance.dto.RefundQuery;
import com.zhul.erp.modules.finance.dto.RefundTotalsVO;
import com.zhul.erp.modules.finance.dto.RefundVO;
import com.zhul.erp.modules.finance.dto.RefundableOrderQuery;
import com.zhul.erp.modules.finance.dto.RefundableOrderVO;
import com.zhul.erp.modules.finance.dto.RefundableVO;
import com.zhul.erp.modules.finance.dto.SaveRefundRequest;
import com.zhul.erp.modules.finance.entity.CustomerCreditEntryDO;
import com.zhul.erp.modules.finance.entity.CustomerRefundDO;
import com.zhul.erp.modules.finance.entity.RefundRequestDO;
import com.zhul.erp.modules.finance.repository.CustomerRefundMapper;
import com.zhul.erp.modules.finance.service.CustomerCreditLedger.Account;
import com.zhul.erp.modules.finance.service.CustomerCreditLedger.Source;
import com.zhul.erp.modules.inquiry.support.InquiryLookups;
import com.zhul.erp.modules.masterdata.entity.CustomerDO;
import com.zhul.erp.modules.sales.constants.SalesConstants;
import com.zhul.erp.modules.sales.entity.SalesOrderDO;
import com.zhul.erp.modules.sales.repository.SalesOrderMapper;
import com.zhul.erp.modules.sales.support.PiStore;
import com.zhul.erp.modules.sales.support.ReceiptPosition;
import com.zhul.erp.modules.system.constants.DocumentType;
import com.zhul.erp.modules.system.service.DictItemService;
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
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;

/**
 * 客户退款单（spec finance/customer-refund），分两类：
 * <ul>
 *   <li>售后退款：关联销售订单，冲减订单收入；去向为原路退回平台、银行汇款或转客户余额（转余额时同一事务内生成余额转入）。
 *       可退金额 = min(已到账, 合计 − 代收款) − 有效售后退款，即不含多收与代收；有平台收款的订单不能银行汇款，可以原路退回或转客户余额。
 *       转客户余额的人民币 = 退款金额 × 现金收款加权到账汇率，HALF_UP 两位并锁定；</li>
 *   <li>余额提现：把客户余额转给客户，不挂订单、不影响利润，由余额管理与多收处理生成（见 CustomerCreditService）。</li>
 * </ul>
 * 汇率 = 人民币 ÷ 退款金额，6 位。事务边界：登记 / 作废与附件、余额流水、汇兑损益在同一事务内；登记时对订单加行锁，避免并发超退。
 */
@Service
@RequiredArgsConstructor
public class CustomerRefundService {

    private static final String MENU = "退款管理";

    private final com.zhul.erp.modules.finance.support.FundLedger fundLedger;
    private final com.zhul.erp.modules.finance.support.FundPosting fundPosting;
    private final CustomerRefundMapper refundMapper;
    private final com.zhul.erp.modules.inventory.service.InventoryPeriods periods;
    private final com.zhul.erp.modules.system.service.BankAccountService bankAccountService;
    private final com.zhul.erp.modules.system.repository.BankAccountMapper bankAccountMapper;
    private final SalesOrderMapper orderMapper;
    private final DocumentNumberService documentNumberService;
    private final AttachmentService attachments;
    private final DictItemService dictItemService;
    private final InquiryLookups lookups;
    private final LogService logService;
    private final ReceiptPosition receiptPosition;
    private final CustomerCreditLedger ledger;
    private final com.zhul.erp.modules.sales.support.PiSummary piSummary;
    private final com.zhul.erp.modules.sales.support.RefundOffsets refundOffsets;
    private final com.zhul.erp.modules.sales.repository.ProformaInvoiceMapper piMapper;
    private final OtherIncomeService otherIncomeService;
    private final com.zhul.erp.modules.aftersales.service.AfterSalesService afterSalesService;
    private final com.zhul.erp.modules.aftersales.support.AfterSalesLogs afterSalesLogs;
    private final com.zhul.erp.modules.aftersales.repository.AfterSalesMapper afterSalesMapper;
    private final com.zhul.erp.modules.finance.repository.RefundRequestMapper requestMapper;
    private final com.zhul.erp.framework.security.PermissionChecker perm;
    private final com.zhul.erp.framework.security.DataScopeResolver dataScopeResolver;
    private final com.zhul.erp.modules.system.doclog.DocLogs docLogs;
    private final com.zhul.erp.modules.finance.repository.RefundRequestItemMapper requestItemMapper;
    private final com.zhul.erp.modules.sales.repository.SalesOrderItemMapper orderItemMapper;
    private final com.zhul.erp.modules.aftersales.repository.SalesReturnMapper salesReturnMapper;

    /** 订单的可退金额、平均到账汇率与可选去向 */
    public RefundableVO refundable(Long soId) {
        SalesOrderDO o = requireOrder(soId, false);
        List<CustomerRefundDO> refunds = afterSalesRefunds(o);
        RefundableVO vo = refundableOf(o, receiptPosition.ofOrder(o), refunds);
        vo.setRefunds(briefs(refunds));
        // 直接登记退款时也要看到进行中的申请：业务员已提交、财务又直接登记，就会多退一笔（UI-139 第 7 批复审）
        vo.setPendingRequests(requestBriefs(pendingRequestsOf(o.getId())));
        return vo;
    }

    /** 订单上进行中的退款申请（待验收、待审批、待财务处理、未删除），按提出先后；只查本单，不做权限校验，由调用方负责 */
    public List<RefundRequestDO> pendingRequestsOf(Long soId) {
        return requestMapper.selectList(new LambdaQueryWrapper<RefundRequestDO>()
                .eq(RefundRequestDO::getSoId, soId)
                .in(RefundRequestDO::getStatus, FinanceConstants.RQ_PENDING_RECEIPT, FinanceConstants.RQ_PENDING_APPROVAL,
                        FinanceConstants.RQ_PENDING_FINANCE)
                .isNull(RefundRequestDO::getDeletedAt)
                .orderByAsc(RefundRequestDO::getId));
    }

    /** 退款申请转成提示用的简要信息：编号、金额、提出日期、原因、状态 */
    public List<RefundBriefVO> requestBriefs(List<RefundRequestDO> rows) {
        if (rows.isEmpty()) {
            return List.of();
        }
        Map<String, String> reasons = reasonNames();
        return rows.stream().map(q -> {
            RefundBriefVO b = new RefundBriefVO();
            b.setId(q.getId());
            b.setNo(q.getRequestNo());
            b.setAmount(q.getAmount());
            b.setDate(q.getCreateTime() == null ? null : q.getCreateTime().toLocalDate());
            b.setReasonName(reasons.getOrDefault(q.getReason(), q.getReason()));
            b.setStatusName(FinanceConstants.RQ_STATUS_NAMES.get(q.getStatus()));
            return b;
        }).toList();
    }

    /** 订单可退口径下已有的有效售后退款单（UI-139 第 7 批：退款申请提示重复退款），不做权限校验，由调用方负责 */
    public List<RefundBriefVO> afterSalesRefundBriefs(SalesOrderDO o) {
        return briefs(afterSalesRefunds(o));
    }

    /**
     * 登记退款时选订单（UI-139）：有效订单里已有到账的（PI 转成的看 PI 的收款状态，手动、费用订单看订单自己的），
     * 按订单号、PI 编号、客户名称或简称搜索，销售日期倒序分页。每张带出最多还能退（口径同 refundable），已退完的为 0。
     * 接口要求退款编辑权限且能进退款管理菜单（见 CustomerRefundController），按财务授权查看本租户全部订单，
     * 不按销售数据范围过滤；与 requireSalesScope 能进退款管理菜单即放开数据范围一致。
     */
    public PageResult<RefundableOrderVO> refundableOrders(RefundableOrderQuery q) {
        int tenant = PiStore.tenantId();
        int size = q.getPageSize() == null || q.getPageSize() <= 0 ? 20 : Math.min(q.getPageSize(), 50);
        LambdaQueryWrapper<SalesOrderDO> w = new LambdaQueryWrapper<SalesOrderDO>()
                .eq(SalesOrderDO::getTenantId, tenant)
                .eq(SalesOrderDO::getStatus, SalesConstants.SO_ACTIVE)
                .isNull(SalesOrderDO::getDeletedAt)
                .and(x -> x.and(m -> m.ne(SalesOrderDO::getSource, SalesConstants.SO_FROM_PI)
                                .in(SalesOrderDO::getReceiptStatus, SalesConstants.RECEIPT_PARTIAL, SalesConstants.RECEIPT_PAID))
                        // 子查询的租户条件显式写上，全部参数绑定
                        .or().apply("pi_id IN (SELECT id FROM proforma_invoice WHERE tenant_id = {0}"
                                + " AND receipt_status IN ({1}, {2}))",
                                tenant, SalesConstants.RECEIPT_PARTIAL, SalesConstants.RECEIPT_PAID));
        if (StringUtils.hasText(q.getKeyword())) {
            String k = q.getKeyword().trim();
            w.and(x -> x.like(SalesOrderDO::getSoNo, k)
                    .or().apply("customer_id IN (SELECT c.id FROM customer c WHERE c.tenant_id = {0} AND c.deleted_at IS NULL"
                            + " AND (c.name LIKE CONCAT('%', {1}, '%') OR c.short_name LIKE CONCAT('%', {1}, '%')))", tenant, k)
                    .or().apply("pi_id IN (SELECT p.id FROM proforma_invoice p WHERE p.tenant_id = {0}"
                            + " AND p.pi_no LIKE CONCAT('%', {1}, '%'))", tenant, k));
        }
        w.orderByDesc(SalesOrderDO::getSalesDate).orderByDesc(SalesOrderDO::getId);
        Page<SalesOrderDO> page = orderMapper.selectPage(new Page<>(Math.max(1, q.getPage() == null ? 1 : q.getPage()), size), w);
        List<SalesOrderDO> rows = page.getRecords();
        Map<Long, CustomerDO> customers = lookups.customers(rows.stream().map(SalesOrderDO::getCustomerId)
                .filter(Objects::nonNull).distinct().toList());
        List<RefundableOrderVO> out = new ArrayList<>(rows.size());
        for (SalesOrderDO o : rows) {
            RefundableVO r = refundableOf(o, receiptPosition.ofOrder(o));
            RefundableOrderVO vo = new RefundableOrderVO();
            vo.setSoId(o.getId());
            vo.setSoNo(o.getSoNo());
            vo.setCustomerId(o.getCustomerId());
            vo.setCustomerName(InquiryLookups.customerName(customers.get(o.getCustomerId())));
            vo.setCurrencyCode(o.getCurrencyCode());
            vo.setTotalAmount(o.getTotalAmount());
            vo.setReceived(r.getReceived());
            vo.setRefundable(r.getRefundable());
            out.add(vo);
        }
        return PageResult.of(page.getTotal(), out);
    }

    /** 退款去向校验（登记退款、提出申请、退货生成申请共用）：有平台收款时钱不能走银行退出，可以原路退回或转客户余额 */
    static void requireMethodAllowed(boolean hasPlatformReceipt, int method) {
        if (hasPlatformReceipt && method == FinanceConstants.REFUND_BANK) {
            throw new BizException("平台收款的订单不能用银行汇款退款");
        }
    }

    /** 读已提交：先读订单取 PI 再加锁，等到锁后要看到别人刚登记的退款，否则同一笔钱会退两次 */
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public RefundVO create(SaveRefundRequest req) {
        return create(req, null, BigDecimal.ZERO);
    }

    /** 登记售后退款；refundRequestId 不为空时为执行退款申请（由 RefundRequestService 在同一事务内调用）；
     *  extraRefundable：重新执行已取消过型号的申请时，可以另外退回的待处理多收 */
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public RefundVO create(SaveRefundRequest req, Long refundRequestId, BigDecimal extraRefundable) {
        lockPiOf(req.getSoId());
        SalesOrderDO o = requireOrder(req.getSoId(), true);
        com.zhul.erp.modules.aftersales.entity.AfterSalesDO as = req.getAfterSalesId() == null ? null
                : afterSalesService.requireOfOrder(req.getAfterSalesId(), o.getId());
        if (req.getRefundDate().isAfter(LocalDate.now())) {
            throw new BizException("退款日期不能晚于今天");
        }
        if (reasonNames().get(req.getReason()) == null) {
            throw new BizException("退款原因不存在");
        }
        int method = req.getMethod();
        if (method != FinanceConstants.REFUND_PLATFORM && method != FinanceConstants.REFUND_BANK
                && method != FinanceConstants.REFUND_TO_CREDIT) {
            throw new BizException("退款去向不正确");
        }
        ReceiptPosition.Position pos = receiptPosition.ofOrder(o);
        requireMethodAllowed(pos.hasOnline(), method);
        boolean toCredit = method == FinanceConstants.REFUND_TO_CREDIT;
        if (!toCredit && (req.getAttachmentIds() == null || req.getAttachmentIds().isEmpty())) {
            throw new BizException("请上传退款凭证");
        }
        // 直接登记与执行退款申请共用的边界（audit BUS-038）：执行申请的请求体不走 DTO 校验，
        // 金额按两位 HALF_UP 舍入后须大于 0，舍入成 0 的也拒绝；人民币为空时按到账汇率折算
        BigDecimal amount = req.getAmount() == null ? null : req.getAmount().setScale(2, RoundingMode.HALF_UP);
        if (amount == null || amount.signum() <= 0) {
            throw new BizException("退款金额须大于 0");
        }
        if (req.getAmountCny() != null && req.getAmountCny().setScale(2, RoundingMode.HALF_UP).signum() <= 0) {
            throw new BizException("实际退出人民币须大于 0");
        }
        RefundableVO r = refundableOf(o, pos);
        BigDecimal max = r.getRefundable().add(extraRefundable);
        if (amount.compareTo(max) > 0) {
            throw new BizException("最多还能退 " + o.getCurrencyCode() + " " + String.format("%,.2f", max));
        }
        BigDecimal cny;
        if (toCredit) {
            cny = amount.multiply(r.getCreditRate()).setScale(2, RoundingMode.HALF_UP);
        } else {
            cny = req.getAmountCny() != null ? req.getAmountCny().setScale(2, RoundingMode.HALF_UP)
                    : amount.multiply(r.getAverageRate()).setScale(2, RoundingMode.HALF_UP);
        }
        CustomerRefundDO f = newRefund(FinanceConstants.REFUND_AFTER_SALES, o.getCustomerId(), o.getBusinessUnitId(),
                req.getRefundDate(), o.getCurrencyCode(), amount, cny, method, "", "", req.getRemark());
        f.setSoId(o.getId());
        f.setAfterSalesId(as == null ? null : as.getId());
        f.setRefundRequestId(refundRequestId);
        f.setReason(req.getReason());
        f.setBankAccountId(refundAccount(method, req.getBankAccountId(), defaultAccount(pos.receipts())));
        if (!toCredit) {
            fundLedger.requireAccount(f.getBankAccountId(), f.getRefundDate(), "退款");
            // 账户没有退款币种、只能出人民币时，按实际退出的人民币记账，不能用平均汇率估算（spec finance/customer-refund）
            if (f.getBankAccountId() != null && !"CNY".equals(o.getCurrencyCode()) && req.getAmountCny() == null
                    && !bankAccountService.supports(f.getBankAccountId(), o.getCurrencyCode())) {
                throw new BizException("这个账户没有 " + o.getCurrencyCode() + "，请填写实际退出人民币");
            }
        }
        periods.requireMoneyOpen(f.getRefundDate(), "登记");
        refundMapper.insert(f);
        fundPosting.refund(f, o.getSoNo());
        afterSalesLogs.add(f.getAfterSalesId(), com.zhul.erp.modules.aftersales.constants.AfterSalesConstants.LOG_REFUND,
                "退款单 " + f.getRefundNo() + "：" + MoneyText.of(o.getCurrencyCode(), amount) + "，" + FinanceConstants.REFUND_METHOD_NAMES.get(method),
                null);
        if (toCredit) {
            CustomerCreditEntryDO in = ledger.credit(new Account(o.getCustomerId(), o.getCurrencyCode(), o.getBusinessUnitId()),
                    FinanceConstants.CREDIT_REFUND_IN, amount, cny, new Source(FinanceConstants.SRC_REFUND, f.getId(), f.getRefundNo()),
                    reasonNames().get(req.getReason()) + "，订单 " + o.getSoNo());
            f.setCreditEntryId(in.getId());
            refundMapper.updateById(f);
        }
        attachments.attach(AttachmentService.REFUND, f.getId(), req.getAttachmentIds());
        String from = refundRequestId == null ? "登记售后退款" : "执行退款申请 " + requestMapper.selectById(refundRequestId).getRequestNo();
        docLogs.add(DocumentType.TK, f.getId(), "登记", from + "：" + MoneyText.of(o.getCurrencyCode(), amount)
                + "，" + FinanceConstants.REFUND_METHOD_NAMES.get(method));
        logService.recordOperateLog(MENU, "登记退款", null, Map.of("refundNo", f.getRefundNo(), "soNo", o.getSoNo(),
                "amount", o.getCurrencyCode() + " " + amount, "amountCny", cny.toPlainString(),
                "method", FinanceConstants.REFUND_METHOD_NAMES.get(method)));
        return detail(f.getId());
    }

    /**
     * 余额提现退款单（由 CustomerCreditService 在同一事务内调用）：先生成退款单，再由调用方生成提现流水并回填 creditEntryId。
     * method：2-银行汇款、4-其他（名称见 methodName，如支付宝）。
     */
    public CustomerRefundDO newWithdraw(Account a, LocalDate date, BigDecimal amount, BigDecimal actualCny, int method,
                                        String methodName, String payeeAccount, String remark, Integer bankAccountId) {
        CustomerRefundDO f = newRefund(FinanceConstants.REFUND_CREDIT_WITHDRAW, a.customerId(), a.businessUnitId(), date,
                a.currencyCode(), amount, actualCny, method, methodName, payeeAccount, remark);
        f.setReason("");
        f.setBankAccountId(refundAccount(method, bankAccountId, null));
        fundLedger.requireAccount(f.getBankAccountId(), f.getRefundDate(), "余额提现");
        periods.requireMoneyOpen(f.getRefundDate(), "登记");
        refundMapper.insert(f);
        fundPosting.refund(f, "余额提现");
        docLogs.add(DocumentType.TK, f.getId(), "登记", "余额提现：" + MoneyText.of(a.currencyCode(), amount)
                + "，" + (StringUtils.hasText(methodName) ? methodName : FinanceConstants.REFUND_METHOD_NAMES.get(method)));
        return f;
    }

    public void bindCreditEntry(CustomerRefundDO f, Long entryId) {
        f.setCreditEntryId(entryId);
        refundMapper.updateById(f);
    }

    /** 退款单本身能不能作废：有效、不是迁移数据、退款日期所在月份没结账（余额是否已被使用由调用方判断） */
    public boolean voidable(CustomerRefundDO f) {
        return f.getDeletedAt() == null && f.getStatus() != FinanceConstants.RECORD_VOID
                && !Objects.equals(f.getMigrated(), 1) && !periods.closed(com.zhul.erp.modules.inventory.service.InventoryPeriods.month(f.getRefundDate()));
    }

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public RefundVO voidRefund(Long id, String reason) {
        String why = reason == null ? "" : reason.trim();
        if (why.isEmpty()) {
            throw new BizException("请填写作废原因");
        }
        Long soId = require(id).getSoId();
        if (soId != null) {
            // 与部分取消抵扣互斥：锁住 PI、订单后重新读退款单
            lockReceiptOwner(soId);
        }
        CustomerRefundDO f = require(id);
        MigratedGuard.requireEditable(f.getMigrated());
        if (f.getStatus() == FinanceConstants.RECORD_VOID) {
            throw new BizException("退款单已作废");
        }
        periods.requireMoneyOpen(f.getRefundDate(), "作废");
        String w = why.length() > 200 ? why.substring(0, 200) : why;
        if (f.getCreditEntryId() != null) {
            CustomerCreditEntryDO e = ledger.require(f.getCreditEntryId());
            if (f.getRefundType() == FinanceConstants.REFUND_CREDIT_WITHDRAW) {
                // 余额提现作废：按消耗明细原样退回余额，并作废它生成的汇兑损益
                ledger.release(e, FinanceConstants.CREDIT_REVERSE, "作废余额提现 " + f.getRefundNo() + "：" + w);
                otherIncomeService.voidBySource(FinanceConstants.SRC_REFUND, f.getId(), "来源退款单 " + f.getRefundNo() + " 已作废");
            } else {
                ledger.reverse(e, "作废退款单 " + f.getRefundNo() + "：" + w);
            }
        }
        f.setStatus(FinanceConstants.RECORD_VOID);
        f.setVoidReason(w);
        f.setVoidedAt(java.time.LocalDateTime.now());
        refundMapper.updateById(f);
        fundPosting.voidRefund(f, w);
        if (soId != null && com.zhul.erp.modules.sales.support.RefundOffsets.offset(f).signum() > 0) {
            // 抵过部分取消的退款作废后，这笔钱回到待处理多收
            refreshReceipts(soId);
        }
        // 由退款申请生成的退款单作废后，申请回到「待财务处理」（spec finance/refund-request）
        if (f.getRefundRequestId() != null) {
            RefundRequestDO q = requestMapper.selectById(f.getRefundRequestId());
            if (q != null && q.getStatus() == FinanceConstants.RQ_EXECUTED) {
                q.setStatus(FinanceConstants.RQ_PENDING_FINANCE);
                q.setRefundId(null);
                requestMapper.updateById(q);
            }
        }
        docLogs.add(DocumentType.TK, f.getId(), "作废", w);
        afterSalesLogs.add(f.getAfterSalesId(), com.zhul.erp.modules.aftersales.constants.AfterSalesConstants.LOG_REFUND,
                "作废退款单 " + f.getRefundNo() + "：" + w, null);
        logService.recordOperateLog(MENU, "作废退款单", Map.of("refundNo", f.getRefundNo(), "status", "有效"),
                Map.of("refundNo", f.getRefundNo(), "status", "已作废", "reason", f.getVoidReason()));
        return detail(id);
    }

    public PageResult<RefundVO> page(RefundQuery q) {
        int size = q.getPageSize() == null || q.getPageSize() <= 0 ? 20 : Math.min(q.getPageSize(), 100);
        Page<CustomerRefundDO> page = refundMapper.selectPage(new Page<>(Math.max(1, q.getPage() == null ? 1 : q.getPage()), size),
                filter(q).orderByDesc(CustomerRefundDO::getUpdateTime).orderByDesc(CustomerRefundDO::getId));
        return PageResult.of(page.getTotal(), toVos(page.getRecords()));
    }

    /** 筛选结果中售后退款的人民币合计 */
    public BigDecimal total(RefundQuery q) {
        return totals(q).getAfterSales();
    }

    /** 筛选结果按类型分别汇总：售后退款（其中转客户余额）、余额提现 */
    public RefundTotalsVO totals(RefundQuery q) {
        RefundTotalsVO t = new RefundTotalsVO();
        t.setAfterSales(BigDecimal.ZERO);
        t.setToCredit(BigDecimal.ZERO);
        t.setWithdraw(BigDecimal.ZERO);
        int after = 0;
        int withdraw = 0;
        for (CustomerRefundDO f : refundMapper.selectList(filter(q))) {
            if (f.getRefundType() == FinanceConstants.REFUND_CREDIT_WITHDRAW) {
                t.setWithdraw(t.getWithdraw().add(f.getAmountCny()));
                withdraw++;
            } else {
                t.setAfterSales(t.getAfterSales().add(f.getAmountCny()));
                after++;
                if (f.getMethod() == FinanceConstants.REFUND_TO_CREDIT) {
                    t.setToCredit(t.getToCredit().add(f.getAmountCny()));
                }
            }
        }
        t.setAfterSalesCount(after);
        t.setWithdrawCount(withdraw);
        return t;
    }

    public RefundVO detail(Long id) {
        CustomerRefundDO f = require(id);
        requireSalesScope(f.getSoId());
        RefundVO vo = toVos(List.of(f)).get(0);
        vo.setItems(items(f, vo));
        if (f.getBankAccountId() != null) {
            vo.setBankAccountLabel(CashVoucherBuilder.accountLabel(bankAccountMapper.selectById(f.getBankAccountId())));
        }
        vo.setFiles(attachments.listOf(AttachmentService.REFUND, id));
        vo.setRelated(related(f));
        vo.setLogs(docLogs.list(DocumentType.TK, id));
        vo.setEditable(perm.canAccessMenu("/finance/refunds") && f.getStatus() == FinanceConstants.RECORD_VALID
                && !MigratedGuard.isMigrated(f.getMigrated()));
        return vo;
    }

    /** 改备注（change finance-cash-docs：财务单据生效后只改备注与附件） */
    @Transactional(rollbackFor = Exception.class)
    public RefundVO remark(Long id, String remark) {
        CustomerRefundDO f = editable(id);
        String text = remark == null ? "" : remark.trim();
        if (text.length() > 500) {
            throw new BizException("备注最多 500 字");
        }
        f.setRemark(text);
        refundMapper.updateById(f);
        docLogs.add(DocumentType.TK, id, "修改备注", text.isEmpty() ? "清空备注" : text);
        return detail(id);
    }

    @Transactional(rollbackFor = Exception.class)
    public RefundVO attach(Long id, List<Long> ids) {
        editable(id);
        attachments.attach(AttachmentService.REFUND, id, ids);
        docLogs.add(DocumentType.TK, id, "上传附件", ids.size() + " 个");
        return detail(id);
    }

    @Transactional(rollbackFor = Exception.class)
    public RefundVO removeAttachment(Long id, Long attachmentId) {
        editable(id);
        attachments.remove(AttachmentService.REFUND, id, attachmentId);
        docLogs.add(DocumentType.TK, id, "删除附件", "");
        return detail(id);
    }

    private CustomerRefundDO editable(Long id) {
        require(id);
        CustomerRefundDO f = refundMapper.selectOne(new LambdaQueryWrapper<CustomerRefundDO>()
                .eq(CustomerRefundDO::getId, id).last("FOR UPDATE"));
        MigratedGuard.requireEditable(f.getMigrated());
        if (f.getStatus() == FinanceConstants.RECORD_VOID) {
            throw new BizException("退款单已作废");
        }
        return f;
    }

    /** 明细：执行退款申请生成的列申请明细；其余为一行 */
    private List<com.zhul.erp.modules.finance.dto.RefundRequestVO.Item> items(CustomerRefundDO f, RefundVO vo) {
        if (f.getRefundRequestId() != null) {
            List<com.zhul.erp.modules.finance.entity.RefundRequestItemDO> rows = requestItemMapper.selectList(
                    new LambdaQueryWrapper<com.zhul.erp.modules.finance.entity.RefundRequestItemDO>()
                            .eq(com.zhul.erp.modules.finance.entity.RefundRequestItemDO::getRequestId, f.getRefundRequestId())
                            .isNull(com.zhul.erp.modules.finance.entity.RefundRequestItemDO::getDeletedAt)
                            .orderByAsc(com.zhul.erp.modules.finance.entity.RefundRequestItemDO::getId));
            if (!rows.isEmpty()) {
                List<Long> soItemIds = rows.stream().map(com.zhul.erp.modules.finance.entity.RefundRequestItemDO::getSoItemId)
                        .filter(Objects::nonNull).distinct().toList();
                Map<Long, String> categories = soItemIds.isEmpty() ? Map.of() : orderItemMapper.selectBatchIds(soItemIds).stream()
                        .collect(Collectors.toMap(com.zhul.erp.modules.sales.entity.SalesOrderItemDO::getId,
                                i -> Objects.requireNonNullElse(i.getCategory(), "")));
                return rows.stream().map(x -> {
                    com.zhul.erp.modules.finance.dto.RefundRequestVO.Item i = new com.zhul.erp.modules.finance.dto.RefundRequestVO.Item();
                    i.setId(x.getId());
                    i.setLineType(x.getLineType());
                    i.setSoItemId(x.getSoItemId());
                    i.setSalesReturnItemId(x.getSalesReturnItemId());
                    i.setItemName(x.getItemName());
                    i.setBrand(x.getBrand());
                    i.setCategory(x.getSoItemId() == null ? null : categories.get(x.getSoItemId()));
                    i.setQuantity(x.getQuantity());
                    i.setUnitPrice(x.getUnitPrice());
                    i.setAmount(x.getAmount());
                    i.setNote(x.getNote());
                    return i;
                }).toList();
            }
        }
        com.zhul.erp.modules.finance.dto.RefundRequestVO.Item i = new com.zhul.erp.modules.finance.dto.RefundRequestVO.Item();
        i.setLineType(FinanceConstants.RQ_LINE_OTHER);
        i.setItemName(f.getRefundType() == FinanceConstants.REFUND_CREDIT_WITHDRAW ? "余额提现" : vo.getReasonName());
        i.setAmount(f.getAmount());
        return List.of(i);
    }

    /** 关联单据：销售订单、售后单、退款申请、销售退货单（退款申请来自退货时） */
    private List<com.zhul.erp.modules.system.doclog.DocRefVO> related(CustomerRefundDO f) {
        List<com.zhul.erp.modules.system.doclog.DocRefVO> out = new ArrayList<>();
        SalesOrderDO so = f.getSoId() == null ? null : orderMapper.selectById(f.getSoId());
        if (so != null) {
            out.add(new com.zhul.erp.modules.system.doclog.DocRefVO(DocumentType.SO.name(), so.getId(), so.getSoNo(), null, null));
        }
        com.zhul.erp.modules.aftersales.entity.AfterSalesDO as = f.getAfterSalesId() == null ? null
                : afterSalesMapper.selectById(f.getAfterSalesId());
        if (as != null) {
            out.add(new com.zhul.erp.modules.system.doclog.DocRefVO(DocumentType.AS.name(), as.getId(), as.getAsNo(), as.getStatus(),
                    com.zhul.erp.modules.aftersales.constants.AfterSalesConstants.AS_STATUS_NAMES.get(as.getStatus())));
        }
        RefundRequestDO q = f.getRefundRequestId() == null ? null : requestMapper.selectById(f.getRefundRequestId());
        if (q != null) {
            out.add(new com.zhul.erp.modules.system.doclog.DocRefVO(DocumentType.RA.name(), q.getId(), q.getRequestNo(), q.getStatus(),
                    FinanceConstants.RQ_STATUS_NAMES.get(q.getStatus())));
            com.zhul.erp.modules.aftersales.entity.SalesReturnDO t = q.getSalesReturnId() == null ? null
                    : salesReturnMapper.selectById(q.getSalesReturnId());
            if (t != null) {
                out.add(new com.zhul.erp.modules.system.doclog.DocRefVO(DocumentType.TH.name(), t.getId(), t.getReturnNo(), t.getStatus(),
                        com.zhul.erp.modules.aftersales.constants.AfterSalesConstants.RT_STATUS_NAMES.get(t.getStatus())));
            }
        }
        return out;
    }

    /** 订单的有效售后退款单（订单成本明细用） */
    public List<RefundVO> ofOrder(Long soId) {
        requireSalesScope(soId);
        return toVos(refundMapper.selectList(new LambdaQueryWrapper<CustomerRefundDO>()
                .eq(CustomerRefundDO::getTenantId, PiStore.tenantId())
                .eq(CustomerRefundDO::getSoId, soId)
                .eq(CustomerRefundDO::getRefundType, FinanceConstants.REFUND_AFTER_SALES)
                .eq(CustomerRefundDO::getStatus, FinanceConstants.RECORD_VALID)
                .isNull(CustomerRefundDO::getDeletedAt)
                .orderByAsc(CustomerRefundDO::getRefundDate)));
    }

    public Map<String, String> reasonNames() {
        Map<String, String> m = new LinkedHashMap<>();
        dictItemService.listByDictType(FinanceConstants.DICT_REFUND_REASON).stream().filter(d -> Objects.equals(d.getStatus(), 1))
                .forEach(d -> m.put(d.getItemCode(), d.getItemName()));
        return m;
    }

    // ---------------------------------------------------------------- 工具

    private CustomerRefundDO newRefund(int type, Long customerId, Integer bu, LocalDate date, String currency, BigDecimal amount,
                                       BigDecimal cny, int method, String methodName, String payeeAccount, String remark) {
        CustomerRefundDO f = new CustomerRefundDO();
        f.setTenantId(PiStore.tenantId());
        f.setRefundNo(documentNumberService.next(DocumentType.TK));
        f.setRefundType(type);
        f.setCustomerId(customerId);
        f.setBusinessUnitId(bu);
        f.setRefundDate(date);
        f.setCurrencyCode(currency);
        f.setAmount(amount);
        f.setAmountCny(cny);
        f.setExchangeRate(cny.divide(amount, 6, RoundingMode.HALF_UP));
        f.setMethod(method);
        f.setMethodName(methodName == null ? "" : methodName.trim());
        f.setPayeeAccount(payeeAccount == null ? "" : payeeAccount.trim());
        f.setRemark(remark == null ? "" : remark.trim());
        f.setStatus(FinanceConstants.RECORD_VALID);
        f.setVoidReason("");
        return f;
    }

    /**
     * 退款账户（spec finance/customer-refund「退款账户」）：转客户余额不填；银行汇款、其他方式必选；
     * 原路退回平台不选时取 fallback（最近一笔平台到账的收款账户）。选了的须是启用、能付款的资金账户（含平台账户）。
     */
    private Integer refundAccount(int method, Integer requested, Integer fallback) {
        if (method == FinanceConstants.REFUND_TO_CREDIT) {
            return null;
        }
        if (requested != null) {
            return bankAccountService.requirePay(requested).getId();
        }
        if (method == FinanceConstants.REFUND_PLATFORM) {
            return fallback;
        }
        throw new BizException("请选择退款账户");
    }

    /** 原路退回默认的退款账户：最近一笔有收款账户的平台到账，没有平台到账时取最近一笔到账 */
    public static Integer defaultAccount(List<com.zhul.erp.modules.sales.entity.PaymentReceiptDO> receipts) {
        Comparator<com.zhul.erp.modules.sales.entity.PaymentReceiptDO> latest = Comparator
                .comparing(com.zhul.erp.modules.sales.entity.PaymentReceiptDO::getReceiptDate, Comparator.nullsFirst(Comparator.naturalOrder()))
                .thenComparing(com.zhul.erp.modules.sales.entity.PaymentReceiptDO::getId);
        List<com.zhul.erp.modules.sales.entity.PaymentReceiptDO> withAccount = receipts.stream()
                .filter(r -> r.getBankAccountId() != null).toList();
        return withAccount.stream()
                .filter(r -> java.util.Objects.equals(r.getChannel(), com.zhul.erp.modules.sales.constants.SalesConstants.CHANNEL_ONLINE))
                .max(latest)
                .or(() -> withAccount.stream().max(latest))
                .map(com.zhul.erp.modules.sales.entity.PaymentReceiptDO::getBankAccountId)
                .orElse(null);
    }

    /**
     * 可退口径下的有效售后退款单：PI 转成的订单按同一 PI 下所有订单（含取消重转前的旧订单）算（audit BUS-003）；
     * 手动、补发、迁移订单的 pi_id 存 0，不是 PI，只算本单（audit BUS-041）
     */
    private List<CustomerRefundDO> afterSalesRefunds(SalesOrderDO o) {
        List<Long> soIds = o.getPiId() == null || o.getPiId() <= 0 ? List.of(o.getId())
                : orderMapper.selectList(new LambdaQueryWrapper<SalesOrderDO>()
                                .select(SalesOrderDO::getId)
                                .eq(SalesOrderDO::getPiId, o.getPiId()))
                        .stream().map(SalesOrderDO::getId).toList();
        return refundMapper.selectList(new LambdaQueryWrapper<CustomerRefundDO>()
                .in(CustomerRefundDO::getSoId, soIds)
                .eq(CustomerRefundDO::getRefundType, FinanceConstants.REFUND_AFTER_SALES)
                .eq(CustomerRefundDO::getStatus, FinanceConstants.RECORD_VALID)
                .isNull(CustomerRefundDO::getDeletedAt)
                .orderByAsc(CustomerRefundDO::getRefundDate)
                .orderByAsc(CustomerRefundDO::getId));
    }

    private List<RefundBriefVO> briefs(List<CustomerRefundDO> rows) {
        if (rows.isEmpty()) {
            return List.of();
        }
        Map<String, String> reasons = reasonNames();
        // 同一 PI 下可能有取消重转前的旧订单，写出退款单所在订单号，页面上不是本单的标出来
        Map<Long, String> soNos = orderMapper.selectList(new LambdaQueryWrapper<SalesOrderDO>()
                        .select(SalesOrderDO::getId, SalesOrderDO::getSoNo)
                        .in(SalesOrderDO::getId, rows.stream().map(CustomerRefundDO::getSoId).distinct().toList()))
                .stream().filter(x -> x.getSoNo() != null)
                .collect(Collectors.toMap(SalesOrderDO::getId, SalesOrderDO::getSoNo, (a, b) -> a));
        return rows.stream().map(f -> {
            RefundBriefVO b = new RefundBriefVO();
            b.setId(f.getId());
            b.setNo(f.getRefundNo());
            b.setSoNo(soNos.get(f.getSoId()));
            b.setAmount(f.getAmount());
            b.setDate(f.getRefundDate());
            b.setReasonName(reasons.getOrDefault(f.getReason(), f.getReason()));
            b.setRequestId(f.getRefundRequestId());
            return b;
        }).toList();
    }

    private RefundableVO refundableOf(SalesOrderDO o, ReceiptPosition.Position pos) {
        return refundableOf(o, pos, afterSalesRefunds(o));
    }

    private RefundableVO refundableOf(SalesOrderDO o, ReceiptPosition.Position pos, List<CustomerRefundDO> refunds) {
        // 抵了部分取消的退款已从净到账与订单合计里扣掉，不再占用可退额度
        BigDecimal refunded = refunds.stream().map(com.zhul.erp.modules.sales.support.RefundOffsets::left).reduce(BigDecimal.ZERO, BigDecimal::add);
        // 可退的是货款：不含多收与代收
        BigDecimal goodsReceived = pos.netReceived().min(pos.goods()).max(BigDecimal.ZERO);
        BigDecimal gross = pos.receipts().stream().map(x -> nz(x.getAmount())).reduce(BigDecimal.ZERO, BigDecimal::add);
        // 按到账汇率加权（不用已舍入的人民币反算，避免 7.150005 这类尾差）
        BigDecimal grossCny = pos.receipts().stream().map(x -> nz(x.getAmount()).multiply(nz(x.getExchangeRate())))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal average = gross.signum() > 0 ? grossCny.divide(gross, 6, RoundingMode.HALF_UP) : nz(o.getExchangeRate());
        RefundableVO vo = new RefundableVO();
        vo.setSoId(o.getId());
        vo.setSoNo(o.getSoNo());
        vo.setCurrencyCode(o.getCurrencyCode());
        vo.setReceived(goodsReceived);
        vo.setDefaultBankAccountId(defaultAccount(pos.receipts()));
        vo.setRefunded(refunded);
        vo.setRefundable(goodsReceived.subtract(refunded).max(BigDecimal.ZERO));
        vo.setAverageRate(average);
        vo.setCreditRate(pos.cashRate());
        vo.setHasPlatformReceipt(pos.hasOnline());
        return vo;
    }

    /**
     * 只有销售订单菜单（没有退款管理菜单）的人从订单详情查看退款时，订单须在自己的数据范围内（audit BUS-002）；
     * 退款管理菜单按财务授权查看本租户全部退款
     */
    private void requireSalesScope(Long soId) {
        if (perm.canAccessMenu("/finance/refunds")) {
            return;
        }
        SalesOrderDO o = soId == null ? null : orderMapper.selectById(soId);
        if (o == null || o.getDeletedAt() != null || !Objects.equals(o.getTenantId(), PiStore.tenantId())
                || !dataScopeResolver.current().canSee(o.getOwnerId())) {
            throw new BizException("销售订单不存在");
        }
    }

    /** 订单还能退的货款（不含多收） */
    BigDecimal refundableAmount(SalesOrderDO o, ReceiptPosition.Position pos) {
        return refundableOf(o, pos).getRefundable();
    }

    /** 执行退款申请前锁住 PI 与订单 */
    void lockReceiptOwner(Long soId) {
        lockPiOf(soId);
        orderMapper.selectOne(new LambdaQueryWrapper<SalesOrderDO>().eq(SalesOrderDO::getId, soId).last("FOR UPDATE"));
    }

    /** 锁顺序 PI → 订单，与部分取消、取消订单一致 */
    private void lockPiOf(Long soId) {
        SalesOrderDO o = soId == null ? null : orderMapper.selectById(soId);
        if (o != null && Objects.equals(o.getSource(), SalesConstants.SO_FROM_PI)) {
            piMapper.lockById(o.getPiId());
        }
    }

    /** 退款的已抵金额变化后重算 PI 或订单的收款状态 */
    private void refreshReceipts(Long soId) {
        SalesOrderDO o = orderMapper.selectById(soId);
        if (Objects.equals(o.getSource(), SalesConstants.SO_FROM_PI)) {
            piSummary.refresh(piMapper.selectById(o.getPiId()));
        } else {
            piSummary.refreshOrder(o);
        }
    }

    /** 重新执行已取消过型号的退款申请：型号不再取消，只把新退款单抵回去（调用方已锁 PI 与订单） */
    void reoffset(Long soId, Long refundId, BigDecimal amount) {
        refundOffsets.apply(soId, List.of(refundId), amount);
        refreshReceipts(soId);
    }

    private SalesOrderDO requireOrder(Long soId, boolean lock) {
        SalesOrderDO o = orderMapper.selectOne(new LambdaQueryWrapper<SalesOrderDO>()
                .eq(SalesOrderDO::getId, soId)
                .eq(SalesOrderDO::getTenantId, PiStore.tenantId())
                .isNull(SalesOrderDO::getDeletedAt)
                .last(lock ? "FOR UPDATE" : "LIMIT 1"));
        if (o == null) {
            throw new BizException("销售订单不存在");
        }
        if (o.getStatus() != SalesConstants.SO_ACTIVE) {
            throw new BizException("订单已取消，不能登记退款");
        }
        return o;
    }

    private CustomerRefundDO require(Long id) {
        CustomerRefundDO f = refundMapper.selectById(id);
        if (f == null || f.getDeletedAt() != null || !Objects.equals(f.getTenantId(), PiStore.tenantId())) {
            throw new BizException("退款单不存在");
        }
        return f;
    }

    private LambdaQueryWrapper<CustomerRefundDO> filter(RefundQuery q) {
        LambdaQueryWrapper<CustomerRefundDO> w = new LambdaQueryWrapper<CustomerRefundDO>()
                .eq(CustomerRefundDO::getTenantId, PiStore.tenantId())
                .isNull(CustomerRefundDO::getDeletedAt);
        if (!Boolean.TRUE.equals(q.getShowVoid())) {
            w.eq(CustomerRefundDO::getStatus, FinanceConstants.RECORD_VALID);
        }
        if (q.getRefundType() != null) {
            w.eq(CustomerRefundDO::getRefundType, q.getRefundType());
        }
        if (q.getMethod() != null) {
            w.eq(CustomerRefundDO::getMethod, q.getMethod());
        }
        if (StringUtils.hasText(q.getReason())) {
            w.eq(CustomerRefundDO::getReason, q.getReason());
        }
        if (q.getSoId() != null) {
            w.eq(CustomerRefundDO::getSoId, q.getSoId());
        }
        if (q.getDateFrom() != null) {
            w.ge(CustomerRefundDO::getRefundDate, q.getDateFrom());
        }
        if (q.getDateTo() != null) {
            w.le(CustomerRefundDO::getRefundDate, q.getDateTo());
        }
        if (StringUtils.hasText(q.getKeyword())) {
            String k = q.getKeyword().trim();
            w.and(x -> x.like(CustomerRefundDO::getRefundNo, k)
                    .or().apply("so_id IN (SELECT s.id FROM sales_order s WHERE s.so_no LIKE CONCAT('%', {0}, '%'))", k)
                    .or().apply("customer_id IN (SELECT c.id FROM customer c WHERE c.name LIKE CONCAT('%', {0}, '%'))", k));
        }
        return w;
    }

    private List<RefundVO> toVos(List<CustomerRefundDO> rows) {
        if (rows.isEmpty()) {
            return List.of();
        }
        List<Long> soIds = rows.stream().map(CustomerRefundDO::getSoId).filter(Objects::nonNull).distinct().toList();
        Map<Long, SalesOrderDO> orders = soIds.isEmpty() ? Map.of() : orderMapper.selectBatchIds(soIds).stream()
                .collect(Collectors.toMap(SalesOrderDO::getId, x -> x));
        List<Long> customerIds = rows.stream()
                .map(f -> f.getCustomerId() != null ? f.getCustomerId()
                        : orders.containsKey(f.getSoId()) ? orders.get(f.getSoId()).getCustomerId() : null)
                .filter(Objects::nonNull).distinct().toList();
        Map<Long, CustomerDO> customers = lookups.customers(customerIds);
        Map<Long, List<AttachmentVO>> files = attachments.list(AttachmentService.REFUND, rows.stream().map(CustomerRefundDO::getId).toList());
        Map<String, String> reasons = reasonNames();
        List<Long> asIds = rows.stream().map(CustomerRefundDO::getAfterSalesId).filter(Objects::nonNull).distinct().toList();
        Map<Long, String> asNos = asIds.isEmpty() ? Map.of() : afterSalesMapper.selectBatchIds(asIds).stream()
                .collect(Collectors.toMap(com.zhul.erp.modules.aftersales.entity.AfterSalesDO::getId,
                        com.zhul.erp.modules.aftersales.entity.AfterSalesDO::getAsNo));
        List<Long> rqIds = rows.stream().map(CustomerRefundDO::getRefundRequestId).filter(Objects::nonNull).distinct().toList();
        Map<Long, String> rqNos = rqIds.isEmpty() ? Map.of() : requestMapper.selectBatchIds(rqIds).stream()
                .collect(Collectors.toMap(RefundRequestDO::getId, RefundRequestDO::getRequestNo));
        List<RefundVO> out = new ArrayList<>(rows.size());
        for (CustomerRefundDO f : rows) {
            SalesOrderDO o = f.getSoId() == null ? null : orders.get(f.getSoId());
            Long customerId = f.getCustomerId() != null ? f.getCustomerId() : o == null ? null : o.getCustomerId();
            RefundVO vo = new RefundVO();
            vo.setMigrated(MigratedGuard.isMigrated(f.getMigrated()));
            vo.setId(f.getId());
            vo.setRefundNo(f.getRefundNo());
            vo.setRefundType(f.getRefundType());
            vo.setSoId(f.getSoId());
            vo.setSoNo(o == null ? null : o.getSoNo());
            vo.setAfterSalesId(f.getAfterSalesId());
            vo.setAsNo(f.getAfterSalesId() == null ? null : asNos.get(f.getAfterSalesId()));
            vo.setRefundRequestId(f.getRefundRequestId());
            vo.setRequestNo(f.getRefundRequestId() == null ? null : rqNos.get(f.getRefundRequestId()));
            vo.setCustomerId(customerId);
            vo.setCustomerName(customerId == null ? null : InquiryLookups.customerName(customers.get(customerId)));
            vo.setBusinessUnitId(f.getBusinessUnitId());
            vo.setRefundDate(f.getRefundDate());
            vo.setReason(f.getReason());
            vo.setReasonName(f.getRefundType() == FinanceConstants.REFUND_CREDIT_WITHDRAW ? "余额转给客户"
                    : reasons.getOrDefault(f.getReason(), f.getReason()));
            vo.setCurrencyCode(f.getCurrencyCode());
            vo.setAmount(f.getAmount());
            vo.setExchangeRate(f.getExchangeRate());
            vo.setAmountCny(f.getAmountCny());
            vo.setCancelOffsetAmount(com.zhul.erp.modules.sales.support.RefundOffsets.offset(f));
            vo.setMethod(f.getMethod());
            String methodName = FinanceConstants.REFUND_METHOD_NAMES.get(f.getMethod());
            if (f.getMethod() == FinanceConstants.REFUND_OTHER && StringUtils.hasText(f.getMethodName())) {
                methodName = f.getMethodName();
            } else if (f.getMethod() == FinanceConstants.REFUND_PLATFORM && StringUtils.hasText(f.getMethodName())) {
                // 多收原路退回时记了平台名称
                methodName = methodName + "（" + f.getMethodName() + "）";
            }
            vo.setMethodName(methodName);
            vo.setPayeeAccount(f.getPayeeAccount());
            vo.setBankAccountId(f.getBankAccountId());
            vo.setRemark(f.getRemark());
            vo.setStatus(f.getStatus());
            vo.setVoidReason(f.getVoidReason());
            vo.setAttachments(PayableQueryService.refs(files.getOrDefault(f.getId(), List.of())));
            vo.setCreateTime(f.getCreateTime());
            vo.setCreateBy(f.getCreateBy());
            vo.setUpdateTime(f.getUpdateTime());
            vo.setUpdateBy(f.getUpdateBy());
            out.add(vo);
        }
        return out;
    }

    private static BigDecimal nz(BigDecimal v) {
        return v == null ? BigDecimal.ZERO : v;
    }
}
