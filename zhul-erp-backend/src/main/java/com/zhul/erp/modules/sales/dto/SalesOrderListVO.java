package com.zhul.erp.modules.sales.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** 销售订单列表行 */
@Data
public class SalesOrderListVO {
    private Long id;
    private String soNo;
    private Integer source;
    private java.time.LocalDate salesDate;
    private Integer stockType;
    private String progressCode;
    private String progressName;
    /** 采购员姓名（去重，按型号顺序） */
    private java.util.List<String> purchaserNames;
    /** 未指定采购员的型号数 */
    private Integer unassignedCount;
    private Long customerId;
    private String customerName;
    /** 客户主联系人姓名（客户档案中的主联系人，实时读取） */
    private String customerContact;
    /** 客户国家 */
    private String customerCountry;
    /** 1-新客户、2-老客户（按来源询盘单判断） */
    private Integer customerType;
    /** 总数量：全部型号数量之和 */
    private Integer totalQuantity;
    private Integer itemCount;
    /** 第一个型号（按行号），与询盘列表一致：显示第一个 + 共 N 个 */
    private String firstModel;
    /** 去重后的品牌、品类 */
    private java.util.List<String> brands;
    private java.util.List<String> categories;
    private String currencyCode;
    private BigDecimal totalAmount;
    private Integer receiptStatus;
    private String receiptStatusName;
    private BigDecimal receivedAmount;
    private Integer status;
    private String statusName;
    private Long piId;
    private String piNo;
    /** 售后补发：原订单 */
    /** 售后补发订单：来源售后单 */
    private Long afterSalesId;
    private String afterSalesNo;
    private Long originalSoId;
    private String originalSoNo;
    /** 这张订单上的有效费用订单数 */
    private Integer feeOrderCount;
    private Integer piVersionNo;
    private Long ownerId;
    private String ownerName;
    private String cancelReason;
    /** 暂不采购（有效订单）；holdDays 为从创建算起已放的天数 */
    private Boolean purchaseHold;
    private Integer holdDays;
    /** 先采购后收款 */
    private Boolean payLater;
    /** 货物状态（件数，不含系统外采购的型号）；已取消的订单为空 */
    private Goods goods;
    private LocalDateTime createTime;
    private String createBy;
    private LocalDateTime updateTime;
    private String updateBy;

    @Data
    public static class Goods {
        private Integer received;
        private Integer inTransit;
        private Integer pendingShip;
        private Integer pendingPurchase;
        private Integer shipped;
        private Integer handed;
        private Integer inWarehouse;
        private Integer total;
        /** 在途最早的预计到货日期 */
        private java.time.LocalDate earliestArrival;
    }
    /** 毛利（CNY）、毛利率（%）与是否已结算；已取消的订单为空 */
    private java.math.BigDecimal profit;
    private java.math.BigDecimal profitRate;
    private Boolean profitSettled;
    /** 历史迁移的单据（只读） */
    private Boolean migrated;
}
