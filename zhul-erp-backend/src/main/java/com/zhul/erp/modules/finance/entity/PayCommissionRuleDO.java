package com.zhul.erp.modules.finance.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** 季度提成规则（按生效季度分版本） */
@Data
@TableName("pay_commission_rule")
public class PayCommissionRuleDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    /** 生效季度（如 2026Q4） */
    private String startQuarter;
    /** 利润点门槛（小数，0.2 = 20%） */
    private BigDecimal marginThreshold;
    /** 低于门槛时全职下调（小数） */
    private BigDecimal fullCut;
    /** 低于门槛时兼职下调（小数） */
    private BigDecimal partCut;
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
