-- 资金账户（openspec fund-accounts）：收款账户改为收付共用的资金账户，分平台 / 个人 / 公司；多币种、适用事业部、默认用途；
-- 资金流水、转账单（ZZ）、对账；结汇单加转出账户。
-- 只新增列与表，旧列（currency_code、business_unit_id、is_default）保留不再使用，便于回退。
-- 回退：DROP TABLE fin_fund_account_currency, fin_fund_account_bu, fin_fund_account_default, fin_fund_txn, fin_fund_transfer, fin_fund_reconcile;
--       ALTER TABLE tenant_bank_account DROP COLUMN category, DROP COLUMN alias, DROP COLUMN can_receive, DROP COLUMN can_pay, DROP COLUMN purpose_note;
--       ALTER TABLE fin_fx_settlement DROP COLUMN out_account_id;
--       删除 resource 100137、100138、110262、110263、110264 及 role_resource、tenant_package 中的引用，菜单 100080 改回「收款账户」、按钮 110181 改回「管理收款账户」；
--       删除 sys_config 中 config_key = 'finance.fund.start-date' 的行与字典项 payment_method / LC。

ALTER TABLE `tenant_bank_account`
    ADD COLUMN `category`     tinyint      NOT NULL DEFAULT 3  COMMENT '分类（1-平台、2-个人、3-公司）' AFTER `tenant_id`,
    ADD COLUMN `alias`        varchar(64)  NOT NULL DEFAULT '' COMMENT '账户简称（列表与下拉显示，如「阿里巴巴」「兴业个人卡」）；空时显示银行 · 户名 尾号' AFTER `category`,
    ADD COLUMN `can_receive`  tinyint      NOT NULL DEFAULT 1  COMMENT '能否收款（0-否、1-是）' AFTER `category`,
    ADD COLUMN `can_pay`      tinyint      NOT NULL DEFAULT 1  COMMENT '能否付款（0-否、1-是）' AFTER `can_receive`,
    ADD COLUMN `purpose_note` varchar(100) NOT NULL DEFAULT '' COMMENT '用途说明，如「俄罗斯人民币收款」「L/C 信用证」' AFTER `can_pay`;

UPDATE `tenant_bank_account`
SET `category` = CASE WHEN `pay_channel` = 4 THEN 1 WHEN `account_type` = 2 THEN 2 ELSE 3 END,
    `alias` = CASE WHEN `pay_channel` = 4 THEN LEFT(`bank_name`, 64) ELSE '' END;

CREATE TABLE `fin_fund_account_currency` (
    `id`              int(11)       NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id`       int(11)       NOT NULL DEFAULT 0      COMMENT '租户ID',
    `account_id`      int(11)       NOT NULL                COMMENT '资金账户（tenant_bank_account.id）',
    `currency_code`   char(3)       NOT NULL                COMMENT '币种',
    `opening_balance` decimal(18,2) NOT NULL DEFAULT 0.00   COMMENT '资金起算日当天开始时的期初余额（原币）',
    `create_time`     datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by`       varchar(32)   NOT NULL DEFAULT 'sys'  COMMENT '创建人',
    `update_time`     datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by`       varchar(32)   NOT NULL DEFAULT 'sys'  COMMENT '更新人',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_fund_cur` (`account_id`, `currency_code`),
    KEY `idx_fund_cur_tenant` (`tenant_id`)
) ENGINE=InnoDB AUTO_INCREMENT=1000 DEFAULT CHARSET=utf8mb4 COMMENT='资金账户的币种与期初余额';

INSERT INTO `fin_fund_account_currency` (`tenant_id`, `account_id`, `currency_code`, `opening_balance`)
SELECT `tenant_id`, `id`, `currency_code`, 0.00 FROM `tenant_bank_account` WHERE `currency_code` <> '';

