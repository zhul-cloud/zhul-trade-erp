package com.zhul.erp.modules.finance.dto;

import lombok.AllArgsConstructor;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** 确认工资前的检查：不能确认工资的原因、已手工登记的工资费用单、需要留意的事项、与上月相比的变化 */
@Data
public class PaySheetCheckVO {
    /** 不能确认工资的原因；空表示可以确认工资 */
    private List<String> blockers;
    /** 同事业部同月份已登记的人员工资费用单（要先作废） */
    private List<Expense> expenses;
    private List<String> notices;
    /** 上个月有没有工资表可比 */
    private Boolean comparable;
    private List<Change> changes;

    /** 计入业绩或提成、仍没收款且暂不采购的订单，核对后才能确认工资 */
    private List<UnpaidOrder> unpaidOrders;

    /** 一张订单；amount 为计入业绩的金额（人民币） */
    @Data
    @AllArgsConstructor
    public static class UnpaidOrder {
        private Long soId;
        private String soNo;
        private String employeeName;
        private LocalDate salesDate;
        private String customerName;
        private BigDecimal amount;
    }

    @Data
    @AllArgsConstructor
    public static class Expense {
        private Long id;
        private String expenseNo;
        private String name;
        private LocalDate occurDate;
        private BigDecimal amountCny;
    }

    /** diff 为实发与上月之差；人员新增、减少时 note 写明 */
    @Data
    @AllArgsConstructor
    public static class Change {
        private String employeeName;
        private String note;
        private BigDecimal diff;
    }
}
