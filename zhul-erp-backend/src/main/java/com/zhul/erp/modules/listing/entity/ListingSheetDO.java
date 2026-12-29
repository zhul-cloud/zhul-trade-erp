package com.zhul.erp.modules.listing.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/** 发品单 */
@Data
@TableName("listing_sheet")
public class ListingSheetDO {

    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private Long taskId;
    private Long categoryId;
    /** 1-待完善、2-待审核、3-已审核 */
    private Integer status;
    private String overrides;
    private String aiValues;
    private String confirms;
    private String images;
    private String snapshot;
    private Integer missingCount;
    private Integer confirmCount;
    private Long aiTaskId;
    private LocalDateTime contentAt;
    private String reviewedBy;
    private LocalDateTime reviewedAt;
    private String backReason;
    private Long claimedBy;
    private LocalDateTime claimedAt;
    private String progress;
    private String problem;
    private String returnReason;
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
