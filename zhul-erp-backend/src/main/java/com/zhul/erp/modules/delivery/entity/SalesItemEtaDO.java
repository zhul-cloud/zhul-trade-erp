package com.zhul.erp.modules.delivery.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.FieldStrategy;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDate;
import java.time.LocalDateTime;

/** 订单型号行给客户的预计到货：风险天数与手填日期（openspec sales-shipping-workbench） */
@Data
@TableName("sales_item_eta")
public class SalesItemEtaDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private Long soItemId;
    /** 风险天数（0-90） */
    private Integer bufferDays;
    /** 手填的预计到货日期；为空表示按推算 */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private LocalDate manualDate;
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
