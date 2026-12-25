package com.zhul.erp.modules.finance.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** 汇兑差异启用切换记录：保存收款单原值，恢复时用 */
@Data
@TableName("fin_fx_cutover_item")
public class FxCutoverItemDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    /** 批次：1-记账汇率启用切换（已不能恢复）、2-改用下单汇率 */
    private Integer batch;
    /** 1-改了汇率的收款单、2-标为旧口径的收款单、3-补生成的汇兑差异单、4-重算的汇兑差异单 */
    private Integer kind;
    private Long refId;
    private BigDecimal oldExchangeRate;
    private BigDecimal oldBookRate;
    private BigDecimal oldAmountCny;
    private BigDecimal oldNetAmountCny;
    private Integer oldRateSource;
    private LocalDateTime revertedAt;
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
