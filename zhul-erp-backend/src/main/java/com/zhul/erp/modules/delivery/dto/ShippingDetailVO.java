package com.zhul.erp.modules.delivery.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import lombok.Data;

/** 发货清单抽屉（合并打包为整组） */
@Data
public class ShippingDetailVO {
    /** 照片与导出记录所挂的出库单（合并打包为组内第一张） */
    private Long anchorId;
    private List<Long> outboundIds;
    private List<String> obNos;
    private List<String> soNos;
    private String piNos;
    private String customerName;
    private Integer outboundStatus;
    private LocalDateTime packedAt;
    private String carrier;
    private String waybillNo;
    private LocalDate shippedDate;
    private Integer boxCount;
    private BigDecimal grossWeight;
    private BigDecimal netWeight;
    /** 立方米，三位小数 */
    private BigDecimal volume;
    private List<BoxVO> boxes;
    private List<PhotoVO> groupPhotos;
    private List<PhotoVO> unassigned;
    private List<ShipItemVO> items;
    private List<ExportRecordVO> exports;
}
