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

/** 资金流水：单据保存、作废时自动生成；金额收入为正、支出为负 */
@Data
@TableName("fin_fund_txn")
public class FundTxnDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private Integer accountId;
    private String currencyCode;
    private LocalDate txnDate;
    private BigDecimal amount;
    /** 类型，见 FundConstants.TXN_* */
    private Integer txnType;
    /** 来源单据类型：SK、PY、TK、JH、ZZ、DZ */
    private String sourceType;
    private Long sourceId;
    private String sourceNo;
    private Integer businessUnitId;
    private String counterparty;
    private String note;
    /** 冲销的流水 ID；冲销流水才有 */
    private Long reversalOf;
    /** 是否已被冲销（0-否、1-是） */
    private Integer reversed;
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
