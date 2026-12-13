package com.zhul.erp.modules.sales.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** PI 费用行（挂在版本上，不计入毛利率与净利润） */
@Data
@TableName("proforma_invoice_fee")
public class PiFeeDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private Long piId;
    private Long versionId;
    private String feeName;
    /** 费用类型编码（字典 sales_fee_type，openspec fee-type-dictionary）；代收款行为空 */
    private String feeCode;
    /** 中文名快照（系统内显示）；feeName 为对客名称 */
    private String feeLabel;
    /** 1-普通费用、2-代收款（客户请我们多做、收到后转回给客户，不计入销售额） */
    private Integer feeType;
    private BigDecimal amount;
    private BigDecimal amountCny;
    private String remark;
    private Integer sortOrder;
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
