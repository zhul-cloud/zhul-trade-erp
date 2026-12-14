package com.zhul.erp.modules.delivery.dto;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import lombok.Data;

/** 到货清单抽屉 */
@Data
public class ArrivalDetailVO {
    private Long soId;
    private String soNo;
    private String piNo;
    private String customerName;
    private LocalDate salesDate;
    private Integer totalQty;
    private Integer arrivedQty;
    private Integer newQty;
    private LocalDateTime lastExportAt;
    private Integer lastArrivedQty;
    private List<ArrivalLineVO> lines;
    private List<ExportRecordVO> exports;
}
