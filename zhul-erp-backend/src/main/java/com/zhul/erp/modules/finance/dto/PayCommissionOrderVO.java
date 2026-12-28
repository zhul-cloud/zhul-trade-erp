package com.zhul.erp.modules.finance.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;

/** 计提成的一张销售订单：计入金额 = 收入 − 退款（人民币） */
@Data
public class PayCommissionOrderVO {
    private Long soId;
    private String soNo;
    private LocalDate salesDate;
    private BigDecimal revenue;
    private BigDecimal refund;
    private BigDecimal amount;
    private Boolean settled;
}
