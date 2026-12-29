package com.zhul.erp.modules.attachment.service;

import com.zhul.erp.modules.listing.constants.ListingConstants;
import com.zhul.erp.modules.listing.entity.ListingSheetDO;
import com.zhul.erp.modules.listing.entity.ListingTaskDO;
import com.zhul.erp.modules.listing.repository.ListingSheetMapper;
import com.zhul.erp.modules.listing.repository.ListingTaskMapper;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.framework.security.DataScope;
import com.zhul.erp.framework.security.DataScopeResolver;
import com.zhul.erp.framework.security.PermissionChecker;
import com.zhul.erp.modules.aftersales.entity.AfterSalesDO;
import com.zhul.erp.modules.aftersales.entity.AfterSalesLogDO;
import com.zhul.erp.modules.aftersales.entity.ReturnReceiptDO;
import com.zhul.erp.modules.aftersales.entity.SalesReturnDO;
import com.zhul.erp.modules.aftersales.repository.AfterSalesLogMapper;
import com.zhul.erp.modules.aftersales.repository.AfterSalesMapper;
import com.zhul.erp.modules.aftersales.repository.ReturnReceiptMapper;
import com.zhul.erp.modules.aftersales.repository.SalesReturnMapper;
import com.zhul.erp.modules.attachment.entity.BizAttachmentDO;
import com.zhul.erp.modules.finance.entity.CustomerCreditEntryDO;
import com.zhul.erp.modules.finance.constants.FinanceConstants;
import com.zhul.erp.modules.finance.entity.CustomerRefundDO;
import com.zhul.erp.modules.finance.entity.ExpenseDO;
import com.zhul.erp.modules.finance.entity.ReimbursementDO;
import com.zhul.erp.modules.finance.entity.RefundRequestDO;
import com.zhul.erp.modules.finance.repository.CustomerCreditEntryMapper;
import com.zhul.erp.modules.finance.repository.CustomerRefundMapper;
import com.zhul.erp.modules.finance.repository.ExpenseMapper;
import com.zhul.erp.modules.finance.repository.ReimbursementMapper;
import com.zhul.erp.modules.finance.repository.RefundRequestMapper;
import com.zhul.erp.modules.finance.service.PaymentService;
import com.zhul.erp.modules.inquiry.customerinquiry.entity.CustomerInquiryDO;
import com.zhul.erp.modules.inquiry.customerinquiry.repository.CustomerInquiryMapper;
import com.zhul.erp.modules.inquiry.item.entity.InquiryItemDO;
import com.zhul.erp.modules.inquiry.item.repository.InquiryItemMapper;
import com.zhul.erp.modules.inquiry.sourcing.entity.SourcingTaskAssigneeDO;
import com.zhul.erp.modules.inquiry.sourcing.repository.SourcingTaskAssigneeMapper;
import com.zhul.erp.modules.inquiry.support.CurrentUserResolver;
import com.zhul.erp.modules.logistics.entity.CourierWaybillDO;
import com.zhul.erp.modules.logistics.entity.LogisticsShipmentDO;
import com.zhul.erp.modules.logistics.entity.OutboundOrderDO;
import com.zhul.erp.modules.logistics.repository.CourierWaybillMapper;
import com.zhul.erp.modules.logistics.repository.LogisticsShipmentMapper;
import com.zhul.erp.modules.logistics.repository.OutboundOrderMapper;
import com.zhul.erp.modules.masterdata.entity.CustomerDO;
import com.zhul.erp.modules.masterdata.repository.CustomerMapper;
import com.zhul.erp.modules.purchase.entity.PurchaseOrderDO;
import com.zhul.erp.modules.purchase.purchasereturn.entity.PurchaseReturnDO;
import com.zhul.erp.modules.purchase.purchasereturn.repository.PurchaseReturnMapper;
import com.zhul.erp.modules.purchase.repository.PurchaseOrderMapper;
import com.zhul.erp.modules.quotation.entity.QuotationDO;
import com.zhul.erp.modules.quotation.repository.QuotationMapper;
import com.zhul.erp.modules.sales.entity.PaymentReceiptDO;
import com.zhul.erp.modules.sales.entity.ProformaInvoiceDO;
import com.zhul.erp.modules.sales.entity.SalesOrderDO;
import com.zhul.erp.modules.sales.repository.PaymentReceiptMapper;
import com.zhul.erp.modules.sales.repository.ProformaInvoiceMapper;
import com.zhul.erp.modules.sales.repository.SalesOrderMapper;
import com.zhul.erp.modules.warehouse.entity.PurchaseReceiptDO;
import com.zhul.erp.modules.warehouse.entity.SupplierShipmentDO;
import com.zhul.erp.modules.warehouse.repository.PurchaseReceiptMapper;
import com.zhul.erp.modules.warehouse.repository.SupplierShipmentMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.Objects;

