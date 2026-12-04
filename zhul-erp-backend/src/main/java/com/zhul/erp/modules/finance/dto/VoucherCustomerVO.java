package com.zhul.erp.modules.finance.dto;

import lombok.Data;

/** 科目设置：凭证里出现过的客户与 T+ 往来单位编码 */
@Data
public class VoucherCustomerVO {
    private Long customerId;
    private String customerName;
    private String customerCode;
    /** T+ 往来单位编码；空则导出用 customerCode */
    private String partnerCode;
}
