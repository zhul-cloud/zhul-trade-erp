-- 汇兑差异单与成本调整确认（openspec fx-difference-confirm，台账 BUS-133）
-- 1. fin_fx_difference / _item   汇兑差异单与明细
-- 2. fin_fx_cutover_item         启用切换的收款单原值，恢复时用
-- 3. payment_receipt             旧口径标记
-- 4. fin_other_income            汇兑差异来源，同一张差异单只能有一笔有效收入
-- 5. inv_cost_adjust、inv_batch  状态、达到上限的原因、确认人；批次所在的待确认单
-- 6. sys_config、resource        三项上限、两个按钮权限
-- 只建表、加列、加设置与权限，不改收款金额；存量成本调整单都是已生效。旧版本可以照常运行：
-- 回退应用前须先把待确认的成本调整单全部确认或取消，否则旧版本会把它当成已生效。

CREATE TABLE IF NOT EXISTS `fin_fx_difference` (
    `id`                bigint        NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id`         int           NOT NULL DEFAULT 0 COMMENT '租户ID',
    `difference_no`     varchar(32)   NOT NULL DEFAULT '' COMMENT '汇兑差异单号（HD + 年月日 + 当日流水，如 HD20261223001）',
    `settlement_id`     bigint        NOT NULL COMMENT '来源结汇单ID，关联fin_fx_settlement.id',
    `settle_no`         varchar(32)   NOT NULL DEFAULT '' COMMENT '来源结汇单号',
    `difference_date`   date          NOT NULL COMMENT '差异日期 = 结汇日期',
    `business_unit_id`  int           NULL COMMENT '所属事业部ID，公司没有事业部时为空',
    `currency_code`     varchar(8)    NOT NULL DEFAULT '' COMMENT '结汇币种',
    `amount`            decimal(18,2) NOT NULL DEFAULT 0 COMMENT '结汇金额（原币）',
    `book_rate`         decimal(18,6) NOT NULL DEFAULT 0 COMMENT '账面平均汇率 = 账面人民币 ÷ 结汇金额，HALF_UP 6 位',
    `settle_rate`       decimal(18,6) NOT NULL DEFAULT 0 COMMENT '结汇汇率，6 位',
    `book_cny`          decimal(18,2) NOT NULL DEFAULT 0 COMMENT '账面人民币 = 逐笔分摊外币 × 记账汇率（HALF_UP 2 位）之和',
    `actual_cny`        decimal(18,2) NOT NULL DEFAULT 0 COMMENT '实际入账人民币',
    `fee_cny`           decimal(18,2) NOT NULL DEFAULT 0 COMMENT '结汇手续费人民币（正数，减少损益）',
    `gain_cny`          decimal(18,2) NOT NULL DEFAULT 0 COMMENT '计入汇兑损益 = 实际入账 − 账面，收益为正、损失为负',
    `deviation`         decimal(18,2) NOT NULL DEFAULT 0 COMMENT '偏离（%）=（结汇汇率 ÷ 账面平均汇率 − 1）× 100，HALF_UP 2 位',
    `over_limit`        tinyint(2)    NOT NULL DEFAULT 0 COMMENT '是否偏离过大（0-否、1-是），按生成时的上限判断',
    `status`            tinyint(2)    NOT NULL DEFAULT 1 COMMENT '状态（1-待确认、2-已确认、3-已作废）',
    `income_id`         bigint        NULL COMMENT '确认后生成的汇兑损益，关联fin_other_income.id',
    `confirm_note`      varchar(200)  NOT NULL DEFAULT '' COMMENT '确认说明，偏离过大时必填',
    `confirmed_by`      bigint        NULL COMMENT '确认人ID，关联sys_user.id',
    `confirmed_by_name` varchar(64)   NOT NULL DEFAULT '' COMMENT '确认人姓名快照',
    `confirmed_at`      datetime      NULL COMMENT '确认时间',
    `void_reason`       varchar(255)  NOT NULL DEFAULT '' COMMENT '作废原因（随结汇单作废）',
    `remark`            varchar(500)  NOT NULL DEFAULT '' COMMENT '备注',
    `active_key`        bigint        GENERATED ALWAYS AS (IF(`status` <> 3 AND `deleted_at` IS NULL, `settlement_id`, NULL)) VIRTUAL COMMENT '有效差异单的结汇单ID，保证一张结汇单只有一张有效差异单',
    `deleted_at`        datetime      NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time`       datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by`         varchar(32)   NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time`       datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by`         varchar(32)   NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_tenant_difference_no` (`tenant_id`, `difference_no`),
    UNIQUE KEY `uk_active_settlement` (`active_key`),
    KEY `idx_tenant_id` (`tenant_id`),
    KEY `idx_settlement_id` (`settlement_id`),
    KEY `idx_difference_date` (`difference_date`),
    KEY `idx_business_unit_id` (`business_unit_id`),
    KEY `idx_status` (`status`),
    KEY `idx_create_time` (`create_time`),
    KEY `idx_update_time` (`update_time`),
    KEY `idx_deleted_at` (`deleted_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='汇兑差异单（登记结汇单时自动生成）';

CREATE TABLE IF NOT EXISTS `fin_fx_difference_item` (
    `id`             bigint        NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id`      int           NOT NULL DEFAULT 0 COMMENT '租户ID',
    `difference_id`  bigint        NOT NULL COMMENT '汇兑差异单ID，关联fin_fx_difference.id',
    `receipt_id`     bigint        NOT NULL COMMENT '收款单ID，关联payment_receipt.id',
    `amount`         decimal(18,2) NOT NULL DEFAULT 0 COMMENT '分摊外币',
    `book_rate`      decimal(18,6) NOT NULL DEFAULT 0 COMMENT '收款单的记账汇率；旧口径为结汇汇率',
    `book_cny`       decimal(18,2) NOT NULL DEFAULT 0 COMMENT '账面人民币，HALF_UP 2 位',
    `actual_cny`     decimal(18,2) NOT NULL DEFAULT 0 COMMENT '实际人民币（已扣分到的手续费），合计等于实际入账',
    `fee_cny`        decimal(18,2) NOT NULL DEFAULT 0 COMMENT '分到的结汇手续费人民币',
    `diff_cny`       decimal(18,2) NOT NULL DEFAULT 0 COMMENT '差额 = 实际人民币 − 账面人民币',
    `legacy`         tinyint(2)    NOT NULL DEFAULT 0 COMMENT '是否旧口径收款单（0-否、1-是），旧口径按实际人民币计账面、汇率不产生差异',
    `sort_order`     int           NOT NULL DEFAULT 0 COMMENT '先进先出的先后',
    `deleted_at`     datetime      NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time`    datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by`      varchar(32)   NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time`    datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by`      varchar(32)   NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    KEY `idx_tenant_id` (`tenant_id`),
    KEY `idx_difference_id` (`difference_id`),
    KEY `idx_receipt_id` (`receipt_id`),
    KEY `idx_create_time` (`create_time`),
    KEY `idx_deleted_at` (`deleted_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='汇兑差异单明细（每笔收款单一行）';

CREATE TABLE IF NOT EXISTS `fin_fx_cutover_item` (
    `id`                 bigint        NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id`          int           NOT NULL DEFAULT 0 COMMENT '租户ID',
    `kind`               tinyint(2)    NOT NULL COMMENT '类型（1-恢复记账汇率的收款单、2-标为旧口径的收款单、3-补生成的汇兑差异单）',
    `ref_id`             bigint        NOT NULL COMMENT '收款单ID或汇兑差异单ID',
    `old_exchange_rate`  decimal(18,6) NULL COMMENT '切换前的到账汇率',
    `old_amount_cny`     decimal(18,2) NULL COMMENT '切换前的毛额折人民币',
    `old_net_amount_cny` decimal(18,2) NULL COMMENT '切换前的实收人民币',
    `old_rate_source`    tinyint       NULL COMMENT '切换前的汇率来源（同payment_receipt.rate_source）',
    `reverted_at`        datetime      NULL COMMENT '恢复时间，NULL表示切换有效',
    `deleted_at`         datetime      NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time`        datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by`          varchar(32)   NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time`        datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by`          varchar(32)   NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    KEY `idx_tenant_id` (`tenant_id`),
    KEY `idx_ref_id` (`ref_id`),
    KEY `idx_create_time` (`create_time`),
    KEY `idx_deleted_at` (`deleted_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='汇兑差异启用切换记录（恢复时用）';

ALTER TABLE `payment_receipt`
    ADD COLUMN `fx_legacy` tinyint(2) NOT NULL DEFAULT 0 COMMENT '是否旧口径（0-否、1-是）：历史迁移或已结账月份结汇过的外币收款单，汇率与人民币保持原值，以后结汇不产生汇率差额' AFTER `book_rate`,
    MODIFY COLUMN `exchange_rate` decimal(18,6) NOT NULL DEFAULT 1.000000 COMMENT '折人民币汇率：外币到账为登记时的记账汇率，结汇后不变；旧口径为当时的结汇汇率';
UPDATE `payment_receipt` SET `fx_legacy` = 1 WHERE `kind` = 2 AND `migrated` = 1 AND `currency_code` <> 'CNY';

ALTER TABLE `fin_other_income`
    MODIFY COLUMN `source_type` varchar(16) NOT NULL DEFAULT '' COMMENT '来源（空-手动登记、REFUND-余额提现的汇兑损益、FX_DIFF-汇兑差异单的汇兑损益）',
    ADD COLUMN `fx_diff_key` bigint GENERATED ALWAYS AS (IF(`source_type` = 'FX_DIFF' AND `status` = 1 AND `deleted_at` IS NULL, `source_id`, NULL)) VIRTUAL COMMENT '有效汇兑损益的汇兑差异单ID，防止重复生成',
    ADD UNIQUE KEY `uk_fx_diff_key` (`fx_diff_key`);

ALTER TABLE `inv_cost_adjust`
    ADD COLUMN `status` tinyint(2) NOT NULL DEFAULT 2 COMMENT '状态（1-待确认、2-已生效、3-已取消）' AFTER `period_month`,
    ADD COLUMN `max_change_percent` decimal(18,2) NULL COMMENT '批次单位成本变化比例的最大绝对值（%），原单位成本为 0 的不算' AFTER `other_amount`,
    ADD COLUMN `confirm_reason` varchar(200) NOT NULL DEFAULT '' COMMENT '需要确认的原因（达到了哪个上限），空表示不需要确认' AFTER `max_change_percent`,
    ADD COLUMN `confirm_note` varchar(200) NOT NULL DEFAULT '' COMMENT '确认说明' AFTER `confirm_reason`,
    ADD COLUMN `confirmed_by` bigint NULL COMMENT '确认人ID，关联sys_user.id' AFTER `confirm_note`,
    ADD COLUMN `confirmed_by_name` varchar(64) NOT NULL DEFAULT '' COMMENT '确认人姓名快照' AFTER `confirmed_by`,
    ADD COLUMN `confirmed_at` datetime NULL COMMENT '确认时间' AFTER `confirmed_by_name`,
    ADD KEY `idx_status` (`status`);
UPDATE `inv_cost_adjust` a
    JOIN (SELECT `adjust_id`, MAX(ABS(`new_unit_cost` - `old_unit_cost`) / ABS(`old_unit_cost`)) * 100 AS p
          FROM `inv_cost_adjust_item` WHERE `old_unit_cost` <> 0 AND `deleted_at` IS NULL GROUP BY `adjust_id`) x ON x.`adjust_id` = a.`id`
SET a.`max_change_percent` = ROUND(x.p, 2);

ALTER TABLE `inv_batch`
    ADD COLUMN `pending_adjust_id` bigint NULL COMMENT '所在的待确认成本调整单ID，关联inv_cost_adjust.id；一个批次同时只在一张里，NULL表示没有' AFTER `cost_claim`,
    ADD KEY `idx_pending_adjust_id` (`pending_adjust_id`);

INSERT INTO `sys_config` (`tenant_id`, `config_key`, `config_name`, `config_value`, `config_type`, `is_builtin`, `config_group`, `remark`, `create_by`, `update_by`)
SELECT v.* FROM (
              SELECT 0 AS a, 'finance.fx.deviation-limit' AS b, '结汇汇率偏离上限（%）' AS c, '2' AS d, 'STRING' AS e, 1 AS f, 'finance' AS g, '结汇汇率与账面平均汇率相差达到这个比例时，登记前要核对银行水单，确认汇兑差异要填原因；大于 0' AS h, 'sys' AS i, 'sys' AS j
    UNION ALL SELECT 0, 'inventory.cost-adjust.amount-limit', '成本调整确认金额上限（元）', '500', 'STRING', 1, 'inventory', '一张成本调整单的合计达到这个金额时要确认才生效；大于 0', 'sys', 'sys'
    UNION ALL SELECT 0, 'inventory.cost-adjust.percent-limit', '成本调整确认比例上限（%）', '5', 'STRING', 1, 'inventory', '任一批次的单位成本变化达到这个比例，并且合计满 100 元时要确认才生效；大于 0', 'sys', 'sys'
) v
WHERE NOT EXISTS (SELECT 1 FROM `sys_config` s WHERE s.`tenant_id` = 0 AND s.`config_key` = v.b);

INSERT INTO `resource` (`id`,`pid`,`code`,`name`,`type`,`sort`,`light_icon`,`light_selected_icon`,`dark_icon`,`dark_selected_icon`,`path`,`permission`,`status`,`micro_app`,`create_by`,`update_by`)
SELECT v.* FROM (
              SELECT 110270 AS id, 100107 AS pid, 'RS3110270' AS code, '确认汇兑差异' AS name, 3 AS type, 2 AS sort, '' AS li, '' AS lsi, '' AS di, '' AS dsi, '' AS path, 'finance:fx:confirm' AS permission, 1 AS status, '' AS micro_app, 'sys' AS cb, 'sys' AS ub
    UNION ALL SELECT 110271, 100129, 'RS3110271', '确认成本调整', 3, 1, '', '', '', '', '', 'inventory:cost-adjust:confirm', 1, '', 'sys', 'sys'
) v
WHERE NOT EXISTS (SELECT 1 FROM `resource` r WHERE r.`id` = v.id);

UPDATE `tenant_package` SET `menu_ids` = JSON_ARRAY_APPEND(`menu_ids`, '$', 110270)
WHERE `menu_ids` IS NOT NULL AND JSON_VALID(`menu_ids`) AND JSON_CONTAINS(`menu_ids`, '100107') AND NOT JSON_CONTAINS(`menu_ids`, '110270');
UPDATE `tenant_package` SET `menu_ids` = JSON_ARRAY_APPEND(`menu_ids`, '$', 110271)
WHERE `menu_ids` IS NOT NULL AND JSON_VALID(`menu_ids`) AND JSON_CONTAINS(`menu_ids`, '100129') AND NOT JSON_CONTAINS(`menu_ids`, '110271');

-- 角色：能登记结汇的可以确认汇兑差异；有成本调整菜单、又能结账的可以确认成本调整；内置管理员都有
INSERT INTO `role_resource` (`role_code`, `resource_id`, `resource_code`)
SELECT DISTINCT x.`role_code`, s.`id`, s.`code`
FROM `role_resource` x
JOIN `resource` s ON (s.`id` = 110270 AND x.`resource_id` = 110208) OR (s.`id` = 110271 AND x.`resource_id` = 110252)
WHERE (s.`id` = 110270 OR EXISTS (SELECT 1 FROM `role_resource` m WHERE m.`role_code` = x.`role_code` AND m.`resource_id` = 100129))
  AND NOT EXISTS (SELECT 1 FROM `role_resource` y WHERE y.`role_code` = x.`role_code` AND y.`resource_id` = s.`id`);
INSERT INTO `role_resource` (`role_code`, `resource_id`, `resource_code`)
SELECT DISTINCT r.`code`, s.`id`, s.`code`
FROM `role` r
JOIN `resource` s ON s.`id` IN (110270, 110271)
WHERE r.`code` = 'ROLE_ADMIN' AND r.`is_built_in` = 1
  AND NOT EXISTS (SELECT 1 FROM `role_resource` y WHERE y.`role_code` = r.`code` AND y.`resource_id` = s.`id`);
