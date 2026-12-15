package com.zhul.erp.modules.delivery.dto;

import lombok.Data;

import java.util.List;

/** 发货清单按型号的一行 */
@Data
public class ShipItemVO {
    private Long soItemId;
    private String soNo;
    private String model;
    private String customerModel;
    private String brand;
    private Integer ordered;
    private Integer thisQty;
    /** 累计已发：这张单与它之前的已打包、已交货代的出库单之和 */
    private Integer shippedToDate;
    private Integer remaining;
    /** 业务员附的商品图（openspec feedback-1215），导出在 Item Summary 后；没选过为空列表 */
    private List<PhotoVO> photos = new java.util.ArrayList<>();
    /** 选过但已不可用的张数 */
    private Integer photoUnavailable = 0;
}
