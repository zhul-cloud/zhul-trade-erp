package com.zhul.erp.modules.listing.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.zhul.erp.modules.media.dto.MediaRef;
import lombok.Data;

/** 发品单的一张图片或一个视频 */
@Data
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ListingMediaVO {
    private String key;
    private MediaRef ref;
    private boolean video;
    /** 是参考素材（不是本型号实拍） */
    private boolean reference;
    private String fileName;
    /** 下载包里的文件名，如 01.jpg；没选中的为空 */
    private String name;
    private Integer width;
    private Integer height;
    /** 不能选入主图的原因 */
    private String problem;
    /** 临时预览地址，不保存 */
    private String url;
}
