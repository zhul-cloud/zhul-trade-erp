package com.zhul.erp.modules.sales.controller;

import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.common.result.Result;
import com.zhul.erp.modules.sales.dto.CancelOrderRequest;
import com.zhul.erp.modules.sales.dto.ChainVO;
import com.zhul.erp.modules.sales.dto.ConvertOrderRequest;
import com.zhul.erp.modules.sales.dto.CreateOrderRequest;
import com.zhul.erp.modules.sales.dto.OrderAttachmentsRequest;
import com.zhul.erp.modules.sales.dto.OrderItemsRequest;
import com.zhul.erp.modules.sales.dto.OrderRemarkRequest;
import com.zhul.erp.modules.sales.dto.SalesDateRequest;
import com.zhul.erp.modules.sales.dto.PaymentDueDateRequest;
import com.zhul.erp.modules.sales.dto.SalesOrderListVO;
import com.zhul.erp.modules.sales.dto.SalesOrderPageQuery;
import com.zhul.erp.modules.sales.dto.SalesOrderVO;
import com.zhul.erp.modules.sales.service.SalesOrderService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 销售订单：转订单在 PI 菜单下操作；列表、详情与取消需要「销售订单」菜单；来源 / 去向链路按起点单据的菜单放行 */
@RestController
@RequestMapping("/api/v1/sales")
@RequiredArgsConstructor
public class SalesOrderController {

    /** 订单详情里补传、删除附件与修改备注 */
    private static final String EDIT_ATTACHMENT = "@perm.canAccessMenu('/sales/orders') and @perm.has('sales:order:attachment')";
    private static final String DELETE = "@perm.canAccessMenu('/sales/orders') and @perm.has('sales:order:delete')";

    private final SalesOrderService service;

    @PostMapping("/pis/{piId}/convert")
    @PreAuthorize("@perm.canAccessMenu('/sales/pi')")
    public Result<SalesOrderVO> convert(@PathVariable Long piId, @Valid @RequestBody(required = false) ConvertOrderRequest req) {
        return Result.ok(service.convert(piId, req));
    }

    @PostMapping("/orders")
    @PreAuthorize("@perm.canAccessMenu('/sales/orders') and @perm.has('sales:order:create')")
    public Result<SalesOrderVO> create(@Valid @RequestBody CreateOrderRequest req) {
        return Result.ok(service.create(req));
    }

    @PutMapping("/orders/{id}/items")
    @PreAuthorize("@perm.canAccessMenu('/sales/orders') and @perm.has('sales:order:create')")
    public Result<SalesOrderVO> editManual(@PathVariable Long id, @Valid @RequestBody com.zhul.erp.modules.sales.dto.EditOrderRequest req) {
        return Result.ok(service.editManual(id, req));
    }

    @PostMapping("/orders/{id}/notify-purchase")
    @PreAuthorize("@perm.canAccessMenu('/sales/orders') and @perm.has('sales:order:create')")
    public Result<SalesOrderVO> notifyPurchase(@PathVariable Long id,
                                               @Valid @RequestBody com.zhul.erp.modules.sales.dto.NotifyPurchaseRequest req) {
        return Result.ok(service.notifyPurchase(id, req.getReason()));
    }

    @PostMapping("/orders/{id}/sales-date")
    @PreAuthorize("@perm.canAccessMenu('/sales/orders')")
    public Result<SalesOrderVO> salesDate(@PathVariable Long id, @Valid @RequestBody SalesDateRequest req) {
        return Result.ok(service.updateSalesDate(id, req.getSalesDate()));
    }

    @PostMapping("/orders/{id}/payment-due-date")
    @PreAuthorize("@perm.canAccessMenu('/sales/orders')")
    public Result<SalesOrderVO> paymentDueDate(@PathVariable Long id, @RequestBody PaymentDueDateRequest req) {
        return Result.ok(service.updatePaymentDueDate(id, req.getPaymentDueDate()));
    }

    @PostMapping("/orders/{id}/progress")
    @PreAuthorize("@perm.canAccessMenu('/sales/orders') and @perm.has('sales:order:progress')")
    public Result<SalesOrderVO> progress(@PathVariable Long id, @Valid @RequestBody OrderItemsRequest req) {
        return Result.ok(service.updateProgress(id, req));
    }

