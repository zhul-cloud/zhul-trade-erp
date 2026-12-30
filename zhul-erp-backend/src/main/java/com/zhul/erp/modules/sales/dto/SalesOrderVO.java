package com.zhul.erp.modules.sales.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

/** 销售订单详情：内容只读，收款记录来自 PI */
@Data
public class SalesOrderVO {
    private Long id;
    private String soNo;
    /** 1-PI 转成、2-手动创建 */
    private Integer source;
    private java.time.LocalDate salesDate;
    /** 约定付款日（手动订单、费用订单） */
    private java.time.LocalDate paymentDueDate;
    /** 已逾期天数：过了约定付款日还没付清时有值 */
    private Long overdueDays;
    /** 1-新客户、2-老客户 */
    private Integer customerType;
    /** 1-现货、2-期货 */
    private Integer stockType;
    private String progressCode;
    /** 订单状态显示名：已取消，或进度名称 */
    private String progressName;
    private LocalDateTime completedAt;
    /** 有效且未完成：可以改跟单信息 */
    private Boolean trackable;
    /** 所有型号都到达最后一步：可以确认客户收货 */
    private Boolean completable;
    /** 进行中的步骤（按推进顺序，含停用的） */
    private List<Step> steps;
    /** 采购员与负责的型号数（未指定的 userId 为空） */
    private List<Purchaser> purchasers;
    /** 收款按付款方式汇总（有效到账，线上在前） */
    private List<MethodTotal> methodTotals;
    private Margin margin;
    /** 售后补发：来源售后单与原订单 */
    private Long afterSalesId;
    private String afterSalesNo;
    private Long originalSoId;
    private String originalSoNo;
    /** 在这张订单上建的费用订单（新的在前） */
    private java.util.List<FeeOrderBrief> feeOrders;

    @Data
    public static class FeeOrderBrief {
        private Long id;
        private String soNo;
        private String currencyCode;
        private java.math.BigDecimal totalAmount;
        private Integer receiptStatus;
        private Integer status;
        private String progressCode;
    }
    private Long piId;
    private String piNo;
    private Integer piVersionNo;
    private Integer piStatus;
    private Long customerId;
    /** 所属事业部（跟随 PI 或客户） */
    private Integer businessUnitId;
    private String customerName;
    /** 客户国家 / 地区（系统国家清单英文名）与主联系人，详情页客户卡用 */
    private String customerCountry;
    private String customerContact;
    private Long ownerId;
    private String ownerName;
    private String currencyCode;
    private BigDecimal exchangeRate;
    private PartyDTO buyer;
    private PartyDTO consignee;
    private String deliveryTime;
    private String paymentTerm;
    private String incoterm;
    private String incotermPlace;
    private String portOfShipment;
    private String remark;
    /** PI、合同、客户 PO 等附件 */
    private List<com.zhul.erp.modules.attachment.dto.AttachmentVO> attachments;
    private BigDecimal itemAmount;
    private BigDecimal feeAmount;
    private BigDecimal discountAmount;
    private BigDecimal totalAmount;
    /**
     * 详情：按算式核对的合计 = 型号小计 + 各费用行 − 折扣（原币，两位）。正常与 totalAmount 相等；
     * 不等说明数据被绕过系统改过，页面提示核对（UI-139 第 7 批）
     */
    private BigDecimal formulaTotal;
    private BigDecimal totalAmountCny;
    private BigDecimal netProfit;
    private BigDecimal netProfitCny;
    private BigDecimal marginRate;
    /** 状态（1-有效、2-已取消） */
    private Integer status;
    private String statusName;
    private String cancelReason;
    /** 暂不采购（有效订单）；holdDays 为从创建算起已放的天数 */
    private Boolean purchaseHold;
    private Integer holdDays;
    /** 先采购后收款 */
    private Boolean payLater;
    private String payLaterReason;
    private String payLaterByName;
    private java.time.LocalDateTime payLaterAt;
    private String cancelledByName;
    private LocalDateTime cancelledAt;
    private Integer receiptStatus;
    private String receiptStatusName;
    private BigDecimal receivedAmount;
    private BigDecimal feeDiffAmount;
    /** 缺货退款：售后退款里抵了部分取消的金额，不算已收 */
    private BigDecimal refundOffsetAmount;
    private BigDecimal remainingAmount;
    private List<SalesOrderItemVO> items;
    /** 能否部分取消（有效、未完成、非历史迁移）；completed 时前端提示走售后 */
    private Boolean partialCancelable;
    /**
     * 修改订单（openspec sales-order-edit-before-payment）：不能修改的原因，可以修改时为空。
     * PI 转成的订单在 PI 上出新版本修改；editingVersionNo 为 PI 正在修改的版本号（没有为空）
     */
    private String editBlock;
    private Integer editingVersionNo;
    /** PI 合计（PI 转成的订单）；部分取消后与订单合计不同 */
    private java.math.BigDecimal piTotalAmount;
    /** 部分取消记录（新的在前） */
    private List<PartialCancelRecord> partialCancels;

    @lombok.Data
    public static class PartialCancelRecord {
        private Long id;
        private Long itemId;
        private String model;
        private Integer quantity;
        private java.math.BigDecimal amount;
        private java.math.BigDecimal totalBefore;
        private java.math.BigDecimal totalAfter;
        private String reason;
        private String reasonName;
        private String remark;
        private String result;
        /** 这次取消抵扣的退款合计（同一次取消的各行相同） */
        private java.math.BigDecimal refundOffset;
        private String operatorName;
        private LocalDateTime createTime;
    }
    private List<PiFeeVO> fees;
    private List<ReceiptVO> receipts;
    /** 余额：可用余额、代收状态、待处理多收 */
    private CreditPanelVO credit;
    private LocalDateTime createTime;
    private String createByName;

    @Data
    public static class Step {
        private String code;
        private String name;
        private Boolean enabled;
    }

    @Data
    public static class Purchaser {
        private Long userId;
        private String name;
        private Integer itemCount;
    }

    @Data
    public static class MethodTotal {
        private String paymentMethod;
        private String paymentMethodName;
        private Integer channel;
        private String currencyCode;
        private BigDecimal amount;
    }

    /** 订单毛利（CNY）：收齐款后为 实收人民币 − 采购成本，否则为预计（销售额折合人民币 − 采购成本） */
    /** 实际成本明细（spec finance/order-cost）；已取消的订单为空 */
    private com.zhul.erp.modules.finance.dto.OrderCostVO cost;

    @Data
    public static class Margin {
        private BigDecimal salesAmountCny;
        private BigDecimal receivedCny;
        private BigDecimal costCny;
        private BigDecimal profitCny;
        private Boolean estimated;
        /** 没有采购成本价的型号数 */
        private Integer missingCostCount;
    }
    /** 历史迁移的单据（只读） */
    private Boolean migrated;
}
