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

/** 工资表（GZ）：一个事业部一个月一张 */
@Data
@TableName("pay_sheet")
public class PaySheetDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    /** 工资表编号（GZ + 年月日 + 3 位流水） */
    private String sheetNo;
    /** 事业部（department.id）；NULL 表示公共 */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private Integer businessUnitId;
    /** 工资所属月份（如 2026-12） */
    private String payMonth;
    /** 应到天数 */
    private BigDecimal dueDays;
    /** 人数 */
    private Integer headcount;
    /** 币种（固定人民币） */
    private String currencyCode;
    /** 工资合计（人民币，HALF_UP 两位） */
    private BigDecimal wageTotal;
    /** 提成合计（人民币，HALF_UP 两位） */
    private BigDecimal commissionTotal;
    /** 应发合计（人民币，HALF_UP 两位） */
    private BigDecimal grossTotal;
    /** 应扣合计（人民币，HALF_UP 两位） */
    private BigDecimal deductTotal;
    /** 代扣合计（人民币，HALF_UP 两位） */
    private BigDecimal withheldTotal;
    /** 实发合计（人民币，HALF_UP 两位） */
    private BigDecimal netTotal;
    /** 已发放（人民币，HALF_UP 两位） */
    private BigDecimal paidTotal;
    /** 系统算出的公司利润点（小数）；NULL 表示不是季度末月 */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private BigDecimal companyMargin;
    /** 状态（1-草稿、2-已确认、3-部分发放、4-已发放、9-已作废） */
    private Integer status;
    /** 确认工资时生成的费用单（fin_expense.id） */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private Long expenseId;
    /** 确认人 */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private Long settledBy;
    /** 确认时间 */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private LocalDateTime settledAt;
    /** 代扣款付款单（fin_payment.id） */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private Long withheldPaymentId;
    /** 作废原因 */
    private String voidReason;
    /** 备注 */
    private String remark;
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
