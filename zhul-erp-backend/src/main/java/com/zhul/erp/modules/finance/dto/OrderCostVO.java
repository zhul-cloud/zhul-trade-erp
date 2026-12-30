package com.zhul.erp.modules.finance.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

/** 订单实际成本与毛利（spec finance/order-cost），金额均为人民币 */
@Data
public class OrderCostVO {
    private Long soId;
    /** 销售额折人民币 */
    private BigDecimal salesAmountCny;
    /** 收入：已到账为毛额 × 到账汇率 + 中转差额，否则为销售额折人民币 */
    private BigDecimal revenue;
    /** 收入按到账计（true），还是没收齐按订单合计计（false）；历史快照为空 */
    private Boolean paid;
    private BigDecimal cost;
    private BigDecimal receiptFee;
    /** 有效退款单的人民币合计（从收入中扣减） */
    private BigDecimal refund;
    /** 收入中已扣除的代收（转入客户余额的锁定价值）与多收（人民币） */
    private BigDecimal collectionCny;
    private BigDecimal overpaidCny;
    /** 缺货退款：抵了部分取消的退款（人民币），已从收入扣除，不在 refund 里 */
    private BigDecimal refundOffsetCny;
    private List<RefundBrief> refunds;
    /** 毛利 = 收入 − 退款 − 实际成本 */
    private BigDecimal profit;
    /** 毛利率（%）= 毛利 ÷（收入 − 退款）；为 0 时为空 */
    private BigDecimal profitRate;
    /** 已结算：已收齐、全部入库、外币货款付清、国际运费已对账 */
    private Boolean settled;
    /** 还差的项 */
    private List<String> pending;
    /** 没下采购订单又没有采购成本价的型号数 */
    private Integer missingCostCount;
    private List<Line> lines;
    /** 历史迁移订单：收入、成本、毛利与结算状态取旧系统《成本核算》的快照，不按入库与对账推算 */
    private Boolean historySnapshot;
    /** 快照的各项金额（historySnapshot 为 true 时有值） */
    private Snapshot snapshot;

    /** 售后补发订单自己：成本计入的原订单（收入与毛利为空） */
    private Long replacementOfId;
    private String replacementOfNo;
    /** 原订单：计入的售后补发成本合计与明细（已含在 cost 里） */
    private BigDecimal replacementCost;
    private List<Replacement> replacements;
    /** 费用订单自己：关联的原订单（spec finance/order-cost「费用订单的收入与毛利」） */
    private Long feeOfId;
    private String feeOfNo;

    @Data
    public static class Replacement {
        private Long soId;
        private String soNo;
        private Long afterSalesId;
        private String afterSalesNo;
        /** 采购货款（含开票成本、采购费用，扣质量索赔，加退货运费） */
        private BigDecimal purchase;
        /** 国内与国际运费 */
        private BigDecimal freight;
        private BigDecimal expense;
        private BigDecimal cost;
        private Boolean settled;
    }

    @Data
    public static class Snapshot {
        private BigDecimal purchaseAmount;
        private BigDecimal freight;
        private BigDecimal surcharge;
        private BigDecimal serviceFee;
        /** 核算月份 YYYY-MM */
        private String accountingMonth;
        /** 来源核算单旧编号 */
        private String sourceCodes;
    }

    @Data
    public static class Line {
        private Long soItemId;
        private String model;
        private String brand;
        private Integer quantity;
        private BigDecimal purchase;
        /** 采购货款已确定（全部入库、外币已付清） */
        private Boolean purchaseSettled;
        private BigDecimal invoice;
        private BigDecimal poFee;
        /** 质量索赔（不良折价，冲减成本） */
        private BigDecimal claim;
        private BigDecimal returnFreight;
        /** 售后退货冲减（正数为冲减成本） */
        private BigDecimal salesReturnCredit;
        private BigDecimal domestic;
        private BigDecimal international;
        /** 其中还没出运、按订单运费估算的部分（已含在 cost 里，international 只是实际分摊） */
        private BigDecimal estimatedInternational;
        private Boolean internationalSettled;
        private BigDecimal expense;
        private BigDecimal receiptFee;
        private BigDecimal cost;
        private BigDecimal revenue;
        private BigDecimal refund;
        private BigDecimal profit;
        private BigDecimal profitRate;
        private Integer unreceivedQty;
        private Integer unorderedQty;
        private Boolean missingCostPrice;
        /** 已出运数量：在已出运出运单上的数量（采购货款等四项只对有库存结转的部分读结转成本） */
        private Integer shippedQty;
        /** 其中来自系统外入库、按采购订单单价计的数量 */
        private Integer systemQty;
        /** 有待确认的成本调整（已出运部分的成本还是调整前的） */
        private Boolean costAdjustPending;
        /** 各成本项的来源单据：purchase、domestic、international、expense */
        private Map<String, List<Source>> sources;
    }

    @Data
    public static class Source {
        /** PO 采购订单、COURIER 快递单、SHIPMENT 出运单、EXPENSE 费用单、ESTIMATE 按订单运费估算（没有单据） */
        private String type;
        private Long id;
        private String no;
        private BigDecimal amount;
        private String note;
    }

    @Data
    public static class RefundBrief {
        private Long id;
        private String refundNo;
        private java.time.LocalDate refundDate;
        private String reasonName;
        private String currencyCode;
        private BigDecimal amount;
        private BigDecimal amountCny;
        /** 其中抵了部分取消的人民币 */
        private BigDecimal offsetCny;
    }
}
