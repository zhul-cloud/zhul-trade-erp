package com.zhul.erp.modules.finance.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/** 兼职结算「每日」：各人每天的件数与金额（含已结算的） */
@Data
public class PartTimeDailyVO {
    /** 列：有计件的兼职，按件数从多到少 */
    private List<Person> people;
    /** 行：日期从近到远，只列有计件的日期 */
    private List<Row> rows;
    /** 每人合计（键为用户ID） */
    private Map<Long, Cell> totals;
    private Cell total;

    @Data
    public static class Person {
        private Long userId;
        private String userName;
    }

    @Data
    public static class Row {
        private LocalDate date;
        /** 键为用户ID；当天没有计件的人不出现 */
        private Map<Long, Cell> cells;
        private Cell total;
    }

    @Data
    public static class Cell {
        private Integer count;
        private BigDecimal amount;
    }
}
