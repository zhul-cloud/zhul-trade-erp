-- 12-15 反馈第 6 条（openspec feedback-1215「清单照片可选」）：到货清单、发货清单每个型号业务员选的照片。
-- 没有记录（或已删除）= 到货清单用系统自动带的照片、发货清单不附商品图；photo_refs 为空串 = 业务员选了「不要照片」。
-- 回退：删除本表即可，清单回到自动带照片。
CREATE TABLE IF NOT EXISTS `delivery_doc_photo` (
    `id`          bigint        NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id`   int           NOT NULL DEFAULT 0 COMMENT '租户ID',
    `doc_kind`    tinyint(2)    NOT NULL COMMENT '清单（1-到货清单、2-发货清单）',
    `ref_id`      bigint        NOT NULL COMMENT '清单所属：到货清单为销售订单 ID，发货清单为出库单（合并打包取第一张）ID',
    `so_item_id`  bigint        NOT NULL COMMENT '销售订单型号行（sales_order_item.id）',
    `photo_refs`  varchar(500)  NOT NULL DEFAULT '' COMMENT '选的照片，按顺序逗号分隔，最多 6 张：m+素材ID（media_item）、p+商品图片ID（product_media）',
    `deleted_at`  datetime      NULL COMMENT '软删除时间，NULL表示未删除（恢复自动时标记）',
    `create_time` datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by`   varchar(32)   NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time` datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by`   varchar(32)   NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_delivery_doc_photo` (`tenant_id`, `doc_kind`, `ref_id`, `so_item_id`),
    KEY `idx_delivery_doc_photo_tenant` (`tenant_id`),
    KEY `idx_delivery_doc_photo_item` (`so_item_id`),
    KEY `idx_delivery_doc_photo_create` (`create_time`),
    KEY `idx_delivery_doc_photo_deleted` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='到货清单、发货清单每个型号业务员选的照片';
