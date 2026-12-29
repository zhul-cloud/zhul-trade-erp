package com.zhul.erp.modules.finance.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.math.BigDecimal;

/** 工资设置 */
@Data
public class PaySettingDTO {
    /** 绩效达标线（小数，0.75 = 75%） */
    @NotNull(message = "请填写绩效达标线")
    @DecimalMin(value = "0", inclusive = false, message = "绩效达标线须大于 0")
    @DecimalMax(value = "1", message = "绩效达标线不能超过 100%")
    @Digits(integer = 1, fraction = 6, message = "绩效达标线最多四位小数")
    private BigDecimal performanceLine;
}
