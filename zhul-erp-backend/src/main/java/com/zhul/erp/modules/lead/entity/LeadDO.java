package com.zhul.erp.modules.lead.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/** 线索：识别、匹配、建议与最终处理结果（openspec lead-intake） */
@Data
@TableName("sales_lead")
public class LeadDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    /** 原始邮件（lead_message.id），一封邮件一条线索 */
    private Long messageId;
    /** 状态（1-识别中、2-待处理、3-已建单、4-已提醒、5-已忽略） */
    private Integer status;
    /** 是否归在「建议忽略」（0-否、1-是；不计入待处理数量） */
    private Integer suggestIgnore;
    /** 来源渠道（字典 crm_source_channel，0-未识别） */
    private Integer channel;
    /** 类型（0-未识别、1-新询盘、2-客户回复、3-平台通知、4-广告、5-其他） */
    private Integer leadType;
    /** 识别失败（0-否、1-是；界面标「未识别」） */
    private Integer recognizeFailed;
    /** 最近一次提取任务（ai_task.id），只认它的结果 */
    private Long aiTaskId;
    /** 提取结果（JSON，每项含 value 与原文依据 evidence） */
    private String extracted;
    /** 联系人（列表与搜索用） */
    private String contactName;
    /** 公司（列表与搜索用） */
    private String companyName;
    /** 需求内容 */
    private String demandSummary;
    /** AI 中文总结（以原文为准；空为没有） */
    private String summary;
    /** 有没有具体需求（0-否、1-是） */
    private Integer hasDemand;
    /** 邮件内容（0-未判断、1-具体询价、2-只留联系方式、3-一般咨询） */
    private Integer contentKind;
    /** 匹配结果（0-未识别、1-已有客户、2-公海客户、3-疑似重复、4-新客户） */
    private Integer matchType;
    /** 匹配到的客户（已有客户、公海客户时有值） */
    private Long matchCustomerId;
    /** 匹配依据与候选客户（JSON） */
    private String matchDetail;
    /** 建议动作（0-无、1-建客户商机询盘、2-建客户商机、3-建询盘、4-只提醒、5-忽略） */
    private Integer suggestAction;
    /** 建议负责人（0-没有） */
    private Long suggestOwnerId;
    /** 负责人（0-未分配） */
    private Long ownerId;
    /** 最终动作（取值同建议动作，0-未处理） */
    private Integer finalAction;
    /** 最终的客户 */
    private Long customerId;
    /** 建立的商机 */
    private Long opportunityId;
    /** 建立的询盘单 */
    private Long customerInquiryId;
    /** 忽略原因（0-无、1-广告、2-平台通知、3-重复、4-无效询盘、5-其他） */
    private Integer ignoreReason;
    /** 忽略说明（选填） */
    private String ignoreNote;
    /** 确认时改了动作（0-否、1-是） */
    private Integer actionChanged;
    /** 确认时改了客户（0-否、1-是） */
    private Integer customerChanged;
    /** 确认时改了负责人（0-否、1-是） */
    private Integer ownerChanged;
    /** 处理人 */
    private Long handledBy;
    /** 处理时间 */
    private LocalDateTime handledAt;
    /** 自动处理的类别（0-不是自动处理，其余见 LeadAutoClass） */
    private Integer autoClass;
    /** 自动处理时间，撤销后保留 */
    private LocalDateTime autoProcessedAt;
    /** 自动处理被撤销的时间 */
    private LocalDateTime autoUndoneAt;
    /** 自动处理没有完成的原因 */
    private String autoFailReason;
    /** 邮件收到时间 */
    private LocalDateTime receivedAt;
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
