package com.zhul.erp.modules.system.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** 资金账户的币种与期初余额 */
@Data
@TableName("fin_fund_account_currency")
public class FundAccountCurrencyDO {
    @TableId(type = IdType.AUTO)
    private Integer id;
    private Integer tenantId;
    private Integer accountId;
    private String currencyCode;
    /** 资金起算日当天开始时的期初余额（原币） */
    private BigDecimal openingBalance;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createTime;
    @TableField(fill = FieldFill.INSERT)
    private String createBy;
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updateTime;
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private String updateBy;
}
