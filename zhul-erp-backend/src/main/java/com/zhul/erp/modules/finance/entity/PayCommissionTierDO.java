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

/** 季度提成档位 */
@Data
@TableName("pay_commission_tier")
public class PayCommissionTierDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    /** 提成规则（pay_commission_rule.id） */
    private Long ruleId;
    /** 季度销售额下限（人民币，含） */
    private BigDecimal salesFrom;
    /** 季度销售额上限（人民币，不含）；NULL 表示不封顶 */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private BigDecimal salesTo;
    /** 全职提成比例（小数） */
    private BigDecimal fullRate;
    /** 兼职提成比例（小数） */
    private BigDecimal partRate;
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
