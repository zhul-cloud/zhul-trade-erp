package com.zhul.erp.modules.finance.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.util.Map;

/** 应付单顶部统计（人民币，按应付汇率折算未付与欠款） */
@Data
public class PayableStatsVO {
    private BigDecimal monthDue = BigDecimal.ZERO;
    private long monthDueCount;
    /** 未付、部分付款的未付金额合计（应付 − 已付），不以欠款抵减 */
    private BigDecimal unpaid = BigDecimal.ZERO;
    private long unpaidCount;
    private BigDecimal overdue = BigDecimal.ZERO;
    private long overdueCount;
    private BigDecimal soon = BigDecimal.ZERO;
    private long soonCount;
    private BigDecimal credit = BigDecimal.ZERO;
    private long creditCount;
    /** 其中待退款的应付单数（openspec po-cancel-refund） */
    private long refundExpectedCount;
    /** 各状态的应付单数（状态值 → 张数，没有的状态不返回），给列表的状态下拉写「名称 · 数量」（UI-139 第 6 批） */
    private Map<Integer, Long> statusCounts = Map.of();
}