/**
 * 附件跟随所属单据的数据范围（audit SEC-005）：签发访问链接前，按附件类型检查当前用户能否看到所属单据。
 * 规则与各模块单据详情一致；仓库、财务付款等不按负责人限制的模块，租户校验已足够。
 * 每种附件类型都要在这里明确归类，新增类型没有归类时一律拒绝，不能默认放行。
 */
@Component
@RequiredArgsConstructor
public class AttachmentOwnerScope {

    private final DataScopeResolver dataScopeResolver;
    private final CurrentUserResolver currentUser;
    private final PermissionChecker perm;
    private final SalesOrderMapper salesOrderMapper;
    private final AfterSalesMapper afterSalesMapper;
    private final AfterSalesLogMapper afterSalesLogMapper;
    private final CustomerRefundMapper refundMapper;
    private final CustomerCreditEntryMapper creditEntryMapper;
    private final CustomerMapper customerMapper;
    private final PurchaseOrderMapper purchaseOrderMapper;
    private final SupplierShipmentMapper shipmentMapper;
    private final PurchaseReceiptMapper receiptMapper;
    private final OutboundOrderMapper outboundMapper;
    private final PaymentReceiptMapper paymentReceiptMapper;
    private final ProformaInvoiceMapper piMapper;
    private final SalesReturnMapper salesReturnMapper;
    private final ReturnReceiptMapper returnReceiptMapper;
    private final PurchaseReturnMapper purchaseReturnMapper;
    private final RefundRequestMapper refundRequestMapper;
    private final LogisticsShipmentMapper logisticsShipmentMapper;
    private final PaymentService paymentService;
    private final ReimbursementMapper reimbursementMapper;
    private final ExpenseMapper expenseMapper;
    private final com.zhul.erp.modules.finance.repository.PaySheetMapper paySheetMapper;
    private final com.zhul.erp.modules.finance.service.PayrollScope payrollScope;
    private final CourierWaybillMapper waybillMapper;
    private final QuotationMapper quotationMapper;
    private final CustomerInquiryMapper inquiryMapper;
    private final InquiryItemMapper inquiryItemMapper;
    private final SourcingTaskAssigneeMapper taskAssigneeMapper;
    private final com.zhul.erp.modules.delivery.repository.CustomerDocExportMapper customerDocExportMapper;

    private final com.zhul.erp.modules.crm.chat.repository.ChatUploadMapper chatUploadMapper;
    private final ListingTaskMapper listingTaskMapper;
    private final ListingSheetMapper listingSheetMapper;

