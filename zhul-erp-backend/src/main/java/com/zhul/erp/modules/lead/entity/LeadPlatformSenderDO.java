package com.zhul.erp.modules.lead.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/** 平台通知地址：平台发来的邮件只收这些地址的（openspec lead-intake「收件规则」） */
@Data
@TableName("lead_platform_sender")
public class LeadPlatformSenderDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    /** 平台（来源渠道字典） */
    private Integer channel;
    /** 通知地址（小写，逗号分隔） */
    private String addresses;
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
