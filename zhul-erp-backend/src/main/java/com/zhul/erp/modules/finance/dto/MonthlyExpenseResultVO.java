package com.zhul.erp.modules.finance.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

/** 月度费用提交结果 */
@Data
public class MonthlyExpenseResultVO {
    private String month;
    private String currencyCode = "CNY";
    private BigDecimal total = BigDecimal.ZERO;
    private List<Doc> expenses = new ArrayList<>();
    private List<Doc> payments = new ArrayList<>();

    @Data
    public static class Doc {
        private Long id;
        private String no;
        /** 费用单为名称，付款单为收款方 */
        private String name;
        private Integer businessUnitId;
        private BigDecimal amount;
        /** 付款单没传截图 */
        private boolean proofMissing;
    }
}
