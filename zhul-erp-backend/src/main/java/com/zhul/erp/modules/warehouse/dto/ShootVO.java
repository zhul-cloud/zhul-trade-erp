package com.zhul.erp.modules.warehouse.dto;

import lombok.Data;
import java.time.LocalDateTime;
import java.util.List;

/** 实拍任务详情 */
@Data
public class ShootVO {
    private ShootListVO task;
    /** 本任务的素材（复用时为被复用任务的素材） */
    private List<Media> media;
    /** 营销实拍进入的视频任务（openspec shoot-to-video）；没有对应商品或还没有视频任务时为空 */
    private Video video;

    @Data
    public static class Video {
        private Long id;
        private Integer status;
        private String statusName;
        /** 这个任务的营销实拍在视频任务里的张数 */
        private Integer count;
        /** 已通过后又加入了图片 */
        private Boolean newMaterial;
    }

    @Data
    public static class Media {
        private Long id;
        private Long attachmentId;
        /** 1-拆箱视频、2-验货视频、3-实物图 */
        private Integer mediaType;
        private Integer kind;
        private String fileName;
        private Long fileSize;
        private String contentType;
        private LocalDateTime createTime;
    }
}
