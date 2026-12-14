package com.zhul.erp.modules.delivery.dto;

import lombok.Data;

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
}
