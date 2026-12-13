package com.zhul.erp.modules.sales.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.math.BigDecimal;

/** 手动订单的费用行（普通费用，币种同订单） */
@Data
public class OrderFeeLine {
    /** 费用类型编码（字典 sales_fee_type）；不传时按名称推断（兼容旧调用方） */
    @Size(max = 32, message = "费用类型编码不能超过 32 个字符")
    private String feeCode;
    /** 中文名：类型为「其他」时必填 */
    @Size(max = 32, message = "费用名称不能超过 32 个字")
    private String feeLabel;
    /** 对客名称（印在单据上）；为空时取类型的英文名 */
    @Size(max = 64, message = "对客名称不能超过 64 个字符")
    private String feeName;
    @NotNull(message = "请填写费用金额")
    @DecimalMin(value = "0.01", message = "费用金额需要大于 0")
    private BigDecimal amount;
}
