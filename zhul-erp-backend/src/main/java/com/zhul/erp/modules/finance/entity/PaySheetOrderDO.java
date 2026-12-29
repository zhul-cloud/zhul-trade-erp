package com.zhul.erp.modules.finance.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

/** 计入季度提成的订单明细（计算时的快照） */
@Data
@TableName("pay_sheet_order")
public class PaySheetOrderDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    /** 工资表明细（pay_sheet_line.id） */
    private Long lineId;
    /** 销售订单（sales_order.id） */
    private Long soId;
    private String soNo;
    private LocalDate salesDate;
    /** 收入（人民币，HALF_UP 两位） */
    private BigDecimal revenue;
    /** 售后退款（人民币，HALF_UP 两位） */
    private BigDecimal refund;
    /** 计入提成的金额 = 收入 − 退款（人民币，HALF_UP 两位） */
    private BigDecimal amount;
    /** 计算时订单是否已结算（0-否、1-是） */
    private Integer settled;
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
