package com.zhul.erp.modules.lead.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDate;
import java.time.LocalDateTime;

/** 没收的平台邮件：只按地址和日期计数，不存内容 */
@Data
@TableName("lead_skipped_sender")
public class LeadSkippedSenderDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private String senderAddress;
    private LocalDate skipDate;
    private Integer mailCount;
    private LocalDateTime lastAt;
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
