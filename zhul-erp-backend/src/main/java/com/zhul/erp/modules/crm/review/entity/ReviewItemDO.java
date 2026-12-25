package com.zhul.erp.modules.crm.review.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.FieldStrategy;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** 五步里的条目与负责人的决定 */
@Data
@TableName("daily_review_item")
public class ReviewItemDO {

    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private Long reviewId;
    /** 步骤（1-检查承诺、3-推进大单、4-跟进新客、5-点评聊天） */
    private Integer step;
    private String reasonCode;
    /** 同一份复盘里的条目标识，更新时据此保留决定 */
    private String itemKey;
    private Long customerId;
    private Long opportunityId;
    private Long planId;
    private String docType;
    private Long docId;
    private String currencyCode;
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private BigDecimal amount;
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private BigDecimal exchangeRate;
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private BigDecimal amountCny;
    /** 依据 JSON，见 ItemEvidence */
    private String evidence;
    private Integer suggestType;
    private String suggestText;
    private Integer sortNo;
    private String decision;
    private String decisionNote;
    private Long decidedBy;
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private LocalDateTime decidedAt;
    /** 更新后是否已解决（0-否、1-是） */
    private Integer resolved;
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
