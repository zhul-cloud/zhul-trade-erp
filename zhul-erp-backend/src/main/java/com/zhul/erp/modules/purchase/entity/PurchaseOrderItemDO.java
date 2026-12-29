package com.zhul.erp.modules.purchase.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.FieldStrategy;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** 采购订单行：一条采购需求在这张采购订单上的数量与价格 */
@Data
@TableName("purchase_order_item")
public class PurchaseOrderItemDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private Long poId;
    private Long requirementId;
    private Long soId;
    private Long soItemId;
    /** 引用的商品ID（由上一张单据带下来，spec product/document-product-link）；NULL 表示还没关联 */
    private Long productId;
    private String model;
    private String brand;
    /** 描述（中文，来自采购需求） */
    private String description;
    private Integer quantity;
    /** 来源订单部分取消后减少的数量（累计；采购数量不自动改，提示采购员处理） */
    private Integer soReducedQuantity;
    /** 下单后取消的数量（没发货的）；quantity 为剩余数量，取消完为 0 */
    private Integer cancelledQuantity;
    /** 单价（原币，含税与否按单头），草稿可为空 */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private BigDecimal unitPrice;
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private BigDecimal netPriceCny;
    private BigDecimal targetPrice;
    private BigDecimal amount;
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private BigDecimal bargainAmount;
    private Integer sortOrder;
    /** 下单后型号备注有更新、待采购核对（0-否、1-是） */
    private Integer remarkAlert;
    private LocalDateTime deletedAt;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createTime;
    @TableField(fill = FieldFill.INSERT)
    private String createBy;
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updateTime;
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private String updateBy;
}
