package com.zhul.erp.modules.finance.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.math.BigDecimal;

/** 职级标准（保存与展示共用；fixedWage、maxWage、used 只用于展示）。金额人民币 */
@Data
public class PayGradeDTO {
    private Long id;
    @NotBlank(message = "请填写职级代码")
    @Size(max = 16, message = "职级代码不能超过 16 字")
    private String code;
    @NotBlank(message = "请填写职务名称")
    @Size(max = 50, message = "职务名称不能超过 50 字")
    private String name;
    /** 1-专业线、2-管理线、3-其他 */
    @NotNull(message = "请选择通道")
    @Min(1)
    @Max(3)
    private Integer track;
    @DecimalMin(value = "0", message = "金额不能为负")
    @Digits(integer = 16, fraction = 2, message = "金额最多两位小数")
    private BigDecimal baseWage;
    @DecimalMin(value = "0", message = "金额不能为负")
    @Digits(integer = 16, fraction = 2, message = "金额最多两位小数")
    private BigDecimal manageAllowance;
    @DecimalMin(value = "0", message = "金额不能为负")
    @Digits(integer = 16, fraction = 2, message = "金额最多两位小数")
    private BigDecimal overtimeAllowance;
    @DecimalMin(value = "0", message = "金额不能为负")
    @Digits(integer = 16, fraction = 2, message = "金额最多两位小数")
    private BigDecimal seniorityAllowance;
    @DecimalMin(value = "0", message = "金额不能为负")
    @Digits(integer = 16, fraction = 2, message = "金额最多两位小数")
    private BigDecimal secrecyWage;
    @DecimalMin(value = "0", message = "金额不能为负")
    @Digits(integer = 16, fraction = 2, message = "金额最多两位小数")
    private BigDecimal fullAttendance;
    @DecimalMin(value = "0", message = "金额不能为负")
    @Digits(integer = 16, fraction = 2, message = "金额最多两位小数")
    private BigDecimal performanceCap;
    /** 月业绩目标；为空表示没有目标，绩效默认达标 */
    @DecimalMin(value = "0", inclusive = false, message = "月业绩目标须大于 0")
    @Digits(integer = 16, fraction = 2, message = "金额最多两位小数")
    private BigDecimal monthlyTarget;
    @Size(max = 500, message = "晋升条件不能超过 500 字")
    private String promoteNote;
    @Size(max = 500, message = "降级条件不能超过 500 字")
    private String demoteNote;
    /** 0-停用、1-启用 */
    private Integer status;
    /** 固定薪资 = 基本 + 管理 + 加班 + 资历 + 保密 */
    private BigDecimal fixedWage;
    /** 薪资上限 = 固定薪资 + 全勤奖 + 绩效上限 */
    private BigDecimal maxWage;
    private Boolean used;
}
