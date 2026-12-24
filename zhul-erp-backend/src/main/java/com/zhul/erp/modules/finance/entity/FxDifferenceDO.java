package com.zhul.erp.modules.finance.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

/** 汇兑差异单（spec finance/fx-difference）：登记结汇单时自动生成，确认后计入汇兑损益 */
@Data
@TableName("fin_fx_difference")
public class FxDifferenceDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private String differenceNo;
    private Long settlementId;
    private String settleNo;
    /** 差异日期 = 结汇日期 */
    private LocalDate differenceDate;
    private Integer businessUnitId;
    private String currencyCode;
    /** 结汇金额（原币） */
    private BigDecimal amount;
    /** 账面平均汇率与结汇汇率（6 位） */
    private BigDecimal bookRate;
    private BigDecimal settleRate;
    private BigDecimal bookCny;
    private BigDecimal actualCny;
    /** 结汇手续费（正数，减少损益） */
    private BigDecimal feeCny;
    /** 计入汇兑损益 = 实际入账 − 账面 */
    private BigDecimal gainCny;
    /** 偏离（%） */
    private BigDecimal deviation;
    /** 是否偏离过大（0-否、1-是），按生成时的上限判断 */
    private Integer overLimit;
    /** 1-待确认、2-已确认、3-已作废 */
    private Integer status;
    private Long incomeId;
    private String confirmNote;
    private Long confirmedBy;
    private String confirmedByName;
    private LocalDateTime confirmedAt;
    private String voidReason;
    private String remark;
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
