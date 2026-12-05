package com.zhul.erp.modules.inquiry.sourcing.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/** 询价任务：按品牌 + 品类拆出的分配单元，只引用型号明细 */
@Data
@TableName("sourcing_task")
public class SourcingTaskDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private String taskCode;
    private Long customerInquiryId;
    private String brand;
    private String brandKey;
    private String category;
    /** 一级品类ID；型号没关联品类时为空 */
    private Long categoryId;
    private Integer itemCount;
    private Integer urgent;
    /** 见 InquiryConstants.TASK_* */
    private Integer status;
    private LocalDateTime firstAssignedAt;
    private LocalDateTime completedAt;
    private Integer returnReason;
    private String returnNote;
    /** 待业务核实（0/1）：采购以型号存疑退回、业务员还没核实；为 1 时在「已退回」，不参与分配 */
    private Integer awaitingVerify;
    private Long returnedBy;
    private LocalDateTime returnedAt;
    /** 待业务处理的流转时间 */
    private LocalDateTime salesDeadline;
    /** 最近一次进入待分配的时间 */
    private LocalDateTime poolEnteredAt;
    /** 延后到哪天：大于今天时不进待分配列表、不参与分配；当天回到待分配（spec inquiry/sourcing-task「延后分配」） */
    private java.time.LocalDate deferUntil;
    private String deferReason;
    private Long deferBy;
    private LocalDateTime deferTime;
    /** 业务员自询中（0-否、1-是） */
    private Integer salesHandling;
    /** 历史迁移（0-否、1-是）；迁移数据只读，见 MigratedGuard */
    private Integer migrated;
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
