package com.zhul.erp.modules.finance.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.FieldStrategy;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

/** 兼职计件：一个询价任务、一个兼职记一件，审核通过时记下（openspec part-time-sourcing-settlement） */
@Data
@TableName("fin_part_time_piece")
public class PartTimePieceDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private Long taskId;
    private Long customerInquiryId;
    private Long userId;
    private LocalDate approvedDate;
    private LocalDateTime approvedAt;
    private Long reviewerId;
    /** 记件时的单价快照（人民币） */
    private BigDecimal unitPrice;
    /** 兼职结算单；为空表示未结算（作废结算单时清空，故 ALWAYS） */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private Long settlementId;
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
