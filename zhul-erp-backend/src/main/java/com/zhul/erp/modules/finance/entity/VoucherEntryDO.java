package com.zhul.erp.modules.finance.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** 业务凭证分录：记业务项，T+ 科目在导出时按科目设置取 */
@Data
@TableName("fin_voucher_entry")
public class VoucherEntryDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private Long voucherId;
    private Integer lineNo;
    private String itemKey;
    /** 0-无、1-供应商（含货代）、2-客户、3-线上店铺、4-员工、5-公司账户 */
    private Integer partnerType;
    private Long partnerId;
    /** 往来单位名称快照（线上店铺、员工按名称记） */
    private String partnerName;
    /** 1-借、2-贷 */
    private Integer direction;
    private String currencyCode;
    /** 原币金额（人民币分录等于 amount） */
    private BigDecimal origAmount;
    private BigDecimal exchangeRate;
    /** 人民币金额（红字为负） */
    private BigDecimal amount;
    /** 分析维度：事业部、业务员、销售订单，取不到为空 */
    private Integer businessUnitId;
    private Long salespersonId;
    private Long soId;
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
