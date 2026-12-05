package com.zhul.erp.modules.finance.dto;

import lombok.Data;

import java.time.LocalDate;

/** 付款单筛选 */
@Data
public class PaymentQuery {
    private Integer page;
    private Integer pageSize;
    private String keyword;
    private LocalDate dateFrom;
    private LocalDate dateTo;
    private Integer method;
    private String advanceUser;
    private String currencyCode;
    private Integer kind;
    private Boolean showVoid;
    /** 收款方为该供应商的付款（供应商详情的往来单据、带 supplierId 打开列表） */
    private Long supplierId;
}
