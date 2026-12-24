package com.zhul.erp.modules.inventory.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.util.Map;

/** 成本调整列表顶部的月份合计（人民币）；只算已生效的，待确认的另列张数与金额 */
@Data
public class CostAdjustSummaryVO {
    private String month;
    private String currencyCode = "CNY";
    private BigDecimal stockAmount;
    private BigDecimal cogsAmount;
    private BigDecimal otherAmount;
    private Integer count;
    /** 待确认的张数与三部分合计 */
    private Integer pendingCount;
    private BigDecimal pendingAmount;
    /** 触发原因名称 → 张数 */
    private Map<String, Integer> countByReason;
}
