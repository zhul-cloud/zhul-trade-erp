package com.zhul.erp.modules.finance.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/** 业务凭证月份：生成与导出记录；反结账时软删除 */
@Data
@TableName("fin_voucher_month")
public class VoucherMonthDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private Long periodId;
    private String periodMonth;
    private Long generatedBy;
    private String generatedByName;
    private LocalDateTime generatedAt;
    /** 收付款类凭证生成时间，为空表示还没生成（上线前结账的月份） */
    private LocalDateTime cashGeneratedAt;
    /** 收付款凭证的外币口径：1-按记账汇率（v1.102.0 及以前生成）、2-到账月末前已结汇的按结汇汇率 */
    private Integer fxRule;
    private Integer exportCount;
    private Long exportedBy;
    private String exportedByName;
    private LocalDateTime exportedAt;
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
