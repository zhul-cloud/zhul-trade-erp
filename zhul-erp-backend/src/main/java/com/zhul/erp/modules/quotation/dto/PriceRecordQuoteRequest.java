package com.zhul.erp.modules.quotation.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.math.BigDecimal;

/** 按询价记录生成文字报价的选项，都可以不传 */
@Data
public class PriceRecordQuoteRequest {
    /** 默认 USD */
    @Size(max = 3, message = "币种不正确")
    private String currencyCode;
    /** 毛利率（%），默认 10；传了 unitPrice 时不用 */
    @DecimalMin(value = "0", message = "毛利率不能小于 0")
    @DecimalMax(value = "95", message = "毛利率不能超过 95%")
    @Digits(integer = 2, fraction = 2, message = "毛利率最多两位小数")
    private BigDecimal marginRate;
    /** 直接填的外币单价 */
    @DecimalMin(value = "0.01", message = "单价需要大于 0")
    @Digits(integer = 14, fraction = 2, message = "单价最多两位小数")
    private BigDecimal unitPrice;
    @Min(value = 1, message = "数量需要大于 0")
    @Max(value = 999999, message = "数量太大")
    private Integer quantity;
    /** 报价货况码值，默认取询价记录的货况 */
    private Integer condition;
    /** 报价货期：shift-按采购货期顺延（默认）、purchase-按采购货期，或货期码值 */
    private String leadTime;
}
