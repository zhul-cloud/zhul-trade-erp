package com.zhul.erp.modules.crm.review.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** 每日复盘设置，每公司一行 */
@Data
@TableName("daily_review_setting")
public class ReviewSettingDO {

    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    /** 截止时间 HH:mm */
    private String cutoffTime;
    /** 复盘日，逗号分隔（1-周一 … 7-周日） */
    private String reviewDays;
    /** 报价金额门槛 */
    private BigDecimal quoteThreshold;
    private String thresholdCurrency;
    private Integer quoteIdleDays;
    private Integer piIdleDays;
    private Integer observeDays;
    /** 点评给谁看（1-只给负责人、2-也给业务员） */
    private Integer chatReviewTo;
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
