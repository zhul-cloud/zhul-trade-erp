package com.zhul.erp.modules.sales.dto;

import lombok.Data;

/** 有可开 PI 报价单的客户 */
@Data
public class PiCandidateCustomerVO {
    private Long customerId;
    private String customerName;
    private String country;
    private Long quotationCount;
    /** 按型号搜到的客户：含这个型号的报价单张数；按客户名称搜到或没搜时为空 */
    private Long modelQuotationCount;
}
