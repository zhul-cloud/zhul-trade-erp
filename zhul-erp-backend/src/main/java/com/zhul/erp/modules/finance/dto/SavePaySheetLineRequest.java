package com.zhul.erp.modules.finance.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.math.BigDecimal;

/** 修改工资表的一行。金额人民币，空值按 0；performance、sales、margin、rate 为空表示采用系统算出的值，absence 为空表示按出勤计算 */
@Data
public class SavePaySheetLineRequest {
    private static final String NEGATIVE = "金额不能为负";
    private static final String SCALE = "金额最多两位小数";

    /** 固定总额的岗位只用这一项 */
    @DecimalMin(value = "0", message = NEGATIVE)
    @Digits(integer = 16, fraction = 2, message = SCALE)
    private BigDecimal fixedWage;
    @DecimalMin(value = "0", message = NEGATIVE)
    @Digits(integer = 16, fraction = 2, message = SCALE)
    private BigDecimal baseWage;
    @DecimalMin(value = "0", message = NEGATIVE)
    @Digits(integer = 16, fraction = 2, message = SCALE)
    private BigDecimal manageAllowance;
    @DecimalMin(value = "0", message = NEGATIVE)
    @Digits(integer = 16, fraction = 2, message = SCALE)
    private BigDecimal overtimeAllowance;
    @DecimalMin(value = "0", message = NEGATIVE)
    @Digits(integer = 16, fraction = 2, message = SCALE)
    private BigDecimal seniorityAllowance;
    @DecimalMin(value = "0", message = NEGATIVE)
    @Digits(integer = 16, fraction = 2, message = SCALE)
    private BigDecimal secrecyWage;
    @DecimalMin(value = "0", message = NEGATIVE)
    @Digits(integer = 16, fraction = 2, message = SCALE)
    private BigDecimal fullAttendance;
    @DecimalMin(value = "0", message = NEGATIVE)
    @Digits(integer = 16, fraction = 2, message = SCALE)
    private BigDecimal performance;

    @Digits(integer = 16, fraction = 2, message = SCALE)
    private BigDecimal sales;
    @Digits(integer = 6, fraction = 10)
    private BigDecimal margin;
    @DecimalMin(value = "0", message = "提成比例须在 0 到 100% 之间")
    @DecimalMax(value = "1", message = "提成比例须在 0 到 100% 之间")
    @Digits(integer = 1, fraction = 6)
    private BigDecimal rate;
    @Size(max = 200, message = "原因不能超过 200 字")
    private String commissionNote;

    @DecimalMin(value = "0", message = NEGATIVE)
    @Digits(integer = 16, fraction = 2, message = SCALE)
    private BigDecimal otherPay;
    @Size(max = 200, message = "说明不能超过 200 字")
    private String otherPayNote;

    @NotNull(message = "请填写应到天数")
    @DecimalMax(value = "31", message = "应到天数不能超过 31 天")
    private BigDecimal dueDays;
    @NotNull(message = "请填写实际出勤")
    private BigDecimal actualDays;
    @DecimalMin(value = "0", message = NEGATIVE)
    @Digits(integer = 16, fraction = 2, message = SCALE)
    private BigDecimal absence;
    @Size(max = 200, message = "原因不能超过 200 字")
    private String absenceNote;
    @DecimalMin(value = "0", message = NEGATIVE)
    @Digits(integer = 16, fraction = 2, message = SCALE)
    private BigDecimal otherDeduct;
    @Size(max = 200, message = "原因不能超过 200 字")
    private String otherDeductNote;
    @DecimalMin(value = "0", message = NEGATIVE)
    @Digits(integer = 16, fraction = 2, message = SCALE)
    private BigDecimal social;
    @DecimalMin(value = "0", message = NEGATIVE)
    @Digits(integer = 16, fraction = 2, message = SCALE)
    private BigDecimal housingFund;
    @DecimalMin(value = "0", message = NEGATIVE)
    @Digits(integer = 16, fraction = 2, message = SCALE)
    private BigDecimal tax;
}
