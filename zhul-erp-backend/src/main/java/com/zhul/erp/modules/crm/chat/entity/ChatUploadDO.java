package com.zhul.erp.modules.crm.chat.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDate;
import java.time.LocalDateTime;

/** 一次聊天上传：截图或导出文件，状态见 ChatConstants */
@Data
@TableName("customer_chat_upload")
public class ChatUploadDO {

    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private Long customerId;
    /** 渠道（1-WhatsApp、2-阿里巴巴国际站、3-中国制造网、4-其他） */
    private Integer channel;
    /** 方式（1-截图、2-导出文件） */
    private Integer method;
    /** 状态（1-识别中、2-待核对、3-已保存、4-识别失败、5-已放弃、6-已撤销） */
    private Integer status;
    /** 截图日期，用来换算「今天、昨天、星期几」；导出文件为 NULL */
    private LocalDate shotDate;
    /** 截图或导出文件的附件ID，按聊天先后排列 */
    private String fileIds;
    /** 导出文件里哪个名字是我方，下次上传默认选它；不需要选的为空 */
    private String mineName;
    /** 识别出的对方名称 */
    private String contactName;
    /** 识别出的对方电话 */
    private String contactPhone;
    /** 识别原始结果，核对时的修改不写回这里 */
    private String rawResult;
    /** AI任务ID，关联ai_task.id，0 为没有用 AI */
    private Long aiTaskId;
    /** 失败原因编码（AI_UNAVAILABLE-暂时不能识别、NOT_CHAT-有图片不是聊天、FAILED-识别失败） */
    private String failCode;
    /** 失败原因说明 */
    private String failReason;
    /** 不像聊天的截图序号，逗号分隔 */
    private String failImages;
    /** 保存的消息条数 */
    private Integer messageCount;
    /** 以前上传过、保存时跳过的条数 */
    private Integer skippedCount;
    /** 核对时改过的条数 */
    private Integer editedCount;
    /** 核对时删除的条数 */
    private Integer deletedCount;
    /** 保存的消息最早日期 */
    private LocalDate dateFrom;
    /** 保存的消息最晚日期 */
    private LocalDate dateTo;
    /** 上传人，关联user_basic.id */
    private Long uploaderId;
    /** 核对保存时间 */
    private LocalDateTime savedAt;
    /** 撤销时间 */
    private LocalDateTime revokedAt;
    /** 撤销人，关联user_basic.id */
    private Long revokedBy;
    /** 幂等键，防重复提交 */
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
