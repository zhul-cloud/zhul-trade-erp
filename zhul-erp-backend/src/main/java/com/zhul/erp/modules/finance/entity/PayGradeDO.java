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

/** 职级标准 */
@Data
@TableName("pay_grade")
public class PayGradeDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    /** 职级代码（如 P1、M3，租户内唯一） */
    private String code;
    /** 职务名称 */
    private String name;
    /** 通道（1-专业线、2-管理线、3-其他） */
    private Integer track;
    /** 基本工资（人民币，HALF_UP 两位） */
    private BigDecimal baseWage;
    /** 管理津贴（人民币，HALF_UP 两位） */
    private BigDecimal manageAllowance;
    /** 加班津贴（人民币，HALF_UP 两位） */
    private BigDecimal overtimeAllowance;
    /** 资历津贴（人民币，HALF_UP 两位） */
    private BigDecimal seniorityAllowance;
    /** 保密工资（人民币，HALF_UP 两位） */
    private BigDecimal secrecyWage;
    /** 全勤奖（人民币，HALF_UP 两位） */
    private BigDecimal fullAttendance;
    /** 绩效上限（人民币，HALF_UP 两位） */
    private BigDecimal performanceCap;
    /** 月业绩目标（人民币）；NULL 表示没有目标，绩效默认达标 */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private BigDecimal monthlyTarget;
    /** 晋升条件（只作参考） */
    private String promoteNote;
    /** 降级条件（只作参考） */
    private String demoteNote;
    /** 状态（0-停用、1-启用） */
    private Integer status;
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
