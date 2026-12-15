package com.zhul.erp.modules.delivery.dto;

import java.time.LocalDate;
import java.util.List;
import lombok.Data;

/** 到货清单的一个型号行 */
@Data
public class ArrivalLineVO {
    private Long soItemId;
    private Integer lineNo;
    private String model;
    /** 客户型号；为空或与型号相同时为空 */
    private String customerModel;
    private String brand;
    private String category;
    /** 订购数量（扣除取消和不需采购） */
    private Integer quantity;
    private Integer arrived;
    private Integer pending;
    /** 不需采购的数量（仓库有库存、系统外采购），从没导出过时不算新到 */
    private Integer stockQty;
    private List<PhotoVO> photos;
    /** 照片来源：验货、营销实拍；业务员选过时为空 */
    private String photoSource;
    /** AUTO 自动带、MANUAL 业务员选的（openspec feedback-1215） */
    private String photoMode;
    /** 选过但已不可用（被删或改为不可发客户）的张数，导出时跳过 */
    private Integer photoUnavailable;
    /** 自动带的照片引用（选图弹窗标出），不返回前端 */
    @com.fasterxml.jackson.annotation.JsonIgnore
    private List<String> autoRefs;
    /** 推算的基准日期；推算不出为空 */
    private LocalDate baseDate;
    /** 推算依据（系统内看） */
    private String basis;
    /** 推算日期已过 */
    private Boolean late;
    private Integer bufferDays;
    private LocalDate manualDate;
    /** 给客户的日期；为空时清单写 TBC */
    private LocalDate customerDate;
}
