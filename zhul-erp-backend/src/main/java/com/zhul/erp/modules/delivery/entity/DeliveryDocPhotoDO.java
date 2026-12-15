package com.zhul.erp.modules.delivery.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.FieldStrategy;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/** 清单里一个型号业务员选的照片（openspec feedback-1215「清单照片可选」） */
@Data
@TableName("delivery_doc_photo")
public class DeliveryDocPhotoDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    /** 1-到货清单、2-发货清单 */
    private Integer docKind;
    /** 到货清单为销售订单 ID，发货清单为出库单锚点 ID */
    private Long refId;
    private Long soItemId;
    /** 按顺序逗号分隔：m+素材 ID、p+商品图片 ID；空串表示不要照片 */
    private String photoRefs;
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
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
