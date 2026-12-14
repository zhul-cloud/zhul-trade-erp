package com.zhul.erp.modules.delivery.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import lombok.Data;

/** 交付跟进「发货」页签的一行：一张已打包或已交货代的销售出库单 */
@Data
public class ShipRowVO {
    private Long outboundId;
    private String obNo;
    /** 合并打包时同组的其他出库单号 */
    private List<String> mateObNos;
    /** 出库单状态：2-已打包、3-已交货代 */
    private Integer outboundStatus;
    private LocalDateTime packedAt;
    private Long soId;
    private String soNo;
    private Long customerId;
    private String customerName;
    private String customerCountry;
    private String customerContact;
    private Integer customerType;
    private Integer boxCount;
    private BigDecimal grossWeight;
    /** 有箱照的箱数 */
    private Integer photoBoxCount;
    /** 多箱时是否已有整批合照 */
    private Boolean groupPhoto;
    private Integer unassignedPhotoCount;
    private LocalDateTime lastExportAt;
    private String lastExportBy;
    /** 导出发货清单后又重新打包过 */
    private Boolean repackedAfterExport;
    /** 1-待发清单、2-已发清单 */
    private Integer status;
    private LocalDateTime createTime;
    private String createBy;
    private LocalDateTime updateTime;
    private String updateBy;
}