CREATE TABLE `fin_fund_account_bu` (
    `id`               int(11)     NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id`        int(11)     NOT NULL DEFAULT 0      COMMENT '租户ID',
    `account_id`       int(11)     NOT NULL                COMMENT '资金账户（tenant_bank_account.id）',
    `business_unit_id` int(11)     NOT NULL                COMMENT '适用事业部（department.id）；账户没有行表示全部事业部都能用',
    `create_time`      datetime    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by`        varchar(32) NOT NULL DEFAULT 'sys'  COMMENT '创建人',
    `update_time`      datetime    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by`        varchar(32) NOT NULL DEFAULT 'sys'  COMMENT '更新人',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_fund_bu` (`account_id`, `business_unit_id`),
    KEY `idx_fund_bu_tenant` (`tenant_id`),
    KEY `idx_fund_bu_unit` (`business_unit_id`)
) ENGINE=InnoDB AUTO_INCREMENT=1000 DEFAULT CHARSET=utf8mb4 COMMENT='资金账户的适用事业部';

INSERT INTO `fin_fund_account_bu` (`tenant_id`, `account_id`, `business_unit_id`)
SELECT `tenant_id`, `id`, `business_unit_id` FROM `tenant_bank_account` WHERE `business_unit_id` IS NOT NULL;

CREATE TABLE `fin_fund_account_default` (
    `id`          int(11)     NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id`   int(11)     NOT NULL DEFAULT 0      COMMENT '租户ID',
    `account_id`  int(11)     NOT NULL                COMMENT '资金账户（tenant_bank_account.id）',
    `purpose`     tinyint     NOT NULL                COMMENT '用途（1-默认收款方式、2-默认付款场景）',
    `code`        varchar(32) NOT NULL                COMMENT '收款：付款方式字典 item_code（如 TT、ALIBABA_TA）；付款：场景（CORP、PRIV_BANK、PRIV_ALIPAY、PRIV_WECHAT、REIMBURSE、PART_TIME、FX_IN）',
    `create_time` datetime    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by`   varchar(32) NOT NULL DEFAULT 'sys'  COMMENT '创建人',
    `update_time` datetime    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by`   varchar(32) NOT NULL DEFAULT 'sys'  COMMENT '更新人',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_fund_default` (`account_id`, `purpose`, `code`),
    KEY `idx_fund_default_tenant` (`tenant_id`)
) ENGINE=InnoDB AUTO_INCREMENT=1000 DEFAULT CHARSET=utf8mb4 COMMENT='资金账户的默认用途';

-- 原来的默认账户：银行账户转为「银行转账」的默认收款账户，平台账户转为它的收款平台的默认收款账户；PI 带出的账户不变
INSERT INTO `fin_fund_account_default` (`tenant_id`, `account_id`, `purpose`, `code`)
SELECT `tenant_id`, `id`, 1, CASE WHEN `pay_channel` = 4 AND `platform_method` <> '' THEN `platform_method` ELSE 'TT' END
FROM `tenant_bank_account` WHERE `is_default` = 1 AND `status` = 1;

