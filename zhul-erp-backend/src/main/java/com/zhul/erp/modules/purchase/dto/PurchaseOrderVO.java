package com.zhul.erp.modules.purchase.dto;

import com.zhul.erp.modules.masterdata.dto.PaymentTermDTO;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/** 采购订单详情 */
@Data
public class PurchaseOrderVO implements ShipFields {
    /** 下单后型号备注有更新、待采购核对的行数（openspec item-remark） */
    private Integer remarkAlerts;
    private Long id;
    private String poNo;
    private Integer status;
    private String statusName;
    private Long supplierId;
    /** 老供应商名称，或「淘宝 · 店铺名」 */
    private String supplierName;
    /** 采购对象为线上店铺：不显示合同，可以转为供应商 */
    private Boolean shop;
    private Integer channel;
    private String shopName;
    private Long purchaserId;
    private String purchaserName;
    private LocalDate orderDate;
    private LocalDateTime orderedAt;
    /** 预计发货日期 */
    private LocalDate expectedShipDate;
    /** 发货进度（已下单才有）：UNSHIPPED、PARTIAL、SHIPPED、RECEIVED */
    private String shipProgress;
    private String shipProgressName;
    /** 已发件数（每行不超过订购数）与总件数 */
    private Integer shippedQty;
    private Integer totalQty;
    /** 还有未发且已过预计发货日期的天数 */
    private Integer overdueDays;
    /** 在途发货单最早的预计到货日期 */
    private LocalDate earliestArrival;
    private LocalDateTime createTime;
    private String currencyCode;
    private BigDecimal exchangeRate;
    /** 开票：税点（百分点）、开票金额、开票成本（原币，计入合计） */
    private Boolean invoiceRequired;
    /** 付款方式（1-对公、2-对私） */
    private Integer payMethod;
    private BigDecimal taxPoint;
    /** 填写的开票金额；为空表示按货款合计 */
    private BigDecimal invoiceAmount;
    /** 实际用于计算的开票金额 */
    private BigDecimal invoiceAmountEffective;
    private BigDecimal invoiceCost;
    private LocalDate expectedInvoiceDate;
    private LocalDate invoicedDate;
    /** 0-不开票、1-待开票、2-已开票 */
    private Integer invoiceStatus;
    /** 待开票且过了预计开票日期的天数 */
    private Integer invoiceOverdueDays;
    private List<com.zhul.erp.modules.attachment.dto.AttachmentVO> invoiceFiles;
    private BigDecimal itemAmount;
    private BigDecimal feeAmount;
    private BigDecimal totalAmount;
    private BigDecimal totalAmountCny;
    private BigDecimal targetAmount;
    private BigDecimal bargainAmount;
    private BigDecimal bargainRate;
    private List<PaymentTermDTO> paymentTerms;
    private String paymentTermsText;
    private String contractNo;
    /** 表头备注 */
    private String remark;
    private BigDecimal contractAmount;
    /** 合同金额 − 合计（原币），合同金额为空时为空 */
    private BigDecimal contractDiff;
    private String cancelReason;
    private String cancelledByName;
    private LocalDateTime cancelledAt;
    /** 取消时是否退款（0-无付款或未选、1-会退款、2-不退款） */
    private Integer cancelRefund;
    /** 草稿或已下单时可改 */
    private Boolean editable;
    private List<Item> items;
    private List<Fee> fees;
    private List<Attachment> attachments;
    /** 来源销售订单的备注（只含有备注的，按订单编号排序），只在系统内显示 */
    private List<SalesRemark> salesRemarks;
    private List<Log> logs;
    /** 发货单（含作废的） */
    private List<ShipmentRef> shipments;
    /** 采购入库单（含冲销的） */
    private List<ReceiptRef> receipts;
    /** 有在途或已入库的发货单（不能取消） */
    private Boolean hasShipments;

    @Data
    public static class Item {
        /** 型号备注（openspec item-remark）；remarkAlert：下单后备注有更新、待采购核对 */
        private String itemRemark;
        private Boolean remarkAlert;
        private Long id;
        private Long requirementId;
        private Long soId;
        private String soNo;
        /** 来源销售订单行的现货 / 期货（1-现货、2-期货） */
        private Integer stockType;
        private String customerName;
        private String customerCountry;
        private String model;
        /** 描述（中文，来自采购需求） */
        private String description;
        /** 已下单：真实型号已更新为这个型号，本行未修改（与型号不同时才有值） */
        private String modelUpdatedTo;
        /** 关联的商品（候选或已建档）与是否候选商品（spec product/document-product-link「单据上的商品标记」） */
        private Long productId;
        private Boolean productCandidate;
        private String brand;
        private String category;
        private Integer quantity;
        /** 本行最多能改到的数量 = 需求可下单数量 + 本行数量 */
        private Integer maxQuantity;
        private BigDecimal unitPrice;
        private BigDecimal netPriceCny;
        private BigDecimal targetPrice;
        private BigDecimal amount;
        private BigDecimal bargainAmount;
        private BigDecimal bargainRate;
        /** 来源订单已取消 */
        private Boolean orderCancelled;
        /** 来源订单部分取消后减少的数量（累计；采购数量不自动改） */
        private Integer soReducedQuantity;
        /** 下单后取消的数量；quantity 为剩余数量 */
        private Integer cancelledQuantity;
        /** 已发数量（少发、退回的不算） */
        private Integer shippedQty;
        /** 合格入库数量（含折价接收） */
        private Integer receivedQty;
        /** 未发数量 = 订购 − 已发 */
        private Integer unshippedQty;
        /** 其中少发、还没在到货差异里处理的数量，不能在「取消未发货的型号」里取消 */
        private Integer pendingShortQty;
    }

    @Data
    public static class SalesRemark {
        private Long soId;
        private String soNo;
        private String customerName;
        private String remark;
    }

    @Data
    public static class Fee {
        private Long id;
        private String feeName;
        /** 费用类型编码；中文名 feeLabel 为空时退回 feeName */
        private String feeCode;
        private String feeLabel;
        /** 1-费用、2-优惠 */
        private Integer feeType;
        private BigDecimal amount;
    }

    @Data
    public static class Attachment {
        private Long id;
        private String fileName;
        private Long fileSize;
        private String contentType;
        private String uploadedByName;
        private LocalDateTime createTime;
    }

    @Data
    public static class Log {
        private String action;
        private String content;
        private String operatorName;
        private LocalDateTime createTime;
    }

    @Data
    public static class ShipmentRef {
        private Long id;
        private String sdNo;
        private LocalDate shipDate;
        private LocalDate expectedArrivalDate;
        private String carrier;
        private String trackingNo;
        private Integer totalQuantity;
        private Integer source;
        private String sourceName;
        private Integer status;
        private String statusName;
    }

    @Data
    public static class ReceiptRef {
        private Long id;
        private String grNo;
        private LocalDate receivedDate;
        private String sdNo;
        private Integer qualifiedQty;
        private Integer defectiveQty;
        private Integer status;
        private String statusName;
    }
    /** 历史迁移的单据（只读） */
    private Boolean migrated;
}
