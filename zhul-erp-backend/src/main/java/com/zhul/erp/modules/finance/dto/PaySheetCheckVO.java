package com.zhul.erp.modules.finance.dto;

import lombok.AllArgsConstructor;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** 结薪前的检查：不能结薪的原因、已手工登记的工资费用单、需要留意的事项、与上月相比的变化 */
@Data
public class PaySheetCheckVO {
    /** 不能结薪的原因；空表示可以结薪 */
    private List<String> blockers;
    /** 同事业部同月份已登记的人员工资费用单（要先作废） */
    private List<Expense> expenses;
    private List<String> notices;
    /** 上个月有没有工资表可比 */
    private Boolean comparable;
    private List<Change> changes;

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
