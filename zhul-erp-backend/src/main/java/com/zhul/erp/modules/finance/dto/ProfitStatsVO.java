package com.zhul.erp.modules.finance.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** 利润统计（spec finance/profit-stats） */
@Data
public class ProfitStatsVO {
    private Totals summary;
    /** 最终（finished）、暂估（estimated）各有几单：按除利润状态外的同一组条件计 */
    private java.util.Map<String, Long> statusCounts;
    private List<Group> groups;

    @Data
    public static class Totals {
        private Integer orderCount;
        private Integer customerCount;
        /** 暂估的订单数（没全部结汇、成本没确定或差异单没确认） */
        private Integer estimatedCount;
        private BigDecimal salesAmountCny;
        private BigDecimal revenue;
        private BigDecimal cost;
        private BigDecimal profit;
        /** 毛利合计 ÷ 收入合计（%） */
        private BigDecimal profitRate;
        /** 汇兑差异合计；结汇后利润 = 毛利 + 汇兑差异 */
        private BigDecimal fxDiff;
        private BigDecimal profitAfterFx;
        private Integer newOrderCount;
        private Integer oldOrderCount;
        private BigDecimal newRevenue;
        private BigDecimal oldRevenue;
        private BigDecimal newCost;
        private BigDecimal oldCost;
        private BigDecimal newProfit;
        private BigDecimal oldProfit;
        /** 按收款方式拆分的收入：线上、线下，以及还没到账（按销售额计）的部分 */
        private BigDecimal onlineRevenue;
        private BigDecimal offlineRevenue;
        private BigDecimal unreceivedRevenue;
    }

    @Data
    public static class Group {
        private String key;
        private String label;
        /** 按客户分组时的国家 */
        private String country;
        /** 按客户分组时：主要联系人；新 / 老客户（1-新客户、2-老客户，有一张老客户订单即为老客户） */
        private String customerContact;
        private Integer customerType;
        private Totals totals;
        private List<OrderRow> orders;
    }

    @Data
    public static class OrderRow {
        private Long soId;
        private String soNo;
        private String customerName;
        /** 1-新客户、2-老客户 */
        private Integer customerType;
        private String customerCountry;
        private String customerContact;
        private LocalDate salesDate;
        private String ownerName;
        private BigDecimal revenue;
        private BigDecimal cost;
        private BigDecimal profit;
        private BigDecimal profitRate;
        private BigDecimal fxDiff;
        private BigDecimal profitAfterFx;
        /** 最终（true）或暂估；还差的项 */
        private Boolean finished;
        private List<String> pending;
        /** 费用订单的原订单编号；不是费用订单时为空 */
        private String feeOfNo;
    }
}
