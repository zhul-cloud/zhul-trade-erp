package com.zhul.erp.modules.system.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/** 资金账户的默认用途：1-默认收款方式（付款方式编码）、2-默认付款场景 */
@Data
@TableName("fin_fund_account_default")
public class FundAccountDefaultDO {
    @TableId(type = IdType.AUTO)
    private Integer id;
    private Integer tenantId;
    private Integer accountId;
    private Integer purpose;
    private String code;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createTime;
    @TableField(fill = FieldFill.INSERT)
    private String createBy;
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updateTime;
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private String updateBy;
}
