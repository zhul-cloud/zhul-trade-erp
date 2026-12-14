package com.zhul.erp.modules.delivery.dto;

import java.math.BigDecimal;
import java.util.List;
import lombok.Data;

/** 发货清单的一箱 */
@Data
public class BoxVO {
    private Integer boxNo;
    private Integer length;
    private Integer width;
    private Integer height;
    private BigDecimal grossWeight;
    private BigDecimal netWeight;
    private List<Content> contents;
    private List<PhotoVO> photos;

    @Data
    public static class Content {
        private String model;
        private String customerModel;
        private String brand;
        private Integer quantity;
    }
}