CREATE TABLE `fin_fund_txn` (
    `id`               bigint        NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id`        int(11)       NOT NULL DEFAULT 0      COMMENT '租户ID',
    `account_id`       int(11)       NOT NULL                COMMENT '资金账户（tenant_bank_account.id）',
    `currency_code`    char(3)       NOT NULL                COMMENT '币种（账户的币种）',
    `txn_date`         date          NOT NULL                COMMENT '流水日期（单据业务日期；冲销为作废当天）',
    `amount`           decimal(18,2) NOT NULL                COMMENT '金额（原币，收入为正、支出为负）',
    `txn_type`         tinyint       NOT NULL                COMMENT '类型（1-收款、2-付款、3-供应商退款、4-客户退款、5-报销付款、6-账户扣款、7-结汇转出、8-结汇转入、9-转出、10-转入、11-对账调整）',
    `source_type`      varchar(8)    NOT NULL                COMMENT '来源单据类型（SK 收款、PY 付款、TK 退款、JH 结汇、ZZ 转账、DZ 对账）',
    `source_id`        bigint        NOT NULL                COMMENT '来源单据ID',
    `source_no`        varchar(32)   NOT NULL DEFAULT ''     COMMENT '来源单号快照',
    `business_unit_id` int(11)       NULL                    COMMENT '事业部',
    `counterparty`     varchar(128)  NOT NULL DEFAULT ''     COMMENT '对方名称',
    `note`             varchar(200)  NOT NULL DEFAULT ''     COMMENT '说明',
    `reversal_of`      bigint        NULL                    COMMENT '冲销的流水ID；冲销流水才有',
    `reversed`         tinyint       NOT NULL DEFAULT 0      COMMENT '是否已被冲销（0-否、1-是）',
    `create_time`      datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by`        varchar(32)   NOT NULL DEFAULT 'sys'  COMMENT '创建人',
    `update_time`      datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by`        varchar(32)   NOT NULL DEFAULT 'sys'  COMMENT '更新人',
    `deleted_at`       datetime      NULL                    COMMENT '软删除时间，NULL表示未删除',
    PRIMARY KEY (`id`),
    KEY `idx_fund_txn_tenant` (`tenant_id`),
    KEY `idx_fund_txn_balance` (`tenant_id`, `account_id`, `currency_code`, `txn_date`),
    KEY `idx_fund_txn_source` (`source_type`, `source_id`),
    KEY `idx_fund_txn_create` (`create_time`),
    KEY `idx_fund_txn_deleted` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=100000 DEFAULT CHARSET=utf8mb4 COMMENT='资金流水：单据保存、作废时自动生成，余额 = 期初 + 流水合计';

CREATE TABLE `fin_fund_transfer` (
    `id`             bigint        NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id`      int(11)       NOT NULL DEFAULT 0      COMMENT '租户ID',
    `transfer_no`    varchar(32)   NOT NULL                COMMENT '转账单号（前缀 + ZZ + 年月日 + 流水）',
    `transfer_date`  date          NOT NULL                COMMENT '转账日期',
    `out_account_id` int(11)       NOT NULL                COMMENT '转出账户',
    `in_account_id`  int(11)       NOT NULL                COMMENT '转入账户',
    `currency_code`  char(3)       NOT NULL                COMMENT '币种',
    `amount`         decimal(18,2) NOT NULL                COMMENT '金额（原币）',
    `remark`         varchar(500)  NOT NULL DEFAULT ''     COMMENT '说明',
    `status`         tinyint(2)    NOT NULL DEFAULT 1      COMMENT '状态（1-有效、2-作废）',
    `void_reason`    varchar(200)  NOT NULL DEFAULT ''     COMMENT '作废原因',
    `voided_at`      datetime      NULL                    COMMENT '作废时间',
    `operator_id`    bigint        NULL                    COMMENT '登记人',
    `create_time`    datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by`      varchar(32)   NOT NULL DEFAULT 'sys'  COMMENT '创建人',
    `update_time`    datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by`      varchar(32)   NOT NULL DEFAULT 'sys'  COMMENT '更新人',
    `deleted_at`     datetime      NULL                    COMMENT '软删除时间，NULL表示未删除',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_fund_transfer_no` (`tenant_id`, `transfer_no`),
    KEY `idx_fund_transfer_tenant` (`tenant_id`),
    KEY `idx_fund_transfer_status` (`status`),
    KEY `idx_fund_transfer_out` (`out_account_id`),
    KEY `idx_fund_transfer_in` (`in_account_id`),
    KEY `idx_fund_transfer_create` (`create_time`),
    KEY `idx_fund_transfer_deleted` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='转账单（ZZ）：同币种资金账户之间调拨';

CREATE TABLE `fin_fund_reconcile` (
    `id`             bigint        NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id`      int(11)       NOT NULL DEFAULT 0      COMMENT '租户ID',
    `account_id`     int(11)       NOT NULL                COMMENT '资金账户',
    `currency_code`  char(3)       NOT NULL                COMMENT '币种',
    `reconcile_date` date          NOT NULL                COMMENT '对账日期（当天结束时的余额）',
    `actual_balance` decimal(18,2) NOT NULL                COMMENT '实际余额（平台后台、网银显示）',
    `system_balance` decimal(18,2) NOT NULL                COMMENT '对账时的系统余额',
    `diff_amount`    decimal(18,2) NOT NULL                COMMENT '差额 = 实际余额 − 系统余额，生成对账调整流水',
    `note`           varchar(300)  NOT NULL DEFAULT ''     COMMENT '说明（平台、公司账户有差额时必填）',
    `status`         tinyint(2)    NOT NULL DEFAULT 1      COMMENT '状态（1-有效、2-作废）',
    `void_reason`    varchar(200)  NOT NULL DEFAULT ''     COMMENT '作废原因',
    `voided_at`      datetime      NULL                    COMMENT '作废时间',
    `create_time`    datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by`      varchar(32)   NOT NULL DEFAULT 'sys'  COMMENT '创建人',
    `update_time`    datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by`      varchar(32)   NOT NULL DEFAULT 'sys'  COMMENT '更新人',
    `deleted_at`     datetime      NULL                    COMMENT '软删除时间，NULL表示未删除',
    PRIMARY KEY (`id`),
    KEY `idx_fund_rec_tenant` (`tenant_id`),
    KEY `idx_fund_rec_account` (`account_id`, `currency_code`, `reconcile_date`),
    KEY `idx_fund_rec_status` (`status`),
    KEY `idx_fund_rec_create` (`create_time`),
    KEY `idx_fund_rec_deleted` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='资金账户对账记录';

ALTER TABLE `fin_fx_settlement`
    ADD COLUMN `out_account_id` int(11) NULL COMMENT '转出账户（外币从哪个平台或账户结汇出去）；NULL 为历史单据' AFTER `bank_account_id`,
    ADD KEY `idx_fx_out_account` (`out_account_id`);

-- 付款方式字典加「信用证」（线下）
INSERT INTO `dict_item` (`tenant_id`, `dict_type_id`, `dict_type`, `item_code`, `item_name`, `item_name_en`, `item_value`, `sort_order`, `is_default`, `status`, `remark`, `create_by`, `update_by`)
SELECT 0, t.`id`, t.`dict_type`, 'LC', '信用证', 'Letter of Credit (L/C)', 'OFFLINE', 7, 0, 1, '', 'sys', 'sys'
FROM `dict_type` t
WHERE t.`dict_type` = 'payment_method' AND t.`tenant_id` = 0
  AND NOT EXISTS (SELECT 1 FROM `dict_item` i WHERE i.`dict_type_id` = t.`id` AND i.`item_code` = 'LC');

-- ---------------------------------------------------------------- 菜单
UPDATE `resource` SET `name` = '资金账户', `update_time` = NOW(), `update_by` = 'sys' WHERE `id` = 100080;
UPDATE `resource` SET `name` = '管理资金账户', `update_time` = NOW(), `update_by` = 'sys' WHERE `id` = 110181;

-- 财务管理：结汇管理（sort 4）之后插入资金余额、转账管理
UPDATE `resource` SET `sort` = `sort` + 2, `update_time` = NOW()
WHERE `pid` = 100083 AND `sort` >= 5 AND `id` NOT IN (100137, 100138);

INSERT INTO `resource` (`id`,`pid`,`code`,`name`,`type`,`sort`,`light_icon`,`light_selected_icon`,`dark_icon`,`dark_selected_icon`,`path`,`permission`,`status`,`micro_app`,`create_by`,`update_by`)
SELECT 100137, 100083, 'RS2100137', '资金余额', 2, 5, 'wallet', '', '', '', '/finance/fund-balances', '', 1, '', 'sys', 'sys'
WHERE NOT EXISTS (SELECT 1 FROM `resource` WHERE `id` = 100137);
INSERT INTO `resource` (`id`,`pid`,`code`,`name`,`type`,`sort`,`light_icon`,`light_selected_icon`,`dark_icon`,`dark_selected_icon`,`path`,`permission`,`status`,`micro_app`,`create_by`,`update_by`)
SELECT 100138, 100083, 'RS2100138', '转账管理', 2, 6, 'swap', '', '', '', '/finance/fund-transfers', '', 1, '', 'sys', 'sys'
WHERE NOT EXISTS (SELECT 1 FROM `resource` WHERE `id` = 100138);
INSERT INTO `resource` (`id`,`pid`,`code`,`name`,`type`,`sort`,`light_icon`,`light_selected_icon`,`dark_icon`,`dark_selected_icon`,`path`,`permission`,`status`,`micro_app`,`create_by`,`update_by`)
SELECT 110262, 100138, 'RS3110262', '转账登记', 3, 1, '', '', '', '', '', 'finance:fund:transfer', 1, '', 'sys', 'sys'
WHERE NOT EXISTS (SELECT 1 FROM `resource` WHERE `id` = 110262);
INSERT INTO `resource` (`id`,`pid`,`code`,`name`,`type`,`sort`,`light_icon`,`light_selected_icon`,`dark_icon`,`dark_selected_icon`,`path`,`permission`,`status`,`micro_app`,`create_by`,`update_by`)
SELECT 110263, 100137, 'RS3110263', '对账登记', 3, 1, '', '', '', '', '', 'finance:fund:reconcile', 1, '', 'sys', 'sys'
WHERE NOT EXISTS (SELECT 1 FROM `resource` WHERE `id` = 110263);
INSERT INTO `resource` (`id`,`pid`,`code`,`name`,`type`,`sort`,`light_icon`,`light_selected_icon`,`dark_icon`,`dark_selected_icon`,`path`,`permission`,`status`,`micro_app`,`create_by`,`update_by`)
SELECT 110264, 100080, 'RS3110264', '起算日与期初', 3, 2, '', '', '', '', '', 'system:bank-account:opening', 1, '', 'sys', 'sys'
WHERE NOT EXISTS (SELECT 1 FROM `resource` WHERE `id` = 110264);

-- 有结汇管理的套餐加上资金余额、转账管理与两个按钮；有收款账户的套餐加上起算日与期初
UPDATE `tenant_package` SET `menu_ids` = JSON_ARRAY_APPEND(`menu_ids`, '$', 100137)
WHERE `menu_ids` IS NOT NULL AND JSON_VALID(`menu_ids`) AND JSON_CONTAINS(`menu_ids`, '100107') AND NOT JSON_CONTAINS(`menu_ids`, '100137');
UPDATE `tenant_package` SET `menu_ids` = JSON_ARRAY_APPEND(`menu_ids`, '$', 100138)
WHERE `menu_ids` IS NOT NULL AND JSON_VALID(`menu_ids`) AND JSON_CONTAINS(`menu_ids`, '100107') AND NOT JSON_CONTAINS(`menu_ids`, '100138');
UPDATE `tenant_package` SET `menu_ids` = JSON_ARRAY_APPEND(`menu_ids`, '$', 110262)
WHERE `menu_ids` IS NOT NULL AND JSON_VALID(`menu_ids`) AND JSON_CONTAINS(`menu_ids`, '100107') AND NOT JSON_CONTAINS(`menu_ids`, '110262');
UPDATE `tenant_package` SET `menu_ids` = JSON_ARRAY_APPEND(`menu_ids`, '$', 110263)
WHERE `menu_ids` IS NOT NULL AND JSON_VALID(`menu_ids`) AND JSON_CONTAINS(`menu_ids`, '100107') AND NOT JSON_CONTAINS(`menu_ids`, '110263');
UPDATE `tenant_package` SET `menu_ids` = JSON_ARRAY_APPEND(`menu_ids`, '$', 110264)
WHERE `menu_ids` IS NOT NULL AND JSON_VALID(`menu_ids`) AND JSON_CONTAINS(`menu_ids`, '100080') AND NOT JSON_CONTAINS(`menu_ids`, '110264');

-- 已有结汇管理的角色同样获得资金余额、转账管理与两个按钮；能管理收款账户的角色获得起算日与期初
INSERT INTO `role_resource` (`role_code`, `resource_id`, `resource_code`)
SELECT DISTINCT y.`role_code`, s.`id`, s.`code`
FROM `role_resource` y
JOIN `resource` s ON s.`id` IN (100137, 100138, 110262, 110263)
WHERE y.`resource_id` = 100107
  AND NOT EXISTS (SELECT 1 FROM `role_resource` z WHERE z.`role_code` = y.`role_code` AND z.`resource_id` = s.`id`);
INSERT INTO `role_resource` (`role_code`, `resource_id`, `resource_code`)
SELECT DISTINCT y.`role_code`, s.`id`, s.`code`
FROM `role_resource` y
JOIN `resource` s ON s.`id` = 110264
WHERE y.`resource_id` = 110181
  AND NOT EXISTS (SELECT 1 FROM `role_resource` z WHERE z.`role_code` = y.`role_code` AND z.`resource_id` = s.`id`);
