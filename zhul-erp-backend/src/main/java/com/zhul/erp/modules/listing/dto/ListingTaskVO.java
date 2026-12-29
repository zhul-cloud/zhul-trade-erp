package com.zhul.erp.modules.listing.dto;

import lombok.Data;

import java.time.LocalDateTime;

/** 发品任务（列表行与详情页头） */
@Data
public class ListingTaskVO {
    private Long id;
    private Long productId;
    private String brand;
    private String model;
    private String productName;
    private String category;
    private String platform;
    /** 平台名；独立站为「独立站 · 站点名」 */
    private String platformLabel;
    /** 独立站任务的站点，其他平台为 0 */
    private Long siteId;
    /** 1-待发布、2-已发布、3-已取消、4-发布中、5-已上线待确认、6-资料待补、7-待核实 */
    private Integer status;
    private String statusName;
    private String cancelReason;
    /** 三个提醒：素材待补、内容有更新、待替换素材 */
    private Boolean needMedia;
    private Boolean contentUpdated;
    private Boolean needReplace;
    /** 本型号用于发品的图片数、视频数 */
    private Integer imageCount;
    private Integer videoCount;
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
    /** 最近一张独立站发布单 */
    private Long releaseId;
    private String confirmedBy;
    private LocalDateTime confirmedAt;
    private String syncedBy;
    private LocalDateTime syncedAt;
    private String replacedBy;
    private LocalDateTime replacedAt;
    /** 发品单：none 没有、level1 商品在一级品类、pending 类目没有属性表、ready 有 */
    private String sheetMode;
    /** 1-待完善、2-待审核、3-已审核；还没建单为空 */
    private Integer sheetStatus;
    private Integer sheetMissing;
    /** 执行人报了问题，等运营处理 */
    private boolean sheetProblem;
    private String claimedByName;
    /** 正在发布的人；已提交、已发布的是当时提交的人 */
    private String executorName;
    private LocalDateTime claimedAt;
    private String submittedBy;
    private LocalDateTime submittedAt;
    private boolean storeExisting;
    private String platformStatus;
    private String verifiedBy;
    private LocalDateTime verifiedAt;
    private LocalDateTime createTime;
    private String createBy;
    private LocalDateTime updateTime;
    private String updateBy;
}
