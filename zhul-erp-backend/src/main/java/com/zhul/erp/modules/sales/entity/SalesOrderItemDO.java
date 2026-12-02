package com.zhul.erp.modules.sales.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** 销售订单型号行 */
@Data
@TableName("sales_order_item")
public class SalesOrderItemDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private Long soId;
    private Integer lineNo;
    private Long piItemId;
    private Long quotationId;
    private Long quotationItemId;
    private Long customerInquiryId;
    private Long inquiryItemId;
    /** 商品档案（手动创建订单时选择；转成的订单为空，经询盘型号追溯） */
    private Long productId;
    private String model;
    /** 客户型号（询盘确认的型号）；为空或与型号相同时不显示 */
    private String customerModel;
    private String brand;
    private String category;
    private String description;
    /** 英文描述（给客户看的单据用；系统内显示中文 description） */
    private String descriptionEn;
    private Integer itemCondition;
    private Integer leadTime;
    /** 1-现货、2-期货 */
    private Integer stockType;
    /** 字典 sales_order_status 的 item_code */
    private String progressCode;
    /** 为空表示未指定 */
    @com.baomidou.mybatisplus.annotation.TableField(updateStrategy = com.baomidou.mybatisplus.annotation.FieldStrategy.ALWAYS)
    private Long purchaserId;
    private String warranty;
    /** 剩余数量（部分取消后减少） */
    private Integer quantity;
    /** 原数量（成交时） */
    private Integer originalQuantity;
    /** 已部分取消的数量 */
    private Integer cancelledQuantity;
    private BigDecimal unitPrice;
    /** 申报单价（原币，仅售后补发订单，CI/PL 用） */
    private BigDecimal declaredPrice;
    private BigDecimal amount;
    private BigDecimal amountCny;
    private BigDecimal costPrice;
    private BigDecimal marginRate;
    private BigDecimal netProfit;
    private BigDecimal netProfitCny;
    private String hsCode;
    private String originCountry;
    /** 型号备注：只用于没有询盘的手动订单型号；有询盘的型号以询盘型号的备注为准（openspec item-remark） */
    private String remark;
    /** 行备注（客户可见）：PI 转订单时取 PI 行备注，导出 CI 时输出（openspec feedback-1202-insights） */
    private String customerNote;
    private String remarkBy;
    private LocalDateTime remarkAt;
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
