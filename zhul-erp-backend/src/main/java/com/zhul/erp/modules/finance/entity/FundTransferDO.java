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

/** 转账单（ZZ）：同币种资金账户之间调拨 */
@Data
@TableName("fin_fund_transfer")
public class FundTransferDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private String transferNo;
    private LocalDate transferDate;
    private Integer outAccountId;
    private Integer inAccountId;
    private String currencyCode;
    private BigDecimal amount;
    private String remark;
    /** 1-有效、2-作废 */
    private Integer status;
    private String voidReason;
    private LocalDateTime voidedAt;
    private Long operatorId;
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
