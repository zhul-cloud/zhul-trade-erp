package com.zhul.erp.modules.finance.dto;

import lombok.Data;
import java.time.LocalDate;

/** 账户流水查询 */
@Data
public class FundLedgerQuery {
    private Integer accountId;
    private String currencyCode;
    private LocalDate dateFrom;
    private LocalDate dateTo;
    /** 只看某类单据：SK 收款、TK 退款、PY 付款、JH 结汇、ZZ 转账、DZ 对账 */
    private String sourceType;
    /** 按事业部筛选流水（汇总与余额仍按整个账户） */
    private Integer businessUnitId;
    private Integer page = 1;
    private Integer pageSize = 50;
}
