package com.zhul.erp.modules.crm.followup.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDate;
import java.time.LocalDateTime;

/** 客户跟进记录：业务员记的跟进与系统事件，只增不改（design D8） */
@Data
@TableName("customer_followup")
public class CustomerFollowupDO {

    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private Integer recordType;
    /** 是否快速记录（0-否、1-是） */
    private Integer quick;
    /** 实际沟通日期，快速记录时填写 */
    private LocalDate contactDate;
    private Long customerId;
    private Long followupItemId;
    private Integer targetType;
    private Long targetId;
    private Long opportunityId;
    private String title;
    private Integer situation;
    private String blockerCode;
    private String nextAction;
    private LocalDate nextActionDate;
    private Integer channel;
    /** 客户原话，电话或当面沟通时填写 */
    private String customerWords;
    private String rawContent;
    private String aiSummary;
    private Long aiTaskId;
    /** 关联的聊天上传（openspec chat-upload），没有为空 */
    private Long chatUploadId;
    private String stageBefore;
    private String stageAfter;
    private LocalDate expectedPayDate;
    private Integer noticeMask;
    private LocalDate etaDate;
    private Integer receiptAnswer;
    private Integer useAnswer;
    private String issueTypes;
    private Integer satisfaction;
    private String dissatisfiedReason;
    private Integer reviewStatus;
    private String reviewPlatform;
    private Integer accountAnswer;
    private String crossCategory;
    private String noNeedReason;
    private Integer quarterReview;
    private LocalDate dueDate;
    /** 主动开发的触达结果与采购信号（第四期 design D6） */
    private Integer touchResult;
    private String signalText;
    /** 写入档案的字段，JSON 数组：field、label、value */
    private String profileFields;
    private Long operatorId;
    private String idempotencyKey;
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
