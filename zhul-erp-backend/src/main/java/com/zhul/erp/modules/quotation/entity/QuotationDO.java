package com.zhul.erp.modules.quotation.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.FieldStrategy;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

/** 报价单 */
@Data
@TableName("quotation")
public class QuotationDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    /** 所属事业部（department.id）；NULL：公共，或公司没有设置事业部 */
    private Integer businessUnitId;
    private String quotationNo;
    private Long customerId;
    private Long ownerId;
    private String currencyCode;
    private BigDecimal exchangeRate;
    private LocalDateTime rateTime;
    private String incoterm;
    private String incotermPlace;
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private LocalDate validUntil;
    private String remark;
    /**
     * 内部备注：只在系统内显示，不印在报价单上，不随版本复制（openspec quote-pi-inquiry-docs）。
     * 只由 QuotationNotesService 用条件更新写入，整行 updateById 不带它，避免保存报价单时覆盖刚改的内部备注
     */
    @TableField(updateStrategy = FieldStrategy.NEVER)
    private String internalRemark;
    /** 状态，见 QuotationConstants.STATUS_* */
    private Integer status;
    private String lostReason;
    private String lostReasonName;
    private String lostNote;
    /** 因关闭哪张 PI 而标为未成交；重新打开该 PI 时据此恢复 */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private Long lostByPiId;
    private Long copiedFromId;
    /** 当前版本号：已发送报价单为当前有效版本，草稿为 1 */
    private Integer currentVersionNo;
    /** 修改中的新版本号，没有时为空 */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private Integer editingVersionNo;
    private BigDecimal itemAmount;
    private BigDecimal feeAmount;
    private BigDecimal totalAmount;
    private BigDecimal totalAmountCny;
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private BigDecimal netProfit;
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private BigDecimal netProfitCny;
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private BigDecimal marginRate;
    private LocalDateTime sentAt;
    private LocalDateTime closedAt;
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
