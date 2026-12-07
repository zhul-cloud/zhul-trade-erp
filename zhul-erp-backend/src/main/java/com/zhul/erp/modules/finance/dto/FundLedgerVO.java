package com.zhul.erp.modules.finance.dto;

import lombok.Data;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** 账户流水：期初 + 收入 − 支出 ± 调整 = 期末 */
@Data
public class FundLedgerVO {
    private Integer accountId;
    private String label;
    private Integer category;
    private String currencyCode;
    private LocalDate dateFrom;
    private LocalDate dateTo;
    private BigDecimal opening;
    private BigDecimal income;
    private BigDecimal expense;
    private BigDecimal adjust;
    private BigDecimal closing;
    private Long total;
    private List<FundTxnVO> records;
}
