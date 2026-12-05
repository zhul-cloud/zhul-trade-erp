package com.zhul.erp.modules.warehouse.dto;

import lombok.Data;

import java.time.LocalDateTime;

/** 实拍任务可以引用的一张已有图片 */
@Data
public class ShootReusableVO {
    /** 素材 ID（media_item.id） */
    private Long itemId;
    /** 素材类别，见 MediaCategory */
    private Integer category;
    private String categoryName;
    private String fileName;
    /** 预览地址 */
    private String url;
    /** 已在这个任务的营销图里 */
    private Boolean added;
    private LocalDateTime createTime;
}
