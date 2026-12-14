package com.zhul.erp.modules.delivery.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.FieldStrategy;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/** 打包照片归到哪一箱；没有记录的打包照片为未归箱（openspec sales-shipping-workbench） */
@Data
@TableName("packing_photo_slot")
public class PackingPhotoSlotDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private Long attachmentId;
    /** 照片所挂的销售出库单（合并打包为组内第一张） */
    private Long outboundId;
    /** 1-箱照、2-整批合照 */
    private Integer slot;
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private Integer boxNo;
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
