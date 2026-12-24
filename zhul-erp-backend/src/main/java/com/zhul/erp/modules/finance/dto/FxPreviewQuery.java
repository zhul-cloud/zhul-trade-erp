package com.zhul.erp.modules.finance.dto;

import lombok.Data;

import java.math.BigDecimal;

/** 登记结汇单前预览汇兑差异；字段含义同 SaveFxSettlementRequest */
@Data
public class FxPreviewQuery {
    private Integer businessUnitId;
    private String currencyCode;
    private BigDecimal amount;
    private BigDecimal amountCny;
    private BigDecimal feeAmount;
}
