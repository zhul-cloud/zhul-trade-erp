-- 收录任务（openspec website-index-tracking 设计第 2 条）：
-- 1. 收录记录 website_index_record：一个站点、一个链接、一个搜索引擎一条，跟踪提交与收录；
-- 2. 收录设置 website_index_setting：每个站点每个搜索引擎一行（是否跟踪、链接语言、Search Console 资源、自动查询的最近错误）；
--    Search Console 服务账号密钥存在站点凭据表 website_site_secret（secret_type=gsc_account，AES-256-GCM 密文）；
-- 3. 菜单「运营管理 → 收录任务」排在发品任务之后、素材管理之前，按钮权限「处理收录任务」。
-- 回退：本迁移只新增表与菜单；回退版本时隐藏菜单即可，不影响发布。
CREATE TABLE `website_index_record` (
    `id`                 bigint(20)    NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id`          int(11)       NOT NULL DEFAULT 0 COMMENT '租户ID',
    `site_id`            bigint(20)    NOT NULL DEFAULT 0 COMMENT '站点ID，关联website_site.id',
    `url`                varchar(500)  NOT NULL DEFAULT '' COMMENT '链接：小写主机名、不带查询参数，保留结尾斜杠',
    `url_hash`           char(64)      NOT NULL DEFAULT '' COMMENT '链接的 SHA-256（十六进制），用于唯一键',
    `lang`               varchar(8)    NOT NULL DEFAULT '' COMMENT '语言代码（en、ru）',
    `page_type`          varchar(16)   NOT NULL DEFAULT 'other' COMMENT '页面类型（product-商品页、brand-品牌页、category-品类页、other-其他）',
    `website_product_id` bigint(20)    NOT NULL DEFAULT 0 COMMENT '站点商品ID，关联website_product.id；不是商品页为0',
    `engine`             varchar(16)   NOT NULL DEFAULT '' COMMENT '搜索引擎（google、bing、yandex）',
    `status`             tinyint(2)    NOT NULL DEFAULT 1 COMMENT '状态（1-待提交、2-已提交、3-已推送、4-推送失败、5-已收录）',
    `prev_status`        tinyint(2)    NOT NULL DEFAULT 0 COMMENT '标为已收录前的状态，撤销收录时回到这个状态；0表示没有',
    `online_time`        datetime      NULL COMMENT '上线时间：发布单完成时间或导入时间',
    `submit_time`        datetime      NULL COMMENT 'Google 提交时间',
    `submit_by`          varchar(32)   NOT NULL DEFAULT '' COMMENT 'Google 提交人',
    `push_time`          datetime      NULL COMMENT 'IndexNow 推送成功时间',
    `push_error`         varchar(300)  NOT NULL DEFAULT '' COMMENT '最近一次推送失败的原因',
    `indexed_time`       datetime      NULL COMMENT '确认收录时间',
    `indexed_by`         varchar(32)   NOT NULL DEFAULT '' COMMENT '确认人；自动查询为「自动检查」',
    `last_check_time`    datetime      NULL COMMENT '最近一次自动查询时间',
    `last_check_note`    varchar(200)  NOT NULL DEFAULT '' COMMENT '最近一次自动查询的收录状态说明（Search Console coverageState）',
    `remark`             varchar(300)  NOT NULL DEFAULT '' COMMENT '备注',
    `deleted_at`         datetime      NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time`        datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by`          varchar(32)   NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time`        datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by`          varchar(32)   NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_site_url_engine` (`site_id`, `url_hash`, `engine`),
    KEY `idx_tenant_id` (`tenant_id`),
    KEY `idx_status` (`status`),
    KEY `idx_website_product_id` (`website_product_id`),
    KEY `idx_engine_status` (`engine`, `status`),
    KEY `idx_submit_time` (`submit_time`),
    KEY `idx_deleted_at` (`deleted_at`),
    KEY `idx_create_time` (`create_time`),
    KEY `idx_update_time` (`update_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='收录记录：独立站链接在各搜索引擎的提交与收录';

CREATE TABLE `website_index_setting` (
    `id`               bigint(20)    NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id`        int(11)       NOT NULL DEFAULT 0 COMMENT '租户ID',
    `site_id`          bigint(20)    NOT NULL DEFAULT 0 COMMENT '站点ID，关联website_site.id',
    `engine`           varchar(16)   NOT NULL DEFAULT '' COMMENT '搜索引擎（google、bing、yandex）',
    `enabled`          tinyint(1)    NOT NULL DEFAULT 1 COMMENT '是否跟踪（0-否、1-是）',
    `langs`            json          NULL COMMENT '跟踪的链接语言：["en"]',
    `gsc_property`     varchar(200)  NOT NULL DEFAULT '' COMMENT 'Search Console 资源，如 sc-domain:fouwell.com（只用于 Google）',
    `gsc_account`      varchar(200)  NOT NULL DEFAULT '' COMMENT '服务账号邮箱（不是密钥，只用于显示）',
    `last_error`       varchar(300)  NOT NULL DEFAULT '' COMMENT '自动查询最近一次的错误，成功后清空',
    `last_error_time`  datetime      NULL COMMENT '最近错误的时间',
    `last_run_time`    datetime      NULL COMMENT '自动查询最近一次执行时间',
    `last_run_note`    varchar(200)  NOT NULL DEFAULT '' COMMENT '自动查询最近一次的结果，如「查了 200 条，新收录 3 条」',
    `create_time`      datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by`        varchar(32)   NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time`      datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by`        varchar(32)   NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_site_engine` (`site_id`, `engine`),
    KEY `idx_tenant_id` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='收录设置：站点每个搜索引擎是否跟踪、跟踪哪些语言、Search Console 资源';

ALTER TABLE `website_site_secret`
    MODIFY COLUMN `secret_type` varchar(16) NOT NULL DEFAULT '' COMMENT '凭据类型（repo_token-仓库令牌、deploy_key-部署私钥、indexnow_key-IndexNow密钥、gsc_account-Search Console服务账号密钥）';

-- ---------------------------------------------------------------- 菜单与权限
-- 运营管理：商品候选、资料任务、营销任务、视频任务、发品任务、收录任务、素材管理、站点管理
UPDATE `resource` SET `sort` = 8, `update_time` = NOW(), `update_by` = 'sys' WHERE `id` = 100134;
UPDATE `resource` SET `sort` = 7, `update_time` = NOW(), `update_by` = 'sys' WHERE `id` = 100116;
UPDATE `resource` SET `sort` = 5, `update_time` = NOW(), `update_by` = 'sys' WHERE `id` = 100117;
INSERT INTO `resource` (`id`,`pid`,`code`,`name`,`type`,`sort`,`light_icon`,`light_selected_icon`,`dark_icon`,`dark_selected_icon`,`path`,`permission`,`status`,`micro_app`,`create_by`,`update_by`)
SELECT 100135, 100101, 'RS2100135', '收录任务', 2, 6, 'file-search', '', '', '', '/operations/index-tasks', '', 1, '', 'sys', 'sys'
WHERE NOT EXISTS (SELECT 1 FROM `resource` WHERE `id` = 100135);
INSERT INTO `resource` (`id`,`pid`,`code`,`name`,`type`,`sort`,`light_icon`,`light_selected_icon`,`dark_icon`,`dark_selected_icon`,`path`,`permission`,`status`,`micro_app`,`create_by`,`update_by`)
SELECT 110260, 100135, 'RS3110260', '处理收录任务', 3, 1, '', '', '', '', '', 'operations:index:edit', 1, '', 'sys', 'sys'
WHERE NOT EXISTS (SELECT 1 FROM `resource` WHERE `id` = 110260);
UPDATE `tenant_package` SET `menu_ids` = JSON_ARRAY_APPEND(`menu_ids`, '$', 100135)
WHERE `menu_ids` IS NOT NULL AND JSON_VALID(`menu_ids`) AND NOT JSON_CONTAINS(`menu_ids`, '100135');
UPDATE `tenant_package` SET `menu_ids` = JSON_ARRAY_APPEND(`menu_ids`, '$', 110260)
WHERE `menu_ids` IS NOT NULL AND JSON_VALID(`menu_ids`) AND NOT JSON_CONTAINS(`menu_ids`, '110260');
INSERT INTO `role_resource` (`role_code`, `resource_id`, `resource_code`)
SELECT r.`code`, s.`id`, s.`code`
FROM `role` r
JOIN `resource` s ON s.`id` IN (100135, 110260)
WHERE r.`code` = 'ROLE_ADMIN' AND r.`is_built_in` = 1
  AND NOT EXISTS (SELECT 1 FROM `role_resource` y WHERE y.`role_code` = r.`code` AND y.`resource_id` = s.`id`);
