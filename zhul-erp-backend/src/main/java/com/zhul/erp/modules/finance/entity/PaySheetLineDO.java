package com.zhul.erp.modules.finance.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.FieldStrategy;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

/** 工资表逐人明细（数值快照） */
@Data
@TableName("pay_sheet_line")
public class PaySheetLineDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    /** 工资表（pay_sheet.id） */
    private Long sheetId;
    /** 员工（pay_employee.id） */
    private Long employeeId;
    /** 岗位（pay_position.id） */
    private Long positionId;
    /** 姓名（快照） */
    private String employeeName;
    /** 用工（1-全职、2-兼职，快照） */
    private Integer employmentType;
    /** 职级代码（快照） */
    private String gradeCode;
    /** 职务名称（快照） */
    private String gradeName;
    /** 计薪方式（1-按职级、2-固定总额，快照） */
    private Integer payMode;
    /** 固定总额（人民币，HALF_UP 两位） */
    private BigDecimal fixedWage;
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
    /** 绩效奖金（人民币，HALF_UP 两位） */
    private BigDecimal performance;
    /** 绩效上限（快照，只用于提示）（人民币，HALF_UP 两位） */
    private BigDecimal performanceCap;
    /** 当月业绩（人民币，HALF_UP 两位）；NULL 表示没有系统账号或不计绩效 */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private BigDecimal monthSales;
    /** 计算时的月业绩目标（人民币）；NULL 表示没有目标 */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private BigDecimal monthTarget;
    /** 计算时的绩效达标线（小数） */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private BigDecimal performanceLine;
    /** 系统判断绩效是否达标（0-否、1-是）；NULL 表示还没计算或不计绩效 */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private Integer performanceSys;
    /** 绩效奖金是否手工改过（0-否、1-是）；手工改过的重新计算时保留 */
    private Integer performanceManual;
    /** 工资合计（人民币，HALF_UP 两位） */
    private BigDecimal wage;
    /** 参与提成（0-否、1-是，快照） */
    private Integer commissionEnabled;
    /** 采用的提成规则（pay_commission_rule.id） */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private Long commissionRuleId;
    /** 系统算出的季度销售额（人民币） */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private BigDecimal sysSales;
    /** 系统算出的提成比例（小数） */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private BigDecimal sysRate;
    /** 采用的季度销售额（人民币） */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private BigDecimal sales;
    /** 采用的利润点（小数） */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private BigDecimal margin;
    /** 采用的提成比例（小数） */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private BigDecimal rate;
    /** 季度订单数 */
    private Integer orderCount;
    /** 其中未结算订单数 */
    private Integer unsettledCount;
    /** 未结算订单收入（人民币，HALF_UP 两位） */
    private BigDecimal unsettledAmount;
    /** 改提成的原因 */
    private String commissionNote;
    /** 提成（人民币，HALF_UP 两位） */
    private BigDecimal commission;
    /** 其他应发（人民币，HALF_UP 两位） */
    private BigDecimal otherPay;
    /** 其他应发说明 */
    private String otherPayNote;
    /** 应发合计（人民币，HALF_UP 两位） */
    private BigDecimal gross;
    /** 应到天数 */
    private BigDecimal dueDays;
    /** 实际出勤 */
    private BigDecimal actualDays;
    /** 缺勤扣款（人民币，HALF_UP 两位） */
    private BigDecimal absence;
    /** 缺勤扣款是否手工填（0-否、1-是） */
    private Integer absenceManual;
    /** 改缺勤扣款的原因 */
    private String absenceNote;
    /** 其他扣款（人民币，HALF_UP 两位） */
    private BigDecimal otherDeduct;
    /** 其他扣款原因 */
    private String otherDeductNote;
    /** 代扣社保（人民币，HALF_UP 两位） */
    private BigDecimal social;
    /** 代扣公积金（人民币，HALF_UP 两位） */
    private BigDecimal housingFund;
    /** 代扣个税（人民币，HALF_UP 两位） */
    private BigDecimal tax;
    /** 应扣合计（人民币，HALF_UP 两位） */
    private BigDecimal deduct;
    /** 实发工资（人民币，HALF_UP 两位） */
    private BigDecimal net;
    /** 发放的付款单（fin_payment.id）；NULL 表示未发放 */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private Long paymentId;
    /** 发放日期 */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private LocalDate payDate;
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
