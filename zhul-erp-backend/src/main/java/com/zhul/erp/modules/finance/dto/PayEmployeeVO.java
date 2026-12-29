package com.zhul.erp.modules.finance.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/** 薪资档案；收款账号只有后四位。positions 只含当前用户能看的事业部 */
@Data
public class PayEmployeeVO {
    private Long id;
    private String name;
    private Long userId;
    private String userName;
    private Integer employmentType;
    private LocalDate hireDate;
    private LocalDate leaveDate;
    /** 是否在职（离职日期为空或还没到） */
    private Boolean active;
    private Integer payeeChannel;
    private String payeeName;
    /** 「**** 1234」 */
    private String payeeAccountMasked;
    private String payeeBank;
    private List<Position> positions;
    private LocalDateTime createTime;
    private String createBy;
    private LocalDateTime updateTime;
    private String updateBy;

    @Data
    public static class Position {
        private Long id;
        private Integer businessUnitId;
        /** 事业部名称；公共为「公共」 */
        private String businessUnitName;
        private Long gradeId;
        private String gradeCode;
        private String gradeName;
        private Integer payMode;
        private BigDecimal fixedWage;
        private BigDecimal baseWage;
        private BigDecimal manageAllowance;
        private BigDecimal overtimeAllowance;
        private BigDecimal seniorityAllowance;
        private BigDecimal secrecyWage;
        private BigDecimal fullAttendance;
        /** 每月工资（不含绩效）：固定总额，或按职级各项之和 */
        private BigDecimal monthlyWage;
        /** 按人调整的月业绩目标；为空取职级 */
        private BigDecimal monthlyTarget;
        private Boolean commissionEnabled;
        private String startMonth;
        private String endMonth;
    }
}
