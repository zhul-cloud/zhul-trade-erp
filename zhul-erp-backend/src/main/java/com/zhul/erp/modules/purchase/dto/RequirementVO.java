package com.zhul.erp.modules.purchase.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** 采购需求列表行 */
@Data
public class RequirementVO {
    /** 型号备注（业务员填写，只在系统内显示，openspec item-remark）；没有时为空 */
    private String itemRemark;
    private Long id;
    private Long soId;
    private String soNo;
    private LocalDate salesDate;
    private String customerName;
    private String customerCountry;
    private String model;
    private String brand;
    private String category;
    /** 描述（中文，来自销售订单型号行） */
    private String description;
    private Integer quantity;
    /** 删除的数量（不需采购）与原因，openspec purchase-requirement-delete */
    private Integer removedQty;
    private String removeReason;
    private Integer draftQty;
    private Integer orderedQty;
    private Integer availableQty;
    /** 目标价（CNY，不含税），为空表示没有 */
    private BigDecimal targetPrice;
    private Long purchaserId;
    private String purchaserName;
    private Long suggestedSupplierId;
    private String suggestedSupplierName;
    private Integer suggestedChannel;
    private String suggestedChannelName;
    private String suggestedShopName;
    /** 1-现货、2-期货 */
    private Integer stockType;
    /** pending / draft / partial / ordered / closed / orderCancelled */
    private String status;
    private String statusName;
    /** 超过时限多少小时（没超时为 null，刚超时不到 1 小时为 0） */
    private Long overdueHours;
    /** 所在采购订单（草稿与已下单） */
    private List<PoRef> purchaseOrders;
    private java.time.LocalDateTime createTime;
    private String createBy;
    private java.time.LocalDateTime updateTime;
    private String updateBy;

    /** 库存退回后重新采购的数量（回到这条需求的部分），见 openspec stock-return-repurchase */
    private List<ReorderRef> reorders;

    @Data
    public static class ReorderRef {
        private Long returnId;
        private String returnNo;
        private Long poId;
        private String poNo;
        private String supplierName;
        private Integer quantity;
    }

    @Data
    public static class PoRef {
        private Long id;
        private String poNo;
        private Integer status;
        /** 老供应商名称，或「淘宝 · 店铺名」 */
        private String supplierName;
        private Boolean shop;
        private String purchaserName;
        private Integer quantity;
    }
}
