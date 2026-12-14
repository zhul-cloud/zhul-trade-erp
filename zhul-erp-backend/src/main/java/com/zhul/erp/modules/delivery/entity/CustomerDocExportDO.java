package com.zhul.erp.modules.delivery.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/** 客户清单导出留档：到货清单、发货清单（openspec sales-shipping-workbench） */
@Data
@TableName("customer_doc_export")
public class CustomerDocExportDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    /** 1-到货清单、2-发货清单 */
    private Integer docKind;
    private Long soId;
    private Long outboundId;
    /** 覆盖的全部出库单 ID，逗号分隔 */
    private String outboundIds;
    private String summary;
    private Integer arrivedQty;
    /** 导出时的清单内容（JSON） */
    private String snapshot;
    private Integer hasPdf;
    private Long operatorId;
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
