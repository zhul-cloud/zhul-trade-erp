package com.zhul.erp.modules.listing.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/** 发品任务：本公司一个商品在一个平台上的发布记录 */
@Data
@TableName("listing_task")
public class ListingTaskDO {

    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private Long productId;
    /** 平台编码，见 MarketingPlatform */
    private String platform;
    /** 独立站任务的站点 id（website_site.id）；其他平台为 0，公司还没有站点时的旧独立站任务也为 0 */
    private Long siteId;
    /** 型号归并键，关联素材库 */
    private String assetKey;
    /** 1-待发布、2-已发布、3-已取消、7-待核实，其余见 ListingConstants */
    private Integer status;
    private String cancelReason;
    /** 参考素材的型号，为空表示用本型号素材 */
    private String refBrand;
    private String refModel;
    private String refBy;
    private LocalDateTime refTime;
    private String listingUrl;
    private String platformItemId;
    private String note;
    private String publishedBy;
    private LocalDateTime publishedAt;
    /** 照单发品的提交与核实 */
    private String submittedBy;
    private Long submittedUserId;
    private LocalDateTime submittedAt;
    private String verifiedBy;
    private LocalDateTime verifiedAt;
    /** 店铺已有同款：0-否、1-是 */
    private Integer storeExisting;
    /** 提交时平台显示的状态 */
    private String platformStatus;
    /** 发布时用的估算包装 JSON；为空表示不是估算或已更新 */
    private String packageEstimate;
    private LocalDateTime packageUpdatedAt;
    /** 最近一张独立站发布单 id */
    private Long releaseId;
    /** 独立站内容有更新：0-否、1-是 */
    private Integer siteOutdated;
    private String confirmedBy;
    private LocalDateTime confirmedAt;
    /** 发布或上次同步时该平台营销内容的写入时间 */
    private LocalDateTime contentAt;
    private String syncedBy;
    private LocalDateTime syncedAt;
    private String replacedBy;
    private LocalDateTime replacedAt;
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
