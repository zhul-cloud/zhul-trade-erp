package com.zhul.erp.modules.finance.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Data;
import lombok.ToString;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** 新建、修改薪资档案。payeeAccount 为空表示不改原账号（新建时必填） */
@Data
@ToString(exclude = "payeeAccount")
public class SavePayEmployeeRequest {
    @NotBlank(message = "请填写姓名")
    @Size(max = 50, message = "姓名不能超过 50 字")
    private String name;
    private Long userId;
    /** 1-全职、2-兼职 */
    @NotNull(message = "请选择全职或兼职")
    @Min(1)
    @Max(2)
    private Integer employmentType;
    @NotNull(message = "请填写入职日期")
    private LocalDate hireDate;
    private LocalDate leaveDate;
    /** 1-支付宝、2-微信、3-银行卡 */
    @NotNull(message = "请选择收款方式")
    @Min(1)
    @Max(3)
    private Integer payeeChannel;
    @NotBlank(message = "请填写户名")
    @Size(max = 50, message = "户名不能超过 50 字")
    private String payeeName;
    @Size(max = 50, message = "账号不能超过 50 字")
    private String payeeAccount;
    @Size(max = 100, message = "开户行不能超过 100 字")
    private String payeeBank;
    @Valid
    @NotEmpty(message = "请至少填写一个岗位")
    private List<Position> positions;

    @Data
    public static class Position {
        private Long id;
        /** 为空表示公共 */
        private Integer businessUnitId;
        @NotNull(message = "请选择职级")
        private Long gradeId;
        /** 1-按职级、2-固定总额 */
        @NotNull(message = "请选择计薪方式")
        @Min(1)
        @Max(2)
        private Integer payMode;
        @DecimalMin(value = "0", message = "金额不能为负")
        @Digits(integer = 16, fraction = 2, message = "金额最多两位小数")
        private BigDecimal fixedWage;
        /** 以下按人调整，为空取职级标准 */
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
        /** 月业绩目标按人调整，为空取职级 */
        @DecimalMin(value = "0", inclusive = false, message = "月业绩目标须大于 0")
        @Digits(integer = 16, fraction = 2, message = "金额最多两位小数")
        private BigDecimal monthlyTarget;
        private Boolean commissionEnabled;
        @NotNull(message = "请选择开始月份")
        @Pattern(regexp = "\\d{4}-(0[1-9]|1[0-2])", message = "开始月份格式不正确")
        private String startMonth;
        @Pattern(regexp = "\\d{4}-(0[1-9]|1[0-2])", message = "结束月份格式不正确")
        private String endMonth;
    }
}