    public boolean canSee(BizAttachmentDO a) {
        if (a.getOwnerId() == null || a.getOwnerId() == 0) {
            // 还没挂到单据上（owner_id = 0）的附件只有上传人能看
            Long me = currentUser.resolve();
            return me != null && Objects.equals(a.getUploadedBy(), me);
        }
        Long id = a.getOwnerId();
        return switch (a.getOwnerType()) {
            case AttachmentService.SALES_ORDER -> orderVisible(salesOrderMapper.selectById(id));
            // 交付跟进导出的客户清单：按导出记录所属订单的负责人（openspec sales-shipping-workbench）
            case AttachmentService.CUSTOMER_DOC -> orderVisible(orderOfExport(customerDocExportMapper.selectById(id)));
            // 报价单、PI、询盘单：与各自详情一致，按负责人的数据范围（openspec quote-pi-inquiry-docs）
            case AttachmentService.QUOTATION -> quotationVisible(quotationMapper.selectById(id));
            case AttachmentService.PI -> piVisible(piMapper.selectById(id));
            case AttachmentService.CUSTOMER_INQUIRY -> inquiryVisible(inquiryMapper.selectById(id));
            // 型号实物图：能看到询盘的人，或这个型号询价任务的处理人（openspec feedback-1223-flow）
            case AttachmentService.SOURCING_PHOTO -> itemPhotoVisible(inquiryItemMapper.selectById(id));
            // 聊天截图与导出文件：保存后能看客户的人都能看；没保存或已撤销的只有上传人能看（openspec chat-upload）
            case AttachmentService.CHAT_UPLOAD -> chatVisible(chatUploadMapper.selectById(id));
            // 工资表的凭证：按工资的事业部范围（spec finance/payroll「工资保密」）
            case AttachmentService.PAY_SHEET -> paySheetVisible(paySheetMapper.selectById(id));
            // 发品截图：能处理发品任务的都能看，执行人只看自己领取或提交过的；公司图片租户内可见（openspec listing-sheet）
            case AttachmentService.LISTING -> perm.has(ListingConstants.PERM_EDIT) || listingMine(id);
            case AttachmentService.LISTING_STORE -> true;
            case AttachmentService.AFTER_SALES -> afterSalesVisible(afterSalesMapper.selectById(id));
            case AttachmentService.AFTER_SALES_LOG -> anyMenu("/warehouse/returns", "/finance/refunds")
                    || afterSalesVisible(afterSalesOf(afterSalesLogMapper.selectById(id)));
            case AttachmentService.REFUND -> anyMenu("/finance/refunds", "/finance/credits", "/finance/receipts")
                    || refundVisible(refundMapper.selectById(id));
            case AttachmentService.CREDIT -> anyMenu("/finance/credits")
                    || customerVisible(creditCustomer(creditEntryMapper.selectById(id)));
            case AttachmentService.PO_INVOICE -> anyMenu("/finance/payables")
                    || purchaseVisible(purchaseOrderMapper.selectById(id));
            // 发货单与采购入库单的附件：采购与仓库菜单看全部，只有采购订单菜单时按采购订单的采购员
            case AttachmentService.SHIPMENT -> anyMenu("/purchase/shipments", "/warehouse/receipts")
                    || purchaseVisible(poOfShipment(shipmentMapper.selectById(id)));
            case AttachmentService.RECEIPT, AttachmentService.RECEIPT_DEFECT -> anyMenu("/warehouse/receipts", "/purchase/shipments")
                    || purchaseVisible(poOfReceipt(receiptMapper.selectById(id)));
            // 销售出库单的附件与打包照片：仓库看全部，业务员按销售订单负责人
            case AttachmentService.OUTBOUND, AttachmentService.PACKING -> anyMenu("/warehouse/outbounds")
                    || orderVisible(orderOfOutbound(outboundMapper.selectById(id)));
            // 收款单补充的附件：财务看全部，业务员按 PI 或订单的负责人，未认领的看不到
            case AttachmentService.PAYMENT_RECEIPT -> anyMenu("/finance/receipts")
                    || paymentReceiptVisible(paymentReceiptMapper.selectById(id));
            // 销售退货单：与详情一致，能看到它的售后单才能看
            case AttachmentService.SALES_RETURN ->
                    afterSalesVisible(afterSalesOfReturn(salesReturnMapper.selectById(id)));
            // 退货入库单：仓库看全部，业务员按销售退货单的售后单
            case AttachmentService.RETURN_RECEIPT -> anyMenu("/warehouse/returns")
                    || afterSalesVisible(afterSalesOfReceipt(returnReceiptMapper.selectById(id)));
            case AttachmentService.PURCHASE_RETURN -> purchaseReturnVisible(purchaseReturnMapper.selectById(id));
            // 其他出库单：内部单据，有其他出库菜单就能看
            case AttachmentService.OTHER_OUTBOUND -> anyMenu("/warehouse/other-outbounds");
            case AttachmentService.COST_ADJUST -> anyMenu("/finance/cost-adjustments");
            case AttachmentService.FUND_TRANSFER -> anyMenu("/finance/fund-transfers");
            case AttachmentService.FUND_RECONCILE -> anyMenu("/finance/fund-balances");
            // 退款申请：财务看全部，申请侧按订单负责人
            case AttachmentService.REFUND_REQUEST -> anyMenu("/finance/refunds")
                    || orderVisible(orderOfRequest(refundRequestMapper.selectById(id)));
            // 出运单面单与单据：与出运单详情一致，按出运单负责人
            case AttachmentService.LOGISTICS, AttachmentService.LOGISTICS_DOC ->
                    logisticsVisible(logisticsShipmentMapper.selectById(id));
            // 付款单：与详情一致，另含报销里的垫付凭证与运费账单的付款
            case AttachmentService.PAYMENT -> paymentService.attachmentVisible(id);
            // 报销单与待报销项的凭证：没有报销付款权限的只看本人申请 / 本人垫付的，与报销页一致
            case AttachmentService.REIMBURSE -> anyMenu("/finance/payments") || reimbursePayer()
                    || mine(reimbursementApplicant(reimbursementMapper.selectById(id)));
            case AttachmentService.EXPENSE -> anyMenu("/finance/expenses") || reimbursePayer()
                    || mine(expenseAdvanceUser(expenseMapper.selectById(id)));
            case AttachmentService.COURIER_PROOF -> reimbursePayer() || mine(waybillPayer(waybillMapper.selectById(id)));
            case AttachmentService.RETURN_PROOF -> reimbursePayer() || returnProofVisible(purchaseReturnMapper.selectById(id));
            // 以下单据不按负责人限制，详情只校验租户（附件服务已校验租户）；其他收入、应付、结汇只对财务菜单开放
            case AttachmentService.SHOOT, AttachmentService.NETWORK, AttachmentService.SOURCING_QUOTE,
                 AttachmentService.OTHER_INCOME, AttachmentService.PAYABLE, AttachmentService.FX_SETTLEMENT,
                 AttachmentService.FX_DIFFERENCE -> true;
            default -> false;
        };
    }

