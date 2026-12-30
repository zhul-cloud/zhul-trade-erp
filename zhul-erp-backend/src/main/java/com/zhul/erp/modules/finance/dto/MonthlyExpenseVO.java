package com.zhul.erp.modules.finance.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

/** 月度费用的带出结果（openspec monthly-expense）；金额都是人民币 */
@Data
public class MonthlyExpenseVO {
    /** 登记哪个月（yyyy-MM） */
    private String month;
    /** 从哪个月带出（yyyy-MM） */
    private String sourceMonth;
    /** 费用单的发生日期：月末，当月没过完取当天 */
    private LocalDate occurDate;
    private String currencyCode = "CNY";
    /** 能否自动付款（有「付款登记」权限） */
    private boolean canPay;
    /** 可选类别（不含订单费用、人员工资） */
    private List<Category> categories = new ArrayList<>();
    private List<Row> rows = new ArrayList<>();
    /** 该月已有的有效公司费用单，页面据此标「已登记」 */
    private List<Registered> registered = new ArrayList<>();
    /** 其他支出：该月已登记的笔数与合计 */
    private int otherCount;
    private BigDecimal otherAmount = BigDecimal.ZERO;
    /** 分摊到该月的费用：已按月计入，只供核对 */
    private List<Amortized> amortized = new ArrayList<>();

    @Data
    public static class Category {
        private String code;
        private String name;
    }

    /** 带出的一行；没有上月费用的类别只有 category，其余为空 */
    @Data
    public static class Row {
        private String category;
        private String name;
        private Integer businessUnitId;
        private Integer payeeType;
        private Long supplierId;
        private Integer shopChannel;
        private String shopName;
        private String payeeName;
        private BigDecimal lastAmount;
        /** 付款处理：1-自动付款、2-之前已付、3-稍后付 */
        private Integer payMode;
        /** 同一收款方最近一次付款的账户，不能用时为空 */
        private Long bankAccountId;
    }

    @Data
    public static class Registered {
        private Long id;
        private String expenseNo;
        private String category;
        private Integer businessUnitId;
        private Integer payeeType;
        private Long supplierId;
        private String payeeName;
        private BigDecimal amount;
    }

    @Data
    public static class Amortized {
        private Long id;
        private String expenseNo;
        private String name;
        /** 计入该月的金额 */
        private BigDecimal amount;
    }
}
