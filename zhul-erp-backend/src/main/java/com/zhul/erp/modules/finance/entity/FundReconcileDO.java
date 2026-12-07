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

/** 资金账户对账记录：差额生成对账调整流水 */
@Data
@TableName("fin_fund_reconcile")
public class FundReconcileDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private Integer accountId;
    private String currencyCode;
    private LocalDate reconcileDate;
    private BigDecimal actualBalance;
    private BigDecimal systemBalance;
    private BigDecimal diffAmount;
    private String note;
    /** 1-有效、2-作废 */
    private Integer status;
    private String voidReason;
    private LocalDateTime voidedAt;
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
