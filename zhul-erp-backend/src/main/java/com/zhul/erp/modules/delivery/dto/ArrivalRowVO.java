package com.zhul.erp.modules.delivery.dto;

import java.time.LocalDate;
import java.time.LocalDateTime;
import lombok.Data;

/** 交付跟进「到货」页签的一行：一张进行中的销售订单 */
@Data
public class ArrivalRowVO {
    private Long soId;
    private String soNo;
    private LocalDate salesDate;
    /** 1-现货、2-期货（同销售订单） */
    private Integer stockType;
    private Long customerId;
    private String customerName;
    private String customerCountry;
    private String customerContact;
    private Integer customerType;
    private String piNo;
    private Integer totalQty;
    private Integer arrivedQty;
    /** 上次到货清单之后新到的件数 */
    private Integer newQty;
    private Integer fullCount;
    private Integer partialCount;
    private Integer pendingCount;
    private LocalDateTime lastExportAt;
    private String lastExportBy;
    private Integer lastArrivedQty;
    /** 1-有新到货、2-已告知、3-还没到货 */
    private Integer status;
    private LocalDateTime createTime;
    private String createBy;
    private LocalDateTime updateTime;
    private String updateBy;
}
