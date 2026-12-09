package com.zhul.erp.modules.finance.dto;

import lombok.Data;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** 资金余额页：某日结束时各账户各币种的余额 */
@Data
public class FundBalanceVO {
    /** 资金起算日；为空表示还没启用余额 */
    private LocalDate startDate;
    private LocalDate asOf;
    /** 全部账户折合人民币合计 */
    private BigDecimal totalCny;
    private List<Account> accounts;

    @Data
    public static class Account {
        private Integer accountId;
        /** 分类：1-平台、2-个人、3-公司 */
        private Integer category;
        private String label;
        private String purposeNote;
        private List<Integer> businessUnitIds;
        private Boolean enabled;
        private BigDecimal totalCny;
        private List<Line> lines;
    }

    @Data
    public static class Line {
        private String currencyCode;
        private BigDecimal openingBalance;
        private BigDecimal balance;
        /** 折合人民币（系统汇率，HALF_UP 两位） */
        private BigDecimal balanceCny;
        private BigDecimal rate;
        private LocalDate lastReconcileDate;
        private BigDecimal lastReconcileBalance;
        /** 上次对账后新增的流水笔数 */
        private Integer txnSinceReconcile;
    }
}
