package com.zhul.erp.modules.sales.service;

import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.modules.sales.dto.ChainVO;
import com.zhul.erp.modules.sales.dto.SalesOrderListVO;
import com.zhul.erp.modules.sales.dto.SalesOrderPageQuery;
import com.zhul.erp.modules.sales.dto.SalesOrderVO;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** 销售订单（最小闭环）：由 PI 转成、不可修改只能取消；与报价单、询盘的成交联动在同一事务内 */
public interface SalesOrderService {

    SalesOrderVO convert(Long piId, com.zhul.erp.modules.sales.dto.ConvertOrderRequest req);

    /**
     * 修改订单（openspec sales-order-edit-before-payment）：已转订单的 PI 新版本发送时，在同一事务内按新版本同步订单，订单号不变。
     * 调用方已锁 PI 并检查过订单可以修改。
     */
    void syncFromPi(com.zhul.erp.modules.sales.entity.ProformaInvoiceDO pi, com.zhul.erp.modules.sales.entity.PiVersionDO v);

    /** 暂不采购的订单通知采购，记为「先采购后收款」 */
    SalesOrderVO notifyPurchase(Long id, String reason);

    SalesOrderVO create(com.zhul.erp.modules.sales.dto.CreateOrderRequest req);

    /** 修改未付款的手动订单：改价、改量、增删型号、改费用（openspec sales-order-edit-before-payment） */
    SalesOrderVO editManual(Long id, com.zhul.erp.modules.sales.dto.EditOrderRequest req);

    /** 在原订单上新建费用订单（只有费用行，不走采购与出运） */
    SalesOrderVO createFeeOrder(Long originalId, com.zhul.erp.modules.sales.dto.CreateFeeOrderRequest req);

    SalesOrderVO updateSalesDate(Long id, java.time.LocalDate salesDate);

    /** 修改或清空约定付款日（手动订单、费用订单） */
    SalesOrderVO updatePaymentDueDate(Long id, java.time.LocalDate paymentDueDate);

    /** 修改手动订单的费用（「修改订单费用」权限） */
    SalesOrderVO updateFees(Long id, com.zhul.erp.modules.sales.dto.UpdateOrderFeesRequest req);

    SalesOrderVO updateProgress(Long id, com.zhul.erp.modules.sales.dto.OrderItemsRequest req);

    SalesOrderVO updatePurchaser(Long id, com.zhul.erp.modules.sales.dto.OrderItemsRequest req);

    SalesOrderVO updateStockType(Long id, com.zhul.erp.modules.sales.dto.OrderItemsRequest req);

    /** 写或清空型号备注：有询盘的型号改询盘型号的备注，手动订单的型号改订单型号自己的（openspec item-remark） */
    com.zhul.erp.modules.sales.dto.ItemRemarkVO saveItemRemark(Long id, Long itemId, String remark);

    /** 客户已收货：订单置为已完成 */
    SalesOrderVO complete(Long id);

    /** 跟进记录确认客户已收货：条件不满足返回 false，不抛异常；订单已完成返回 true */
    boolean confirmReceivedByFollowup(Long id);

    com.zhul.erp.modules.sales.dto.SalesOrderStatsVO stats();

    /** 新建销售订单「按 PI 创建」的候选 PI */
    List<com.zhul.erp.modules.sales.dto.OrderCandidatePiVO> candidatePis(String keyword);

    SalesOrderVO cancel(Long id, String reason);

    /** 删除前检查关联单据（spec sales/sales-order「删除销售订单」） */
    com.zhul.erp.modules.sales.dto.DeleteCheckVO deleteCheck(Long id);

    /** 删除订单（软删除）；有挡住删除的单据时拒绝 */
    void delete(Long id, String reason);

    /** 部分取消的影响（只计算，不写库） */
    com.zhul.erp.modules.sales.dto.PartialCancelPreviewVO partialCancelPreview(Long id, com.zhul.erp.modules.sales.dto.PartialCancelRequest req);

    /** 按型号部分取消 */
    SalesOrderVO partialCancel(Long id, com.zhul.erp.modules.sales.dto.PartialCancelRequest req);

    /** 财务执行退款申请时在同一事务内取消型号，并用 req.refundIds 里的退款单抵扣 */
    void partialCancelForRefund(Long id, com.zhul.erp.modules.sales.dto.PartialCancelRequest req, Long refundRequestId);

    /** 部分取消原因（字典 partial_cancel_reason，启用的） */
    java.util.Map<String, String> partialCancelReasons();

    /** 补传附件（PI、合同、客户 PO 等） */
    SalesOrderVO addAttachments(Long id, java.util.List<Long> attachmentIds);

    /** 删除附件（软删除） */
    SalesOrderVO removeAttachment(Long id, Long attachmentId);

    SalesOrderVO updateRemark(Long id, String remark);

    SalesOrderVO detail(Long id);

    /** 「再下一单」：按原订单预填新建手动订单的内容（spec sales/sales-order「再下一单」） */
    com.zhul.erp.modules.sales.dto.ReorderDraftVO reorderDraft(Long id);

    /** 订单列表「查看」弹窗：按明细行顺序分页列出全部型号，数据范围与详情一致 */
    com.zhul.erp.common.result.PageResult<com.zhul.erp.modules.sales.dto.SalesOrderModelVO> models(Long id, int page, int pageSize);

    PageResult<SalesOrderListVO> page(SalesOrderPageQuery query);

    /** type：inquiry / quotation / pi / order */
    ChainVO chain(String type, Long id);

    /** 数据范围内有效订单在期间内的实收人民币（口径同订单列表顶部「本月实收」） */
    default BigDecimal receivedNetCny(LocalDate from, LocalDate to) {
        return receivedNetCny(from, to, null);
    }

    /** 同上，只算某个事业部的订单；businessUnitId 为空不限 */
    BigDecimal receivedNetCny(LocalDate from, LocalDate to, Integer businessUnitId);
}
