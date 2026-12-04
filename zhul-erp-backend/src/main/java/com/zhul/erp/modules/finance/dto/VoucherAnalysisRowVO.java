package com.zhul.erp.modules.finance.dto;

import lombok.Data;

import java.math.BigDecimal;

/** 业务凭证汇总（给管理报表取数）：一行一个分组，没按某维度分组时该维度为空 */
@Data
public class VoucherAnalysisRowVO {
    private String itemKey;
    private String itemName;
    private Integer partnerType;
    private Long partnerId;
    private String partnerName;
    private Integer businessUnitId;
    private Long salespersonId;
    private Long soId;
    private BigDecimal debit;
    private BigDecimal credit;
    /** 借方 − 贷方 */
    private BigDecimal net;
    private String currencyCode;
}
