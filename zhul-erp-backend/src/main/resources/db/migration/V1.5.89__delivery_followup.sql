-- 交付跟进（openspec sales-shipping-workbench）：给客户的到货清单、发货清单，箱照与导出留档。
-- 回退：删三张表；删菜单与按钮（resource 100139、110265、110266 及 role_resource、tenant_package 中的引用），
-- 「销售管理」下排在交付跟进之后的菜单 sort 减 1。已上传的箱照仍是打包照片，不受影响。

CREATE TABLE IF NOT EXISTS `sales_item_eta` (
    `id`           bigint      NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id`    int         NOT NULL DEFAULT 0 COMMENT '租户ID',
    `so_item_id`   bigint      NOT NULL COMMENT '销售订单型号行（sales_order_item.id）',
    `buffer_days`  int         NOT NULL DEFAULT 0 COMMENT '风险天数（0-90，给客户的预计到货日期 = 推算日期 + 风险天数）',
    `manual_date`  date        NULL COMMENT '业务员手填的预计到货日期；NULL 表示按推算',
    `deleted_at`   datetime    NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time`  datetime    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by`    varchar(32) NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time`  datetime    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by`    varchar(32) NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_sales_item_eta` (`tenant_id`, `so_item_id`),
    KEY `idx_sales_item_eta_tenant` (`tenant_id`),
    KEY `idx_sales_item_eta_item` (`so_item_id`),
    KEY `idx_sales_item_eta_create` (`create_time`),
    KEY `idx_sales_item_eta_deleted` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='订单型号行给客户的预计到货：风险天数与手填日期（导出到货清单时保存）';

CREATE TABLE IF NOT EXISTS `packing_photo_slot` (
    `id`            bigint      NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id`     int         NOT NULL DEFAULT 0 COMMENT '租户ID',
    `attachment_id` bigint      NOT NULL COMMENT '打包照片（biz_attachment.id，归属类型 PACKING）',
    `outbound_id`   bigint      NOT NULL COMMENT '照片所挂的销售出库单（合并打包为组内第一张）',
    `slot`          tinyint(2)  NOT NULL DEFAULT 1 COMMENT '归属（1-箱照、2-整批合照）；没有记录的打包照片为未归箱',
    `box_no`        int         NULL COMMENT '箱号（箱照时有值）',
    `deleted_at`    datetime    NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time`   datetime    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by`     varchar(32) NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time`   datetime    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by`     varchar(32) NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_packing_photo_slot` (`tenant_id`, `attachment_id`),
    KEY `idx_packing_photo_slot_tenant` (`tenant_id`),
    KEY `idx_packing_photo_slot_outbound` (`outbound_id`),
    KEY `idx_packing_photo_slot_slot` (`slot`),
    KEY `idx_packing_photo_slot_create` (`create_time`),
    KEY `idx_packing_photo_slot_deleted` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='打包照片归到哪一箱：箱照按箱号、整批合照；改了装箱的箱子其箱照删掉记录即为未归箱';

CREATE TABLE IF NOT EXISTS `customer_doc_export` (
    `id`            bigint       NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id`     int          NOT NULL DEFAULT 0 COMMENT '租户ID',
    `doc_kind`      tinyint(2)   NOT NULL COMMENT '清单类型（1-到货清单、2-发货清单）',
    `so_id`         bigint       NOT NULL COMMENT '销售订单（发货清单为第一张出库单所属订单）',
    `outbound_id`   bigint       NULL COMMENT '发货清单：销售出库单（合并打包为组内第一张）',
    `outbound_ids`  varchar(500) NOT NULL DEFAULT '' COMMENT '发货清单覆盖的全部出库单 ID，逗号分隔',
    `summary`       varchar(200) NOT NULL DEFAULT '' COMMENT '摘要，如「已到 8/12 个型号」「3 箱 · 86.50 kg」',
    `arrived_qty`   int          NOT NULL DEFAULT 0 COMMENT '到货清单：导出时的已到件数（判断之后有没有新到货）',
    `snapshot`      mediumtext   NULL COMMENT '导出时的清单内容（JSON），用于追溯',
    `has_pdf`       tinyint(2)   NOT NULL DEFAULT 1 COMMENT '是否有 PDF（0-否、1-是；PDF 生成失败时只有 Excel）',
    `operator_id`   bigint       NOT NULL DEFAULT 0 COMMENT '导出人',
    `deleted_at`    datetime     NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time`   datetime     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间（导出时间）',
    `create_by`     varchar(32)  NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time`   datetime     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by`     varchar(32)  NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    KEY `idx_customer_doc_export_tenant` (`tenant_id`),
    KEY `idx_customer_doc_export_so` (`so_id`),
    KEY `idx_customer_doc_export_outbound` (`outbound_id`),
    KEY `idx_customer_doc_export_create` (`create_time`),
    KEY `idx_customer_doc_export_deleted` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='客户清单导出留档：到货清单、发货清单（文件为 CUSTOMER_DOC 附件）';

-- ---------------------------------------------------------------- 菜单与按钮（销售管理 → 交付跟进，排在销售订单之后）
SET @so_pid = (SELECT `pid` FROM `resource` WHERE `id` = 100079);
SET @so_sort = (SELECT `sort` FROM `resource` WHERE `id` = 100079);
SET @df_exists = (SELECT COUNT(*) FROM `resource` WHERE `id` = 100139);
UPDATE `resource` SET `sort` = `sort` + 1, `update_time` = NOW()
WHERE `pid` = @so_pid AND `sort` > @so_sort AND @df_exists = 0;

INSERT INTO `resource` (`id`,`pid`,`code`,`name`,`type`,`sort`,`light_icon`,`light_selected_icon`,`dark_icon`,`dark_selected_icon`,`path`,`permission`,`status`,`micro_app`,`create_by`,`update_by`)
SELECT 100139, @so_pid, 'RS2100139', '交付跟进', 2, @so_sort + 1, 'carryOut', '', '', '', '/sales/delivery', '', 1, '', 'sys', 'sys'
FROM DUAL WHERE @so_pid IS NOT NULL AND @df_exists = 0;
INSERT INTO `resource` (`id`,`pid`,`code`,`name`,`type`,`sort`,`light_icon`,`light_selected_icon`,`dark_icon`,`dark_selected_icon`,`path`,`permission`,`status`,`micro_app`,`create_by`,`update_by`)
SELECT 110265, 100139, 'RS3110265', '导出客户清单', 3, 1, '', '', '', '', '', 'sales:delivery:export', 1, '', 'sys', 'sys'
WHERE NOT EXISTS (SELECT 1 FROM `resource` WHERE `id` = 110265);
INSERT INTO `resource` (`id`,`pid`,`code`,`name`,`type`,`sort`,`light_icon`,`light_selected_icon`,`dark_icon`,`dark_selected_icon`,`path`,`permission`,`status`,`micro_app`,`create_by`,`update_by`)
SELECT 110266, 100139, 'RS3110266', '上传箱照', 3, 2, '', '', '', '', '', 'sales:delivery:photo', 1, '', 'sys', 'sys'
WHERE NOT EXISTS (SELECT 1 FROM `resource` WHERE `id` = 110266);

-- 套餐：有销售订单菜单的套餐都加上
UPDATE `tenant_package` SET `menu_ids` = JSON_ARRAY_APPEND(`menu_ids`, '$', 100139)
WHERE `menu_ids` IS NOT NULL AND JSON_VALID(`menu_ids`) AND JSON_CONTAINS(`menu_ids`, '100079') AND NOT JSON_CONTAINS(`menu_ids`, '100139');
UPDATE `tenant_package` SET `menu_ids` = JSON_ARRAY_APPEND(`menu_ids`, '$', 110265)
WHERE `menu_ids` IS NOT NULL AND JSON_VALID(`menu_ids`) AND JSON_CONTAINS(`menu_ids`, '100079') AND NOT JSON_CONTAINS(`menu_ids`, '110265');
UPDATE `tenant_package` SET `menu_ids` = JSON_ARRAY_APPEND(`menu_ids`, '$', 110266)
WHERE `menu_ids` IS NOT NULL AND JSON_VALID(`menu_ids`) AND JSON_CONTAINS(`menu_ids`, '100079') AND NOT JSON_CONTAINS(`menu_ids`, '110266');

-- 角色：有销售订单菜单的角色（处理订单的业务员、管理员）都授权，交付跟进是业务员处理订单的延伸
INSERT INTO `role_resource` (`role_code`, `resource_id`, `resource_code`)
SELECT DISTINCT rr.`role_code`, s.`id`, s.`code`
FROM `role_resource` rr
JOIN `resource` s ON s.`id` IN (100139, 110265, 110266)
WHERE rr.`resource_id` = 100079
  AND NOT EXISTS (SELECT 1 FROM `role_resource` y WHERE y.`role_code` = rr.`role_code` AND y.`resource_id` = s.`id`);
