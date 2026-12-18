package com.zhul.erp.modules.lead.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDate;
import java.time.LocalDateTime;

/** 「不收」规则每天挡掉的封数：不记录发件人和内容 */
@Data
@TableName("lead_receive_rule_hit")
public class LeadReceiveRuleHitDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private Long ruleId;
    private LocalDate hitDate;
    private Integer mailCount;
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
