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

/** 每日复盘：每人每天一份 */
@Data
@TableName("daily_review")
public class DailyReviewDO {

    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private Long ownerId;
    private LocalDate reviewDate;
    /** 生成时的方式（1-参加复盘、2-单独看） */
    private Integer mode;
    /** 统计时段开始（不含） */
    private LocalDateTime periodStart;
    /** 统计时段结束（含） */
    private LocalDateTime periodEnd;
    /** 已读取的聊天保存时间上限 */
    private LocalDateTime chatUntil;
    /** 状态（1-待复盘、2-已完成） */
    private Integer status;
    /** 各步统计 JSON，见 ReviewStats */
    private String stats;
    /** 按规则拼出的一句话结论 */
    private String ruleConclusion;
    /** AI 写的一句话结论，没有为空 */
    private String conclusion;
    private Long aiTaskId;
    /** AI状态（0-未提交、1-进行中、2-已完成、3-没有完成） */
    private Integer aiStatus;
    private Long completedBy;
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private LocalDateTime completedAt;
    private Integer version;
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
