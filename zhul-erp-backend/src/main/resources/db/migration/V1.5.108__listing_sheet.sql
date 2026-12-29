-- 发品单（openspec listing-sheet）：平台类目与属性、类目映射、店铺模板、默认包装、发品单 6 张表，发品任务加列，菜单与按钮。
-- 新增任务状态 7-待核实。内置字典不在迁移里写入，公司第一次打开发品设置时从资源文件写入。
-- 回退：先处理完「待核实」任务，再执行 sql/build/rollback/V1.5.108__listing_sheet_rollback.sql。

CREATE TABLE IF NOT EXISTS `listing_platform_category` (
    `id` bigint NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id` int NOT NULL DEFAULT 0 COMMENT '租户ID',
    `platform` varchar(16) NOT NULL COMMENT '平台（alibaba-阿里国际站、mic-中国制造网）',
    `category_key` varchar(40) NOT NULL COMMENT '类目标识（公司内按平台唯一）',
    `path` varchar(300) NOT NULL COMMENT '平台类目路径原文',
    `status` tinyint(2) NOT NULL DEFAULT 1 COMMENT '状态（0-待补属性表、1-可用）',
    `active_key` varchar(120) GENERATED ALWAYS AS (IF(`deleted_at` IS NULL, CONCAT(`tenant_id`, '-', `platform`, '-', `category_key`), NULL)) STORED COMMENT '未删除记录的唯一键',
    `deleted_at` datetime NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by` varchar(32) NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by` varchar(32) NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_listing_platform_category_active` (`active_key`),
    KEY `idx_listing_platform_category_tenant_id` (`tenant_id`),
    KEY `idx_listing_platform_category_status` (`status`),
    KEY `idx_listing_platform_category_create_time` (`create_time`),
    KEY `idx_listing_platform_category_deleted_at` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='平台类目';

CREATE TABLE IF NOT EXISTS `listing_platform_attribute` (
    `id` bigint NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id` int NOT NULL DEFAULT 0 COMMENT '租户ID',
    `category_id` bigint NOT NULL COMMENT '平台类目（listing_platform_category.id）',
    `attr_key` varchar(40) NOT NULL COMMENT '字段标识（类目内唯一）',
    `label` varchar(60) NOT NULL COMMENT '字段名称（平台页面原文）',
    `control` varchar(10) NOT NULL COMMENT '填法（single-单选、multiple-多选、text-文本）',
    `required` tinyint(2) NOT NULL DEFAULT 0 COMMENT '平台必填（0-否、1-是）',
    `options` mediumtext NULL COMMENT '选项 JSON：[{value, disabled}]，保留平台原文',
    `max_length` int NULL COMMENT '文本字数上限；NULL 表示不限',
    `hint` varchar(300) NOT NULL DEFAULT '' COMMENT '填写提示',
    `match_specs` varchar(500) NOT NULL DEFAULT '' COMMENT '对应的商品规格名称，逗号分隔',
    `source_type` varchar(20) NOT NULL DEFAULT 'spec' COMMENT '取值（spec-商品规格、model-型号、brand-品牌、origin-原产地、condition-成色）',
    `sort_order` int NOT NULL DEFAULT 0 COMMENT '页面顺序',
    `active_key` varchar(120) GENERATED ALWAYS AS (IF(`deleted_at` IS NULL, CONCAT(`category_id`, '-', `attr_key`), NULL)) STORED COMMENT '未删除记录的唯一键',
    `deleted_at` datetime NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by` varchar(32) NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by` varchar(32) NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_listing_platform_attribute_active` (`active_key`),
    KEY `idx_listing_platform_attribute_tenant_id` (`tenant_id`),
    KEY `idx_listing_platform_attribute_category_id` (`category_id`),
    KEY `idx_listing_platform_attribute_create_time` (`create_time`),
    KEY `idx_listing_platform_attribute_deleted_at` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='平台类目的属性';

CREATE TABLE IF NOT EXISTS `listing_category_map` (
    `id` bigint NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id` int NOT NULL DEFAULT 0 COMMENT '租户ID',
    `platform` varchar(16) NOT NULL COMMENT '平台（alibaba-阿里国际站、mic-中国制造网）',
    `erp_category_id` bigint NOT NULL COMMENT 'ERP 二级品类（product_category.id）',
    `category_id` bigint NOT NULL COMMENT '平台类目（listing_platform_category.id）',
    `active_key` varchar(120) GENERATED ALWAYS AS (IF(`deleted_at` IS NULL, CONCAT(`tenant_id`, '-', `platform`, '-', `erp_category_id`), NULL)) STORED COMMENT '未删除记录的唯一键',
    `deleted_at` datetime NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by` varchar(32) NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by` varchar(32) NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_listing_category_map_active` (`active_key`),
    KEY `idx_listing_category_map_tenant_id` (`tenant_id`),
    KEY `idx_listing_category_map_erp_category_id` (`erp_category_id`),
    KEY `idx_listing_category_map_category_id` (`category_id`),
    KEY `idx_listing_category_map_create_time` (`create_time`),
    KEY `idx_listing_category_map_deleted_at` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='ERP 品类对应的平台类目';

CREATE TABLE IF NOT EXISTS `listing_store_template` (
    `id` bigint NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id` int NOT NULL DEFAULT 0 COMMENT '租户ID',
    `platform` varchar(16) NOT NULL COMMENT '平台（alibaba-阿里国际站、mic-中国制造网）',
    `content` mediumtext NOT NULL COMMENT '模板内容 JSON',
    `active_key` varchar(120) GENERATED ALWAYS AS (IF(`deleted_at` IS NULL, CONCAT(`tenant_id`, '-', `platform`), NULL)) STORED COMMENT '未删除记录的唯一键',
    `deleted_at` datetime NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by` varchar(32) NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by` varchar(32) NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_listing_store_template_active` (`active_key`),
    KEY `idx_listing_store_template_tenant_id` (`tenant_id`),
    KEY `idx_listing_store_template_create_time` (`create_time`),
    KEY `idx_listing_store_template_deleted_at` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='店铺模板（每个平台一份）';

CREATE TABLE IF NOT EXISTS `listing_package_default` (
    `id` bigint NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id` int NOT NULL DEFAULT 0 COMMENT '租户ID',
    `erp_category_id` bigint NOT NULL COMMENT 'ERP 二级品类（product_category.id）',
    `weight_kg` decimal(10,3) NOT NULL COMMENT '毛重（kg）',
    `length_cm` decimal(10,2) NOT NULL COMMENT '包装长（cm）',
    `width_cm` decimal(10,2) NOT NULL COMMENT '包装宽（cm）',
    `height_cm` decimal(10,2) NOT NULL COMMENT '包装高（cm）',
    `active_key` varchar(120) GENERATED ALWAYS AS (IF(`deleted_at` IS NULL, CONCAT(`tenant_id`, '-', `erp_category_id`), NULL)) STORED COMMENT '未删除记录的唯一键',
    `deleted_at` datetime NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by` varchar(32) NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by` varchar(32) NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_listing_package_default_active` (`active_key`),
    KEY `idx_listing_package_default_tenant_id` (`tenant_id`),
    KEY `idx_listing_package_default_erp_category_id` (`erp_category_id`),
    KEY `idx_listing_package_default_create_time` (`create_time`),
    KEY `idx_listing_package_default_deleted_at` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='品类默认包装';

CREATE TABLE IF NOT EXISTS `listing_sheet` (
    `id` bigint NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id` int NOT NULL DEFAULT 0 COMMENT '租户ID',
    `task_id` bigint NOT NULL COMMENT '发品任务（listing_task.id）',
    `category_id` bigint NOT NULL COMMENT '平台类目（listing_platform_category.id）',
    `status` tinyint(2) NOT NULL DEFAULT 1 COMMENT '状态（1-待完善、2-待审核、3-已审核）',
    `overrides` mediumtext NULL COMMENT '人工填写的值 JSON：字段 → 值',
    `ai_values` mediumtext NULL COMMENT 'AI 建议 JSON：字段 → 选项与依据',
    `confirms` mediumtext NULL COMMENT '已确认的项 JSON：字段 → 确认时的值',
    `images` mediumtext NULL COMMENT '图片 JSON：已量过的宽高、选中的主图与顺序',
    `snapshot` mediumtext NULL COMMENT '审核时的固定版本 JSON（含价格依据）',
    `missing_count` int NOT NULL DEFAULT 0 COMMENT '缺项与错误数',
    `confirm_count` int NOT NULL DEFAULT 0 COMMENT '还没确认的项数',
    `ai_task_id` bigint NULL COMMENT '最近一次 AI 填写任务（ai_task.id）',
    `content_at` datetime NULL COMMENT '审核时营销内容的写入时间',
    `reviewed_by` varchar(32) NOT NULL DEFAULT '' COMMENT '审核人',
    `reviewed_at` datetime NULL COMMENT '审核时间',
    `back_reason` varchar(300) NOT NULL DEFAULT '' COMMENT '回到待审核的原因',
    `claimed_by` bigint NULL COMMENT '领取人（user_basic.id）',
    `claimed_at` datetime NULL COMMENT '领取时间',
    `progress` text NULL COMMENT '执行进度 JSON：已完成的步骤、已复制的字段',
    `problem` text NULL COMMENT '未处理的问题 JSON：字段、说明、截图、提交人、时间',
    `return_reason` varchar(300) NOT NULL DEFAULT '' COMMENT '核实退回原因',
    `active_key` varchar(120) GENERATED ALWAYS AS (IF(`deleted_at` IS NULL, CONCAT(`tenant_id`, '-', `task_id`), NULL)) STORED COMMENT '未删除记录的唯一键',
    `deleted_at` datetime NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by` varchar(32) NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by` varchar(32) NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_listing_sheet_active` (`active_key`),
    KEY `idx_listing_sheet_tenant_id` (`tenant_id`),
    KEY `idx_listing_sheet_task_id` (`task_id`),
    KEY `idx_listing_sheet_category_id` (`category_id`),
    KEY `idx_listing_sheet_status` (`status`),
    KEY `idx_listing_sheet_claimed_by` (`claimed_by`),
    KEY `idx_listing_sheet_claimed_at` (`claimed_at`),
    KEY `idx_listing_sheet_ai_task_id` (`ai_task_id`),
    KEY `idx_listing_sheet_create_time` (`create_time`),
    KEY `idx_listing_sheet_deleted_at` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='发品单（一个发品任务一张）';

ALTER TABLE `listing_task`
    MODIFY COLUMN `status` tinyint(2) NOT NULL DEFAULT 1 COMMENT '状态（1-待发布、2-已发布、3-已取消、4-发布中、5-已上线待确认、6-资料待补、7-待核实）',
    ADD COLUMN `submitted_by` varchar(32) NOT NULL DEFAULT '' COMMENT '提交人（照单发品）' AFTER `published_at`,
    ADD COLUMN `submitted_user_id` bigint NULL COMMENT '提交人用户 ID（user_basic.id）' AFTER `submitted_by`,
    ADD COLUMN `submitted_at` datetime NULL COMMENT '提交时间' AFTER `submitted_user_id`,
    ADD COLUMN `verified_by` varchar(32) NOT NULL DEFAULT '' COMMENT '核实人' AFTER `submitted_at`,
    ADD COLUMN `verified_at` datetime NULL COMMENT '核实时间' AFTER `verified_by`,
    ADD COLUMN `store_existing` tinyint(2) NOT NULL DEFAULT 0 COMMENT '店铺已有同款（0-否、1-是）' AFTER `verified_at`,
    ADD COLUMN `platform_status` varchar(60) NOT NULL DEFAULT '' COMMENT '提交时平台显示的状态' AFTER `store_existing`,
    ADD COLUMN `package_estimate` varchar(200) NOT NULL DEFAULT '' COMMENT '发布时用的估算包装 JSON；空表示不是估算或已更新' AFTER `platform_status`,
    ADD COLUMN `package_updated_at` datetime NULL COMMENT '平台上的包装改为实测数据的时间' AFTER `package_estimate`;

-- ---------------------------------------------------------------- 菜单与按钮（运营管理 → 发品设置，排在发品任务之后）
SET @ls_sort = (SELECT `sort` + 1 FROM `resource` WHERE `id` = 100117);
UPDATE `resource` SET `sort` = `sort` + 1, `update_time` = NOW()
WHERE `pid` = 100101 AND `sort` >= @ls_sort AND `id` <> 100143 AND NOT EXISTS (SELECT 1 FROM (SELECT `id` FROM `resource` WHERE `id` = 100143) x);
INSERT INTO `resource` (`id`,`pid`,`code`,`name`,`type`,`sort`,`light_icon`,`light_selected_icon`,`dark_icon`,`dark_selected_icon`,`path`,`permission`,`status`,`micro_app`,`create_by`,`update_by`)
SELECT 100143, 100101, 'RS2100143', '发品设置', 2, @ls_sort, 'setting', '', '', '', '/operations/listing-settings', '', 1, '', 'sys', 'sys'
WHERE NOT EXISTS (SELECT 1 FROM `resource` WHERE `id` = 100143);
INSERT INTO `resource` (`id`,`pid`,`code`,`name`,`type`,`sort`,`light_icon`,`light_selected_icon`,`dark_icon`,`dark_selected_icon`,`path`,`permission`,`status`,`micro_app`,`create_by`,`update_by`)
SELECT 110277, 100117, 'RS3110277', '执行发品', 3, 3, '', '', '', '', '', 'operations:listing:execute', 1, '', 'sys', 'sys'
WHERE NOT EXISTS (SELECT 1 FROM `resource` WHERE `id` = 110277);
INSERT INTO `resource` (`id`,`pid`,`code`,`name`,`type`,`sort`,`light_icon`,`light_selected_icon`,`dark_icon`,`dark_selected_icon`,`path`,`permission`,`status`,`micro_app`,`create_by`,`update_by`)
SELECT 110278, 100143, 'RS3110278', '修改发品设置', 3, 1, '', '', '', '', '', 'operations:listing-setting:edit', 1, '', 'sys', 'sys'
WHERE NOT EXISTS (SELECT 1 FROM `resource` WHERE `id` = 110278);

UPDATE `tenant_package` SET `menu_ids` = JSON_ARRAY_APPEND(`menu_ids`, '$', 100143)
WHERE `menu_ids` IS NOT NULL AND JSON_VALID(`menu_ids`) AND JSON_CONTAINS(`menu_ids`, '100117') AND NOT JSON_CONTAINS(`menu_ids`, '100143');
UPDATE `tenant_package` SET `menu_ids` = JSON_ARRAY_APPEND(`menu_ids`, '$', 110277)
WHERE `menu_ids` IS NOT NULL AND JSON_VALID(`menu_ids`) AND JSON_CONTAINS(`menu_ids`, '100117') AND NOT JSON_CONTAINS(`menu_ids`, '110277');
UPDATE `tenant_package` SET `menu_ids` = JSON_ARRAY_APPEND(`menu_ids`, '$', 110278)
WHERE `menu_ids` IS NOT NULL AND JSON_VALID(`menu_ids`) AND JSON_CONTAINS(`menu_ids`, '100117') AND NOT JSON_CONTAINS(`menu_ids`, '110278');

INSERT INTO `role_resource` (`role_code`, `resource_id`, `resource_code`)
SELECT r.`code`, s.`id`, s.`code`
FROM `role` r
JOIN `resource` s ON s.`id` IN (100143, 110277, 110278)
WHERE r.`code` = 'ROLE_ADMIN' AND r.`is_built_in` = 1
  AND NOT EXISTS (SELECT 1 FROM `role_resource` y WHERE y.`role_code` = r.`code` AND y.`resource_id` = s.`id`);
