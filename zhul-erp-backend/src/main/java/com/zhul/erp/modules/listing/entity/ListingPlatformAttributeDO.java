package com.zhul.erp.modules.listing.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/** 平台类目的属性 */
@Data
@TableName("listing_platform_attribute")
public class ListingPlatformAttributeDO {

    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private Long categoryId;
    private String attrKey;
    private String label;
    /** single-单选、multiple-多选、text-文本 */
    private String control;
    private Integer required;
    /** 选项 JSON：[{value, disabled}] */
    @TableField("`options`")
    private String options;
    private Integer maxLength;
    private String hint;
    /** 对应的商品规格名称，逗号分隔 */
    private String matchSpecs;
    /** spec、model、brand、origin、condition */
    private String sourceType;
    private Integer sortOrder;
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
