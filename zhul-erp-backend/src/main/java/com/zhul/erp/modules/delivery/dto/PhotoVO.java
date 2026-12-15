package com.zhul.erp.modules.delivery.dto;

import lombok.Data;

/** 清单里的一张照片（链接已按订单数据范围签发，约 10 分钟有效） */
@Data
public class PhotoVO {
    private Long attachmentId;
    /** 照片引用：m+素材 ID、p+商品图片 ID（清单里选的照片用它；箱照为空） */
    private String ref;
    /** 选图弹窗里：是否自动带的 */
    private Boolean auto;
    private String url;
    private String fileName;
    /** 打包照片：1-箱照、2-整批合照，空为未归箱 */
    private Integer slot;
    private Integer boxNo;
}
