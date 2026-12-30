package com.zhul.erp.modules.finance.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** 一张订单的利润：收入 − 退款 − 实际成本 = 毛利，毛利 + 汇兑差异 = 结汇后利润（spec finance/order-profit），金额为人民币 */
@Data
public class OrderProfitVO {
    private Long soId;
    private String soNo;
    private String customerName;
    private String ownerName;
    private LocalDate salesDate;
    private String currencyCode;
    private BigDecimal totalAmount;
    /** 已取消：不计算利润，下面的金额都为空 */
    private Boolean cancelled;
    /** 售后补发订单：成本计入的原订单，下面的金额都为空 */
    private Long replacementOfId;
    private String replacementOfNo;

    private BigDecimal revenue;
    private BigDecimal refund;
    private BigDecimal cost;
    private BigDecimal profit;
    private BigDecimal profitRate;
    private BigDecimal fxDiff;
    private BigDecimal profitAfterFx;
    private BigDecimal profitAfterFxRate;
    /** 最终（true）或暂估；还差的项 */
    private Boolean finished;
    private List<String> pending;
    /** 客户付款合计与是否收齐（订单币种） */
    private BigDecimal receivedAmount;
    private Boolean paid;
    /** 要结汇的外币净额与已结汇（订单币种）；没有外币到账时为 0 */
    private BigDecimal settleTotal;
    private BigDecimal settledTotal;
    /** 历史迁移或旧口径收款：收入已按实际结汇计 */
    private Boolean legacyRate;

    private List<RevenueRow> revenueRows;
    private List<OrderCostVO.RefundBrief> refunds;
    private List<CostRow> costRows;
    private List<FxRow> fxRows;
    /** 按型号查看与历史快照 */
    private OrderCostVO costDetail;

    /** 收入的一步：到账、手续费差额、余额抵扣，或要扣掉的代收、多收、缺货退款 */
    @Data
    public static class RevenueRow {
        private String label;
        private Long receiptId;
        private String receiptNo;
        private LocalDate date;
        private String methodName;
        private String currencyCode;
        private BigDecimal amount;
        private BigDecimal rate;
        private BigDecimal amountCny;
    }

    @Data
    public static class CostRow {
        private String label;
        /** 冲减成本的为负数 */
        private BigDecimal amountCny;
        private List<OrderCostVO.Source> sources;
    }

    /** 一笔收款的一次结汇；settlementId 为空是还没结汇的部分 */
    @Data
    public static class FxRow {
        private Long receiptId;
        private String receiptNo;
        private String currencyCode;
        private BigDecimal amount;
        private Long settlementId;
        private String settleNo;
        private LocalDate settleDate;
        private BigDecimal settleRate;
        private BigDecimal bookRate;
        private BigDecimal actualCny;
        private BigDecimal bookCny;
        private BigDecimal diffCny;
        private Long differenceId;
        private String differenceNo;
        private Integer differenceStatus;
        /** 旧口径：收入已按实际结汇计，没有差异 */
        private Boolean legacy;
    }
}