    @PostMapping("/orders/{id}/purchaser")
    @PreAuthorize("@perm.canAccessMenu('/sales/orders')")
    public Result<SalesOrderVO> purchaser(@PathVariable Long id, @Valid @RequestBody OrderItemsRequest req) {
        return Result.ok(service.updatePurchaser(id, req));
    }

    @PostMapping("/orders/{id}/stock-type")
    @PreAuthorize("@perm.canAccessMenu('/sales/orders')")
    public Result<SalesOrderVO> stockType(@PathVariable Long id, @Valid @RequestBody OrderItemsRequest req) {
        return Result.ok(service.updateStockType(id, req));
    }

    /** 写或清空型号备注（openspec item-remark），权限同修改采购员、现货 / 期货 */
    @PutMapping("/orders/{id}/items/{itemId}/remark")
    @PreAuthorize("@perm.canAccessMenu('/sales/orders')")
    public Result<com.zhul.erp.modules.sales.dto.ItemRemarkVO> saveItemRemark(@PathVariable Long id, @PathVariable Long itemId,
            @Valid @RequestBody com.zhul.erp.modules.sales.dto.ItemRemarkRequest req) {
        return Result.ok(service.saveItemRemark(id, itemId, req.getRemark()));
    }

    @PostMapping("/orders/{id}/complete")
    @PreAuthorize("@perm.canAccessMenu('/sales/orders')")
    public Result<SalesOrderVO> complete(@PathVariable Long id) {
        return Result.ok(service.complete(id));
    }

    @PostMapping("/orders/page")
    @PreAuthorize("@perm.canAccessMenu('/sales/orders')")
    public Result<PageResult<SalesOrderListVO>> page(@RequestBody SalesOrderPageQuery query) {
        return Result.ok(service.page(query));
    }

    /** 新建销售订单「按 PI 创建」：与在 PI 上转订单同样需要 PI 菜单 */
    @GetMapping("/orders/candidates/pis")
    @PreAuthorize("@perm.canAccessMenu('/sales/pi')")
    public Result<java.util.List<com.zhul.erp.modules.sales.dto.OrderCandidatePiVO>> candidatePis(@RequestParam(required = false) String keyword) {
        return Result.ok(service.candidatePis(keyword));
    }

    @GetMapping("/orders/stats")
    @PreAuthorize("@perm.canAccessMenu('/sales/orders')")
    public Result<com.zhul.erp.modules.sales.dto.SalesOrderStatsVO> stats() {
        return Result.ok(service.stats());
    }

    /** 「再下一单」：按原订单预填新建手动订单（权限同手动创建订单） */
    @GetMapping("/orders/{id}/reorder")
    @PreAuthorize("@perm.canAccessMenu('/sales/orders') and @perm.has('sales:order:create')")
    public Result<com.zhul.erp.modules.sales.dto.ReorderDraftVO> reorder(@PathVariable Long id) {
        return Result.ok(service.reorderDraft(id));
    }

    @GetMapping("/orders/{id}")
    @PreAuthorize("@perm.canAccessMenu('/sales/orders') or @perm.canAccessMenu('/sales/pi')")
    public Result<SalesOrderVO> detail(@PathVariable Long id) {
        return Result.ok(service.detail(id));
    }

