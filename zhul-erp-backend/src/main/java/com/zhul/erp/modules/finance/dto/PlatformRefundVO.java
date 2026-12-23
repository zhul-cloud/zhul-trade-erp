package com.zhul.erp.modules.finance.dto;

import lombok.AllArgsConstructor;
import lombok.Data;

import java.math.BigDecimal;

/** 余额里来自平台收款、还能作废的售后退款单：客户要退现金时建议作废后原路退回平台 */
@Data
@AllArgsConstructor
public class PlatformRefundVO {
    private Long refundId;
    private String refundNo;
    private Long soId;
    private String soNo;
    private String currencyCode;
    private BigDecimal amount;
}
