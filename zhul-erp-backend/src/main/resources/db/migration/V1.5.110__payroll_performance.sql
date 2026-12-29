-- 工资管理：绩效达标、月业绩目标、提成订单留底（openspec payroll-performance）。只加列、建表，不改已有工资金额。
-- 回退：可直接回退应用版本，旧版本忽略新列新表；彻底删除时删下列新列和 pay_setting、pay_sheet_order 两张表。

ALTER TABLE `pay_grade`
    ADD COLUMN `monthly_target` decimal(18,2) NULL COMMENT '月业绩目标（人民币）；NULL 表示没有目标，绩效默认达标' AFTER `performance_cap`;

ALTER TABLE `pay_position`
    ADD COLUMN `monthly_target` decimal(18,2) NULL COMMENT '月业绩目标按人调整（人民币）；NULL 表示取职级' AFTER `full_attendance`;

ALTER TABLE `pay_sheet_line`
    ADD COLUMN `month_sales` decimal(18,2) NULL COMMENT '当月业绩（人民币，HALF_UP 两位）；NULL 表示没有系统账号或不计绩效' AFTER `performance_cap`,
    ADD COLUMN `month_target` decimal(18,2) NULL COMMENT '计算时的月业绩目标（人民币）；NULL 表示没有目标' AFTER `month_sales`,
    ADD COLUMN `performance_line` decimal(9,6) NULL COMMENT '计算时的绩效达标线（小数，0.75 = 75%）' AFTER `month_target`,
    ADD COLUMN `performance_sys` tinyint(2) NULL COMMENT '系统判断绩效是否达标（0-否、1-是）；NULL 表示还没计算或不计绩效' AFTER `performance_line`,
    ADD COLUMN `performance_manual` tinyint(2) NOT NULL DEFAULT 0 COMMENT '绩效奖金是否手工改过（0-否、1-是）；手工改过的重新计算时保留' AFTER `performance_sys`;

-- 以前的绩效都是手工填的：重新计算时不能覆盖。不动更新时间
UPDATE `pay_sheet_line` SET `performance_manual` = 1 WHERE `performance` <> 0;

CREATE TABLE IF NOT EXISTS `pay_setting` (
    `id` bigint NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id` int NOT NULL DEFAULT 0 COMMENT '租户ID',
    `performance_line` decimal(9,6) NOT NULL DEFAULT 0.750000 COMMENT '绩效达标线（小数，0.75 = 75%）',
    `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by` varchar(32) NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by` varchar(32) NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_pay_setting_tenant_id` (`tenant_id`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='工资设置（每个租户一行）';

CREATE TABLE IF NOT EXISTS `pay_sheet_order` (
    `id` bigint NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id` int NOT NULL DEFAULT 0 COMMENT '租户ID',
    `line_id` bigint NOT NULL COMMENT '工资表明细（pay_sheet_line.id）',
    `so_id` bigint NOT NULL COMMENT '销售订单（sales_order.id）',
    `so_no` varchar(32) NOT NULL DEFAULT '' COMMENT '销售订单号（快照）',
    `sales_date` date NOT NULL COMMENT '销售日期（快照）',
    `revenue` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '收入（人民币，HALF_UP 两位）',
    `refund` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '售后退款（人民币，HALF_UP 两位）',
    `amount` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '计入提成的金额 = 收入 − 退款（人民币，HALF_UP 两位）',
    `settled` tinyint(2) NOT NULL DEFAULT 0 COMMENT '计算时订单是否已结算（0-否、1-是）',
    `deleted_at` datetime NULL COMMENT '软删除时间，NULL表示未删除；重新计算时旧明细软删除',
    `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by` varchar(32) NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by` varchar(32) NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    KEY `idx_pay_sheet_order_tenant_id` (`tenant_id`),
    KEY `idx_pay_sheet_order_line_id` (`line_id`),
    KEY `idx_pay_sheet_order_so_id` (`so_id`),
    KEY `idx_pay_sheet_order_create_time` (`create_time`),
    KEY `idx_pay_sheet_order_deleted_at` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='计入季度提成的订单明细（计算时的快照）';
