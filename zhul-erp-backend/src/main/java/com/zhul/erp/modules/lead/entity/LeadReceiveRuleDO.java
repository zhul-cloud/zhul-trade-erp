package com.zhul.erp.modules.lead.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/** 收件规则：按发件地址或域名决定收不收、怎么收（openspec lead-intake-rules「收件规则」） */
@Data
@TableName("lead_receive_rule")
public class LeadReceiveRuleDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    /** 匹配方式（1-发件地址、2-发件域名，含子域名） */
    private Integer matchType;
    /** 发件地址或域名（小写） */
    private String matchValue;
    /** 动作（1-固定询盘来源、2-不收、3-平台通知） */
    private Integer action;
    /** 平台（仅平台通知；其他为 0） */
    private Integer platformChannel;
    /** 预设客户（仅固定询盘来源；0-不预设） */
    private Long customerId;
    /** 预设负责人（仅固定询盘来源；0-不预设） */
    private Long ownerId;
    /** 预设来源渠道（仅固定询盘来源；0-不预设） */
    private Integer channel;
    private String remark;
    /** 从哪条线索添加的（0-在收信设置里添加） */
    private Long sourceLeadId;
    /** 状态（0-停用、1-启用） */
    private Integer status;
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
