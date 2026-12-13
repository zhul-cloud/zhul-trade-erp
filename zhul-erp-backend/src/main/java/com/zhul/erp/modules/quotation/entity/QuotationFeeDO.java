package com.zhul.erp.modules.quotation.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** 报价单费用行：不计入毛利率与净利润 */
@Data
@TableName("quotation_fee")
public class QuotationFeeDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private Long quotationId;
    private Integer versionNo;
    /** 1-当前版本 */
    private Integer isCurrent;
    private String feeName;
    /** 费用类型编码（字典 sales_fee_type，openspec fee-type-dictionary）；代收款行为空 */
    private String feeCode;
    /** 中文名快照（系统内显示）；feeName 为对客名称 */
    private String feeLabel;
    private BigDecimal amount;
    private BigDecimal amountCny;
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