    private boolean listingMine(Long taskId) {
        ListingTaskDO t = listingTaskMapper.selectById(taskId);
        if (t == null) {
            return false;
        }
        ListingSheetDO sheet = listingSheetMapper.selectOne(new LambdaQueryWrapper<ListingSheetDO>()
                .eq(ListingSheetDO::getTaskId, taskId).isNull(ListingSheetDO::getDeletedAt));
        return mine(t.getSubmittedUserId()) || sheet != null && mine(sheet.getClaimedBy());
    }

    private boolean anyMenu(String... menus) {
        for (String m : menus) {
            if (perm.canAccessMenu(m)) {
                return true;
            }
        }
        return false;
    }

    private boolean paymentReceiptVisible(PaymentReceiptDO r) {
        if (r == null) {
            return false;
        }
        if (r.getSoId() != null) {
            return orderVisible(salesOrderMapper.selectById(r.getSoId()));
        }
        ProformaInvoiceDO pi = r.getPiId() == null ? null : piMapper.selectById(r.getPiId());
        return pi != null && dataScopeResolver.current().canSee(pi.getOwnerId());
    }

    private boolean quotationVisible(QuotationDO q) {
        return q != null && q.getDeletedAt() == null && dataScopeResolver.current().canSee(q.getOwnerId());
    }

    private boolean piVisible(ProformaInvoiceDO pi) {
        return pi != null && pi.getDeletedAt() == null && dataScopeResolver.current().canSee(pi.getOwnerId());
    }

    private boolean inquiryVisible(CustomerInquiryDO i) {
        return i != null && i.getDeletedAt() == null && dataScopeResolver.current().canSee(i.getOwnerId());
    }

    private boolean itemPhotoVisible(InquiryItemDO i) {
        if (i == null || i.getDeletedAt() != null) {
            return false;
        }
        Long me = currentUser.resolve();
        return inquiryVisible(inquiryMapper.selectById(i.getCustomerInquiryId()))
                || me != null && i.getSourcingTaskId() != null && taskAssigneeMapper.selectCount(new LambdaQueryWrapper<SourcingTaskAssigneeDO>()
                .eq(SourcingTaskAssigneeDO::getTaskId, i.getSourcingTaskId())
                .eq(SourcingTaskAssigneeDO::getAssigneeId, me)
                .eq(SourcingTaskAssigneeDO::getActive, 1)
                .isNull(SourcingTaskAssigneeDO::getDeletedAt)) > 0;
    }

    private boolean paySheetVisible(com.zhul.erp.modules.finance.entity.PaySheetDO s) {
        return s != null && payrollScope.current().sees(s.getBusinessUnitId());
    }

    private boolean orderVisible(SalesOrderDO o) {
        return o != null && dataScopeResolver.current().canSee(o.getOwnerId());
    }

    /** 与售后单详情一致：售后单负责人或关联订单负责人在数据范围内即可 */
    private boolean afterSalesVisible(AfterSalesDO s) {
        if (s == null) {
            return false;
        }
        DataScope scope = dataScopeResolver.current();
        if (scope.canSee(s.getOwnerId())) {
            return true;
        }
        SalesOrderDO o = s.getSoId() == null ? null : salesOrderMapper.selectById(s.getSoId());
        return o != null && scope.canSee(o.getOwnerId());
    }

