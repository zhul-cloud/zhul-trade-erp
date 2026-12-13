package com.zhul.erp.modules.quotation.dto;

import lombok.Data;

import java.math.BigDecimal;

/** 报价单费用行 */
@Data
public class QuotationFeeVO {
    /** 对客名称（导出用） */
    private String feeName;
    /** 费用类型编码；中文名 feeLabel 为空时退回 feeName */
    private String feeCode;
    private String feeLabel;
    private BigDecimal amount;
    private BigDecimal amountCny;
}
