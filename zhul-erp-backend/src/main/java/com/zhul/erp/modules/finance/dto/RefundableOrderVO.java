package com.zhul.erp.modules.finance.dto;

import lombok.Data;

import java.math.BigDecimal;

/** 可登记退款的订单：订单合计、已到账货款与最多还能退（原币，口径同 RefundableVO） */
@Data
public class RefundableOrderVO {
    private Long soId;
    private String soNo;
    private Long customerId;
    private String customerName;
    private String currencyCode;
    private BigDecimal totalAmount;
    private BigDecimal received;
    private BigDecimal refundable;
}
