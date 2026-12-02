-- 兼职结算（openspec part-time-sourcing-settlement）：兼职采购按询价任务计件，按人结算并生成私对私费用单。
-- 回退：作废已生成的结算单与费用单后，删两张表、系统参数、菜单与按钮（resource 100136、110261 及 role_resource、tenant_package 中的引用）。

CREATE TABLE IF NOT EXISTS `fin_part_time_piece` (
    `id`                  bigint        NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id`           int           NOT NULL DEFAULT 0 COMMENT '租户ID',
    `task_id`             bigint        NOT NULL COMMENT '询价任务（sourcing_task.id）',
    `customer_inquiry_id` bigint        NOT NULL DEFAULT 0 COMMENT '询盘单（customer_inquiry.id）',
    `user_id`             bigint        NOT NULL COMMENT '兼职采购（用户ID）',
    `approved_date`       date          NOT NULL COMMENT '审核通过日期（计件日期，按它结算）',
    `approved_at`         datetime      NOT NULL COMMENT '审核通过时间',
    `reviewer_id`         bigint        NOT NULL DEFAULT 0 COMMENT '审核人',
    `unit_price`          decimal(18,2) NOT NULL COMMENT '计件单价（人民币，记件时的单价快照，HALF_UP 两位）',
    `settlement_id`       bigint        NULL COMMENT '兼职结算单；NULL 表示未结算',
    `deleted_at`          datetime      NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time`         datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by`           varchar(32)   NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time`         datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by`           varchar(32)   NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_pt_piece` (`tenant_id`, `task_id`, `user_id`),
    KEY `idx_pt_piece_tenant` (`tenant_id`),
    KEY `idx_pt_piece_user` (`user_id`, `settlement_id`, `approved_date`),
    KEY `idx_pt_piece_settlement` (`settlement_id`),
    KEY `idx_pt_piece_inquiry` (`customer_inquiry_id`),
    KEY `idx_pt_piece_create` (`create_time`),
    KEY `idx_pt_piece_deleted` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='兼职计件：一个询价任务、一个兼职记一件（审核通过时记下）';

CREATE TABLE IF NOT EXISTS `fin_part_time_settlement` (
    `id`                 bigint        NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id`          int           NOT NULL DEFAULT 0 COMMENT '租户ID',
    `settle_no`          varchar(24)   NOT NULL DEFAULT '' COMMENT '兼职结算单号（JZ + 年月日 + 3 位流水）',
    `user_id`            bigint        NOT NULL COMMENT '兼职采购（用户ID）',
    `period_from`        date          NOT NULL COMMENT '结算期间起（最早一件的审核通过日期）',
    `period_to`          date          NOT NULL COMMENT '结算期间止（截止日期）',
    `piece_count`        int           NOT NULL DEFAULT 0 COMMENT '件数',
    `currency_code`      char(3)       NOT NULL DEFAULT 'CNY' COMMENT '币种（固定人民币）',
    `amount`             decimal(18,2) NOT NULL COMMENT '结算金额（各件单价之和）',
    `amount_cny`         decimal(18,2) NOT NULL COMMENT '结算金额人民币（同 amount）',
    `pay_date`           date          NOT NULL COMMENT '付款日期（生成费用单的发生日期）',
    `bank_account_id`    int           NOT NULL COMMENT '我方付款账户（收款账户里的对私账户）',
    `payee_channel`      tinyint       NOT NULL COMMENT '对方收款方式（1-支付宝、2-微信、3-银行卡）',
    `payee_account_name` varchar(50)   NOT NULL DEFAULT '' COMMENT '对方户名',
    `payee_account_no`   varchar(50)   NOT NULL DEFAULT '' COMMENT '对方账号（下次结算带出；查询展示脱敏）',
    `expense_id`         bigint        NULL COMMENT '生成的私对私费用单（fin_expense.id）',
    `status`             tinyint(2)    NOT NULL DEFAULT 1 COMMENT '状态（1-有效、2-已作废）',
    `void_reason`        varchar(200)  NOT NULL DEFAULT '' COMMENT '作废原因',
    `remark`             varchar(500)  NOT NULL DEFAULT '' COMMENT '备注',
    `operator_id`        bigint        NOT NULL DEFAULT 0 COMMENT '结算人',
    `deleted_at`         datetime      NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time`        datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by`          varchar(32)   NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time`        datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by`          varchar(32)   NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    KEY `idx_pt_settle_tenant` (`tenant_id`),
    KEY `idx_pt_settle_user` (`user_id`),
    KEY `idx_pt_settle_status` (`status`),
    KEY `idx_pt_settle_expense` (`expense_id`),
    KEY `idx_pt_settle_create` (`create_time`),
    KEY `idx_pt_settle_deleted` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='兼职结算单（JZ）：按人结算到截止日，生成私对私费用单';

-- ---------------------------------------------------------------- 计件单价
INSERT INTO `sys_config` (`tenant_id`, `config_key`, `config_name`, `config_value`, `config_type`, `is_builtin`, `config_group`, `remark`, `create_by`, `update_by`)
SELECT 0, 'finance.part-time.piece-price', '兼职询价计件单价', '3.00', 'STRING', 1, 'finance',
       '每个询价任务（一个兼职）审核通过记一件的单价（人民币）；在「兼职结算」页修改，只影响之后审核通过的任务', 'sys', 'sys'
WHERE NOT EXISTS (SELECT 1 FROM `sys_config` c WHERE c.`config_key` = 'finance.part-time.piece-price' AND c.`tenant_id` = 0);

-- ---------------------------------------------------------------- 菜单与按钮（财务管理 → 兼职结算，排在费用管理之后）
UPDATE `resource` SET `sort` = `sort` + 1, `update_time` = NOW()
WHERE `pid` = 100083 AND `sort` >= 9 AND `id` <> 100136;

INSERT INTO `resource` (`id`,`pid`,`code`,`name`,`type`,`sort`,`light_icon`,`light_selected_icon`,`dark_icon`,`dark_selected_icon`,`path`,`permission`,`status`,`micro_app`,`create_by`,`update_by`)
SELECT 100136, 100083, 'RS2100136', '兼职结算', 2, 9, 'team', '', '', '', '/finance/part-time-settlements', '', 1, '', 'sys', 'sys'
WHERE NOT EXISTS (SELECT 1 FROM `resource` WHERE `id` = 100136);
INSERT INTO `resource` (`id`,`pid`,`code`,`name`,`type`,`sort`,`light_icon`,`light_selected_icon`,`dark_icon`,`dark_selected_icon`,`path`,`permission`,`status`,`micro_app`,`create_by`,`update_by`)
SELECT 110261, 100136, 'RS3110261', '兼职结算', 3, 1, '', '', '', '', '', 'finance:part-time:settle', 1, '', 'sys', 'sys'
WHERE NOT EXISTS (SELECT 1 FROM `resource` WHERE `id` = 110261);

UPDATE `tenant_package` SET `menu_ids` = JSON_ARRAY_APPEND(`menu_ids`, '$', 100136)
WHERE `menu_ids` IS NOT NULL AND JSON_VALID(`menu_ids`) AND JSON_CONTAINS(`menu_ids`, '100106') AND NOT JSON_CONTAINS(`menu_ids`, '100136');
UPDATE `tenant_package` SET `menu_ids` = JSON_ARRAY_APPEND(`menu_ids`, '$', 110261)
WHERE `menu_ids` IS NOT NULL AND JSON_VALID(`menu_ids`) AND JSON_CONTAINS(`menu_ids`, '100106') AND NOT JSON_CONTAINS(`menu_ids`, '110261');

INSERT INTO `role_resource` (`role_code`, `resource_id`, `resource_code`)
SELECT r.`code`, s.`id`, s.`code`
FROM `role` r
JOIN `resource` s ON s.`id` IN (100136, 110261)
WHERE r.`code` = 'ROLE_ADMIN' AND r.`is_built_in` = 1
  AND NOT EXISTS (SELECT 1 FROM `role_resource` y WHERE y.`role_code` = r.`code` AND y.`resource_id` = s.`id`);

-- ---------------------------------------------------------------- 历史计件补记（用户 2026-12-02 确认从 2026-11-01 起）
-- 兼职的回价审核通过后状态为已提交（2）且有审核时间；修改后重新通过时旧版本被软删除，所以不按 deleted_at 过滤，
-- 按「任务 + 兼职」取最早一次审核通过的时间，早于 2026-11-01 的不补记。单价 3.00，状态未结算。
INSERT IGNORE INTO `fin_part_time_piece`
    (`tenant_id`, `task_id`, `customer_inquiry_id`, `user_id`, `approved_date`, `approved_at`, `reviewer_id`, `unit_price`, `create_by`, `update_by`)
SELECT q.`tenant_id`, q.`task_id`, MAX(q.`customer_inquiry_id`), q.`quoted_by`, DATE(MIN(q.`reviewed_at`)), MIN(q.`reviewed_at`),
       COALESCE(MAX(q.`reviewed_by`), 0), 3.00, 'sys', 'sys'
FROM `sourcing_quote` q
WHERE q.`status` = 2 AND q.`reviewed_at` IS NOT NULL AND q.`task_id` IS NOT NULL AND q.`quoted_by` IS NOT NULL
GROUP BY q.`tenant_id`, q.`task_id`, q.`quoted_by`
HAVING MIN(q.`reviewed_at`) >= '2026-11-01';
