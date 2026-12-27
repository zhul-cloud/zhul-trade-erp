package com.zhul.erp.modules.crm.review.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/** 聊完马上给出的点评和英文回复，每次上传一行 */
@Data
@TableName("chat_review")
public class ChatReviewDO {

    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private Long uploadId;
    private Long customerId;
    private Long uploaderId;
    /** 状态（1-进行中、2-已完成、3-没有完成），同 ReviewConstants.AI_* */
    private Integer status;
    private Long aiTaskId;
    /** 跟进整理的AI任务，0 为没有提交成功 */
    private Long extractTaskId;
    /** 业务员能不能看点评，保存聊天时定下 */
    private Integer visible;
    private String checks;
    private String good;
    private String fix;
    private String reply;
    private String replyCn;
    private String objection;
    private LocalDateTime objectionAt;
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
