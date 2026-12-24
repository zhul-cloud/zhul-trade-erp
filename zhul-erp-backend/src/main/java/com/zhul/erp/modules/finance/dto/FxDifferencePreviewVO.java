package com.zhul.erp.modules.finance.dto;

import lombok.Data;

import java.math.BigDecimal;

/** 登记结汇单前的汇兑差异预览 */
@Data
public class FxDifferencePreviewVO {
    private Integer receiptCount;
    private BigDecimal settleRate;
    private BigDecimal bookRate;
    private BigDecimal bookCny;
    private BigDecimal gainCny;
    private BigDecimal feeCny;
    private BigDecimal deviation;
    /** 达到偏离上限（limit，%）：须勾选「已核对银行水单」才能保存 */
    private Boolean overLimit;
    private BigDecimal limit;
}
