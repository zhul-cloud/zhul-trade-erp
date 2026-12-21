package com.zhul.erp.modules.crm.chat.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDate;
import java.time.LocalDateTime;

/** 核对后保存的一条聊天消息，保存后不再修改 */
@Data
@TableName("customer_chat_message")
public class ChatMessageDO {

    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private Long customerId;
    /** 上传ID，关联customer_chat_upload.id */
    private Long uploadId;
    /** 渠道（1-WhatsApp、2-阿里巴巴国际站、3-中国制造网、4-其他） */
    private Integer channel;
    /** 来源（1-业务员上传） */
    private Integer source;
    /** 谁说的（1-客户、2-我方） */
    private Integer direction;
    /** 聊天日期 */
    private LocalDate chatDate;
    /** 聊天时间 HH:mm，截图里看不到时为空 */
    private String chatTime;
    /** 只用于排序：没有时间的消息取同一天前一条的时间，不对外显示 */
    private String sortTime;
    /** 在这次上传里的顺序号 */
    private Integer seq;
    /** 内容原文 */
    private String content;
    /** 引用的上一条内容 */
    private String quote;
    /** 内容类型（1-文字、2-图片、3-文件、4-语音、5-其他） */
    private Integer contentType;
    /** 是否没截全（0-否、1-是） */
    private Integer truncated;
    /** 核对时是否改过（0-否、1-是） */
    private Integer edited;
    /** 改过的消息识别出的原内容（谁说的、日期、时间、内容） */
    private String original;
    /** 所在截图或导出文件，关联biz_attachment.id */
    private Long attachmentId;
    /** 规整后内容的摘要，用来提示可能已上传过 */
    private String contentKey;
    /** 去重键；没有时间的消息与已撤销的消息为 NULL */
    private String dedupKey;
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
