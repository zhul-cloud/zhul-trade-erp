package com.zhul.erp.modules.crm.review.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.FieldStrategy;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDate;
import java.time.LocalDateTime;

/** 复盘定下的计划：业务员的明日计划、负责人自己的介入 */
@Data
@TableName("daily_review_plan")
public class ReviewPlanDO {

    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private Long reviewId;
    /** 类别（1-业务员的明日计划、2-负责人介入、3-系统挑选、4-业务员提的明天想跟） */
    private Integer kind;
    /** 谁定的（1-负责人、2-系统、3-业务员本人） */
    private Integer source;
    private Long executorId;
    private Long assignedBy;
    /** 类型（1-报价、2-催付款、3-跟进客户、4-补聊天、5-其他） */
    private Integer type;
    private String content;
    /** 客户ID，JSON数组 */
    private String customerIds;
    private Long itemId;
    private LocalDate planDate;
    /** 状态（1-草稿、2-进行中、3-做了、4-没做、5-已顺延、6-已取消） */
    private Integer status;
    /** 是否人工改过或手动加（0-否、1-是） */
    private Integer edited;
    /** 计划确定时间 */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private LocalDateTime effectiveAt;
    /** 判断方式（0-未判断、1-系统、2-人工） */
    private Integer judgedBy;
    private String basis;
    /** 做了的凭据（0-没有、1-有聊天、2-有单据、3-电话） */
    private Integer evidenceType;
    /** 聊天为上传ID，电话为跟进记录ID，单据为单据ID */
    private Long evidenceId;
    /** 系统挑选时的依据，ItemEvidence 的 JSON */
    private String detail;
    /** 今天不联系（0-没选、1-客户约了别的时间、2-客户已回绝、3-今天来不及、4-其他） */
    private Integer skipReason;
    private String skipNote;
    /** 客户约的日期，之前系统不再挑这位客户 */
    private LocalDate skipUntil;
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private LocalDateTime doneAt;
    private Long checkedReviewId;
    private Long postponedFrom;
    private Integer dayNo;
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
