package com.zhul.erp.modules.lead.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/** 线索的原始邮件：收到后内容不改，只合并收件人 */
@Data
@TableName("lead_message")
public class LeadMessageDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    /** 首次收到它的收信邮箱（lead_mailbox.id） */
    private Long mailboxId;
    /** 去重标识：Message-ID 的 SHA-256；没有时取发件人、时间、主题、正文的摘要 */
    private String messageKey;
    /** 发件人显示名 */
    private String senderName;
    /** 发件人邮箱（小写） */
    private String senderAddress;
    /** 收信服务器是否验证通过发件域名（0-否、1-是） */
    private Integer senderVerified;
    /** 收件人与抄送邮箱（小写，逗号分隔；多个邮箱收到同一封时合并） */
    private String recipients;
    /** 邮件标题 */
    private String subject;
    /** 纯文字正文（网页格式的邮件转为文字，不含脚本与图片） */
    private String bodyText;
    /** 收到时间（北京时间） */
    private LocalDateTime receivedAt;
    /** 原始邮件的存储位置 */
    private String rawStorage;
    /** 原始邮件文件键 */
    private String rawFileKey;
    /** 附件（JSON 数组：storage、fileKey、fileName、fileSize） */
    private String attachments;
    /** 收信时命中的收件规则（lead_receive_rule.id；0-没有命中） */
    private Long ruleId;
    /** 最近一次翻译的 AI 任务；null 表示没翻译过 */
    private Long translateTaskId;
    /** 标题的中文译文 */
    private String subjectZh;
    /** 正文的中文译文；null 表示还没有译文 */
    private String bodyZh;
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
