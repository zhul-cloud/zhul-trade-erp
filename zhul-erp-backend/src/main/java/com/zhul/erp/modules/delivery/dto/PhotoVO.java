package com.zhul.erp.modules.delivery.dto;

import lombok.Data;

/** 清单里的一张照片（链接已按订单数据范围签发，约 10 分钟有效） */
@Data
public class PhotoVO {
    private Long attachmentId;
    private String url;
    private String fileName;
    /** 打包照片：1-箱照、2-整批合照，空为未归箱 */
    private Integer slot;
    private Integer boxNo;
}
