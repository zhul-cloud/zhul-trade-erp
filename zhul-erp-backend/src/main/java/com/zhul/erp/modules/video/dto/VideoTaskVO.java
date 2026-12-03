package com.zhul.erp.modules.video.dto;

import lombok.Data;

import java.time.LocalDateTime;
import java.util.List;

/** 视频任务列表的一行 */
@Data
public class VideoTaskVO {
    private Long id;
    private Long productId;
    private String brand;
    private String model;
    private String productName;
    private String category;
    private Integer status;
    private String statusName;
    /** 排队中：在全服务器队列里的位置（从 1 起）；其他状态为空 */
    private Integer queuePosition;
    /** 排队中：按平均耗时估算的预计开始时间 */
    private LocalDateTime expectedAt;
    private String failReason;
    private String rejectReason;
    private Integer usedCount;
    private Integer imageCount;
    /** 其中来自实拍任务的张数 */
    private Integer shotCount;
    /** 已通过后又加入了图片：提示「有新素材，可重新生成」 */
    private Boolean newMaterial;
    /** 选用图片的前 3 张（列表缩略图），按排序 */
    private List<Long> thumbnailIds;
    /** 已通过的竖屏视频与封面（列表缩略图，点击播放） */
    private Long videoAttachmentId;
    private Long coverAttachmentId;
    private LocalDateTime createTime;
    private String createBy;
    private LocalDateTime updateTime;
    private String updateBy;
}
