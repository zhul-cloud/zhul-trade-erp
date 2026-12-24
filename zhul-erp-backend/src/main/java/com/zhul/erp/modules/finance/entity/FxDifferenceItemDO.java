package com.zhul.erp.modules.finance.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** 汇兑差异单明细：每笔收款单一行 */
@Data
@TableName("fin_fx_difference_item")
public class FxDifferenceItemDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private Long differenceId;
    private Long receiptId;
    private BigDecimal amount;
    private BigDecimal bookRate;
    private BigDecimal bookCny;
    /** 实际人民币（已扣分到的手续费） */
    private BigDecimal actualCny;
    private BigDecimal feeCny;
    private BigDecimal diffCny;
    /** 旧口径收款单（0-否、1-是） */
    private Integer legacy;
    private Integer sortOrder;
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