    /** 列表「查看」弹窗：分页列出订单全部型号 */
    @GetMapping("/orders/{id}/models")
    @PreAuthorize("@perm.canAccessMenu('/sales/orders') or @perm.canAccessMenu('/sales/pi')")
    public Result<PageResult<com.zhul.erp.modules.sales.dto.SalesOrderModelVO>> models(@PathVariable Long id,
            @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "20") int pageSize) {
        return Result.ok(service.models(id, page, pageSize));
    }

    @PostMapping("/orders/{id}/attachments")
    @PreAuthorize(EDIT_ATTACHMENT)
    public Result<SalesOrderVO> addAttachments(@PathVariable Long id, @Valid @RequestBody OrderAttachmentsRequest req) {
        return Result.ok(service.addAttachments(id, req.getAttachmentIds()));
    }

    @DeleteMapping("/orders/{id}/attachments/{attachmentId}")
    @PreAuthorize(EDIT_ATTACHMENT)
    public Result<SalesOrderVO> removeAttachment(@PathVariable Long id, @PathVariable Long attachmentId) {
        return Result.ok(service.removeAttachment(id, attachmentId));
    }

    @PostMapping("/orders/{id}/fee-orders")
    @PreAuthorize("@perm.canAccessMenu('/sales/orders') and @perm.has('sales:order:create')")
    public Result<SalesOrderVO> createFeeOrder(@PathVariable Long id,
                                               @Valid @RequestBody com.zhul.erp.modules.sales.dto.CreateFeeOrderRequest req) {
        return Result.ok(service.createFeeOrder(id, req));
    }

    @PutMapping("/orders/{id}/fees")
    @PreAuthorize("@perm.canAccessMenu('/sales/orders') and @perm.has('sales:order:fee-edit')")
    public Result<SalesOrderVO> updateFees(@PathVariable Long id,
                                          @Valid @RequestBody com.zhul.erp.modules.sales.dto.UpdateOrderFeesRequest req) {
        return Result.ok(service.updateFees(id, req));
    }

    @PostMapping("/orders/{id}/remark")
    @PreAuthorize(EDIT_ATTACHMENT)
    public Result<SalesOrderVO> remark(@PathVariable Long id, @Valid @RequestBody OrderRemarkRequest req) {
        return Result.ok(service.updateRemark(id, req.getRemark()));
    }

    @PostMapping("/orders/{id}/cancel")
    @PreAuthorize("@perm.canAccessMenu('/sales/orders')")
    public Result<SalesOrderVO> cancel(@PathVariable Long id, @Valid @RequestBody CancelOrderRequest req) {
        return Result.ok(service.cancel(id, req.getReason()));
    }

    @GetMapping("/orders/{id}/delete-check")
    @PreAuthorize(DELETE)
    public Result<com.zhul.erp.modules.sales.dto.DeleteCheckVO> deleteCheck(@PathVariable Long id) {
        return Result.ok(service.deleteCheck(id));
    }

    @PostMapping("/orders/{id}/delete")
    @PreAuthorize(DELETE)
    public Result<Void> delete(@PathVariable Long id, @Valid @RequestBody com.zhul.erp.modules.sales.dto.DeleteOrderRequest req) {
        service.delete(id, req.getReason());
        return Result.ok();
    }

    @GetMapping("/orders/partial-cancel-reasons")
    @PreAuthorize("@perm.canAccessMenu('/sales/orders')")
    public Result<java.util.Map<String, String>> partialCancelReasons() {
        return Result.ok(service.partialCancelReasons());
    }

    @PostMapping("/orders/{id}/partial-cancel/preview")
    @PreAuthorize("@perm.canAccessMenu('/sales/orders')")
    public Result<com.zhul.erp.modules.sales.dto.PartialCancelPreviewVO> partialCancelPreview(@PathVariable Long id,
            @Valid @RequestBody com.zhul.erp.modules.sales.dto.PartialCancelRequest req) {
        return Result.ok(service.partialCancelPreview(id, req));
    }

    @PostMapping("/orders/{id}/partial-cancel")
    @PreAuthorize("@perm.canAccessMenu('/sales/orders')")
    public Result<SalesOrderVO> partialCancel(@PathVariable Long id,
            @Valid @RequestBody com.zhul.erp.modules.sales.dto.PartialCancelRequest req) {
        return Result.ok(service.partialCancel(id, req));
    }

    @GetMapping("/chain")
    @PreAuthorize("@perm.canAccessMenu('/inquiry/customer-inquiries') or @perm.canAccessMenu('/quotation/quotations')"
            + " or @perm.canAccessMenu('/sales/pi') or @perm.canAccessMenu('/sales/orders')")
    public Result<ChainVO> chain(@RequestParam String type, @RequestParam Long id) {
        return Result.ok(service.chain(type, id));
    }
}
