package com.zhul.erp.modules.sales.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.FieldStrategy;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** 销售订单：由 PI 转成，创建后不可修改，只能取消 */
@Data
@TableName("sales_order")
public class SalesOrderDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    /** 所属事业部（department.id）；NULL：公共，或公司没有设置事业部 */
    private Integer businessUnitId;
    private String soNo;
    private Integer source;
    private java.time.LocalDate salesDate;
    /** 约定付款日：只用于手动订单、费用订单，NULL 为未约定 */
    private java.time.LocalDate paymentDueDate;
    private Long piId;
    private Integer piVersionNo;
    /** 售后补发：来源售后单与原订单（其他订单为 0） */
    private Long afterSalesId;
    private Long originalSoId;
    private Long customerId;
    private Integer customerType;
    private Integer stockType;
    private Long ownerId;
    private String currencyCode;
    private BigDecimal exchangeRate;
    private String buyerJson;
    private String consigneeJson;
    private String deliveryTime;
    private String paymentTerm;
    private String incoterm;
    private String incotermPlace;
    private String portOfShipment;
    private String remark;
    private BigDecimal discountAmount;
    private BigDecimal discountAmountCny;
    private BigDecimal itemAmount;
    private BigDecimal feeAmount;
    private BigDecimal totalAmount;
    private BigDecimal totalAmountCny;
    private BigDecimal netProfit;
    private BigDecimal netProfitCny;
    private BigDecimal marginRate;
    private Integer status;
    private String progressCode;
    private LocalDateTime completedAt;
    private Integer receiptStatus;
    /** 先采购后收款（0-否、1-是）：PI 没有水单也没有到账时转成的订单 */
    private Integer payLater;
    private String payLaterReason;
    /** 选「先采购后收款」的用户 ID */
    private Long payLaterBy;
    private LocalDateTime payLaterAt;
    /**
     * 暂不采购（0-否、1-是）：没有采购需求，收款或通知采购后由 PurchaseHold 改为 0。
     * 不随 updateById 更新：放行后，同一事务里先读出来的旧实体不会把它改回 1
     */
    @TableField(updateStrategy = FieldStrategy.NEVER)
    private Integer purchaseHold;
    private BigDecimal receivedAmount;
    private BigDecimal feeDiffAmount;
    /** 已抵退款（缺货退款抵部分取消），见 RefundOffsets */
    private BigDecimal refundOffsetAmount;
    private String cancelReason;
    private Long cancelledBy;
    private LocalDateTime cancelledAt;
    /** 历史迁移（0-否、1-是）；迁移数据只读，见 MigratedGuard */
    private Integer migrated;
    private LocalDateTime deletedAt;
    /** 删除人用户 ID */
    private Long deletedBy;
    private String deleteReason;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createTime;
    @TableField(fill = FieldFill.INSERT)
    private String createBy;
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updateTime;
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private String updateBy;
}
