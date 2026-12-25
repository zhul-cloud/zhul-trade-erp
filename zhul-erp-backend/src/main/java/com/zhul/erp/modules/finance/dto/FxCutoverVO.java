package com.zhul.erp.modules.finance.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** 汇兑差异启用切换的影响清单（spec finance/fx-difference「启用时的切换」）；人民币两位 */
@Data
public class FxCutoverVO {
    private Integer tenantId;
    /** true 为预览，没有改任何数据 */
    private Boolean preview;
    /** 已结账的月份 */
    private List<String> closedMonths;
    /** 改为下单汇率的收款单（未认领的恢复为记账汇率） */
    private List<Receipt> restored;
    /** 标为旧口径、金额不变的收款单 */
    private List<Receipt> legacy;
    /** 收入有变化的订单 */
    private List<Order> orders;
    /** 补生成的待确认差异单 */
    private List<Difference> differences;
    /** 在原单上重算的待确认差异单 */
    private List<Difference> recalculated;
    /** 订单收入变化合计与补生成差异单的计入汇兑损益合计 */
    private BigDecimal revenueChange;
    private BigDecimal profitChange;
    private BigDecimal gainTotal;
    /** 计入汇兑损益的变化 = 补生成的合计 + 重算的（改后 − 改前） */
    private BigDecimal gainChange;

    @Data
    public static class Receipt {
        private Long id;
        private String receiptNo;
        private LocalDate receiptDate;
        private String currencyCode;
        private BigDecimal netAmount;
        private BigDecimal oldRate;
        private BigDecimal newRate;
        private BigDecimal oldNetCny;
        private BigDecimal newNetCny;
        /** 到账日期在已结账月份：恢复后会改变已结账月份订单的收入，执行前须单独确认 */
        private Boolean inClosedMonth;
        /** 旧口径收款单还没结完的外币 */
        private BigDecimal unsettled;
    }

    @Data
    public static class Order {
        private Long id;
        private String soNo;
        private BigDecimal oldRevenue;
        private BigDecimal newRevenue;
        private BigDecimal change;
        /** 毛利：结汇手续费随差异单转到汇兑损益，收入不变的订单毛利也会变 */
        private BigDecimal oldProfit;
        private BigDecimal newProfit;
    }

    @Data
    public static class Difference {
        /** 预览时没有单号 */
        private String differenceNo;
        private String settleNo;
        private LocalDate settleDate;
        private BigDecimal bookCny;
        private BigDecimal actualCny;
        private BigDecimal gainCny;
        private BigDecimal feeCny;
        private BigDecimal deviation;
        private Boolean overLimit;
        /** 重算前的计入汇兑损益与偏离，补生成的为空 */
        private BigDecimal oldGainCny;
        private BigDecimal oldDeviation;
    }
}