    private AfterSalesDO afterSalesOf(AfterSalesLogDO log) {
        return log == null || log.getAfterSalesId() == null ? null : afterSalesMapper.selectById(log.getAfterSalesId());
    }

    private boolean reimbursePayer() {
        return perm.has(FinanceConstants.PERM_REIMBURSE_PAY);
    }

    private boolean mine(Long userId) {
        Long me = currentUser.resolve();
        return me != null && Objects.equals(userId, me);
    }

    private static Long reimbursementApplicant(ReimbursementDO r) {
        return r == null ? null : r.getApplicantId();
    }

    private static Long expenseAdvanceUser(ExpenseDO e) {
        return e == null ? null : e.getAdvanceUserId();
    }

    private static Long waybillPayer(CourierWaybillDO w) {
        return w == null ? null : w.getPayerId();
    }

    /** 采购退货的退货运费凭证：采购退货可见（负责人或采购订单的采购员在范围内），或本人垫付 */
    private boolean returnProofVisible(PurchaseReturnDO p) {
        return p != null && (mine(p.getPayerId()) || anyMenu("/purchase/returns") && purchaseReturnVisible(p));
    }

    private AfterSalesDO afterSalesOfReturn(SalesReturnDO r) {
        return r == null || r.getAfterSalesId() == null ? null : afterSalesMapper.selectById(r.getAfterSalesId());
    }

    private AfterSalesDO afterSalesOfReceipt(ReturnReceiptDO rr) {
        return rr == null || rr.getAfterSalesId() == null ? null : afterSalesMapper.selectById(rr.getAfterSalesId());
    }

    /** 采购退货：负责人或采购订单的采购员在数据范围内（audit SEC-022） */
    private boolean purchaseReturnVisible(PurchaseReturnDO p) {
        return p != null && (dataScopeResolver.current().canSee(p.getOwnerId())
                || p.getPoId() != null && purchaseVisible(purchaseOrderMapper.selectById(p.getPoId())));
    }

    private SalesOrderDO orderOfRequest(RefundRequestDO q) {
        return q == null || q.getSoId() == null ? null : salesOrderMapper.selectById(q.getSoId());
    }

    private boolean logisticsVisible(LogisticsShipmentDO sh) {
        return sh != null && dataScopeResolver.current().canSee(sh.getOwnerId());
    }

    private boolean refundVisible(CustomerRefundDO f) {
        if (f == null) {
            return false;
        }
        if (f.getSoId() != null) {
            return orderVisible(salesOrderMapper.selectById(f.getSoId()));
        }
        return customerVisible(f.getCustomerId() == null ? null : customerMapper.selectById(f.getCustomerId()));
    }

    private CustomerDO creditCustomer(CustomerCreditEntryDO e) {
        return e == null || e.getCustomerId() == null ? null : customerMapper.selectById(e.getCustomerId());
    }

    private boolean chatVisible(com.zhul.erp.modules.crm.chat.entity.ChatUploadDO u) {
        if (u == null || u.getDeletedAt() != null) {
            return false;
        }
        return u.getStatus() == com.zhul.erp.modules.crm.chat.constants.ChatConstants.STATUS_SAVED
                ? customerVisible(customerMapper.selectById(u.getCustomerId())) : mine(u.getUploaderId());
    }

    private boolean customerVisible(CustomerDO c) {
        return c != null && dataScopeResolver.current().canSee(c.getOwnerId());
    }

    private boolean purchaseVisible(PurchaseOrderDO p) {
        return p != null && dataScopeResolver.current().canSee(p.getPurchaserId());
    }

    private PurchaseOrderDO poOfShipment(SupplierShipmentDO s) {
        return s == null || s.getPoId() == null ? null : purchaseOrderMapper.selectById(s.getPoId());
    }

    private PurchaseOrderDO poOfReceipt(PurchaseReceiptDO r) {
        return r == null || r.getPoId() == null ? null : purchaseOrderMapper.selectById(r.getPoId());
    }

    private SalesOrderDO orderOfExport(com.zhul.erp.modules.delivery.entity.CustomerDocExportDO e) {
        return e == null || e.getDeletedAt() != null || e.getSoId() == null ? null : salesOrderMapper.selectById(e.getSoId());
    }

    private SalesOrderDO orderOfOutbound(OutboundOrderDO o) {
        return o == null || o.getSoId() == null ? null : salesOrderMapper.selectById(o.getSoId());
    }
}
