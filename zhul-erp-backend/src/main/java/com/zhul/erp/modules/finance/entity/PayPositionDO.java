package com.zhul.erp.modules.finance.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.FieldStrategy;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** 岗位（一人可在多个事业部各有一个） */
@Data
@TableName("pay_position")
public class PayPositionDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    /** 员工（pay_employee.id） */
    private Long employeeId;
    /** 事业部（department.id）；NULL 表示公共 */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private Integer businessUnitId;
    /** 职级（pay_grade.id） */
    private Long gradeId;
    /** 计薪方式（1-按职级、2-固定总额） */
    private Integer payMode;
    /** 固定总额（人民币） */
    private BigDecimal fixedWage;
    /** 基本工资按人调整（人民币）；NULL 表示取职级标准 */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private BigDecimal baseWage;
    /** 管理津贴按人调整（人民币）；NULL 表示取职级标准 */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private BigDecimal manageAllowance;
    /** 加班津贴按人调整（人民币）；NULL 表示取职级标准 */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private BigDecimal overtimeAllowance;
    /** 资历津贴按人调整（人民币）；NULL 表示取职级标准 */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private BigDecimal seniorityAllowance;
    /** 保密工资按人调整（人民币）；NULL 表示取职级标准 */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private BigDecimal secrecyWage;
    /** 全勤奖按人调整（人民币）；NULL 表示取职级标准 */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private BigDecimal fullAttendance;
    /** 月业绩目标按人调整（人民币）；NULL 表示取职级 */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private BigDecimal monthlyTarget;
    /** 参与提成（0-否、1-是） */
    private Integer commissionEnabled;
    /** 开始月份（如 2026-12） */
    private String startMonth;
    /** 结束月份；NULL 表示未结束 */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private String endMonth;
    private LocalDateTime deletedAt;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createTime;
    @TableField(fill = FieldFill.INSERT)
    private String createBy;
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updateTime;
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private String updateBy;
}
