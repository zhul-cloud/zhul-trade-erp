-- 工资管理（openspec payroll）：7 张表、菜单与按钮。不写入职级标准、提成比例、员工和工资，由公司上线后自己录入。
-- 回退：可直接回退应用版本，新表不影响旧功能；彻底删除时删 7 张 pay_ 表及 resource 100142、110274–110276 和 role_resource、tenant_package 中的引用。

CREATE TABLE IF NOT EXISTS `pay_grade` (
    `id` bigint NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id` int NOT NULL DEFAULT 0 COMMENT '租户ID',
    `code` varchar(16) NOT NULL COMMENT '职级代码（如 P1、M3，租户内唯一）',
    `name` varchar(50) NOT NULL DEFAULT '' COMMENT '职务名称',
    `track` tinyint(2) NOT NULL DEFAULT 1 COMMENT '通道（1-专业线、2-管理线、3-其他）',
    `base_wage` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '基本工资（人民币，HALF_UP 两位）',
    `manage_allowance` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '管理津贴（人民币，HALF_UP 两位）',
    `overtime_allowance` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '加班津贴（人民币，HALF_UP 两位）',
    `seniority_allowance` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '资历津贴（人民币，HALF_UP 两位）',
    `secrecy_wage` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '保密工资（人民币，HALF_UP 两位）',
    `full_attendance` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '全勤奖（人民币，HALF_UP 两位）',
    `performance_cap` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '绩效上限（人民币，HALF_UP 两位）',
    `promote_note` varchar(500) NOT NULL DEFAULT '' COMMENT '晋升条件（只作参考）',
    `demote_note` varchar(500) NOT NULL DEFAULT '' COMMENT '降级条件（只作参考）',
    `sort` int NOT NULL DEFAULT 0 COMMENT '排序',
    `status` tinyint(2) NOT NULL DEFAULT 1 COMMENT '状态（0-停用、1-启用）',
    `deleted_at` datetime NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by` varchar(32) NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by` varchar(32) NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    KEY `idx_pay_grade_tenant_id` (`tenant_id`),
    KEY `idx_pay_grade_status` (`status`),
    KEY `idx_pay_grade_create_time` (`create_time`),
    KEY `idx_pay_grade_deleted_at` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='职级标准';

CREATE TABLE IF NOT EXISTS `pay_commission_rule` (
    `id` bigint NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id` int NOT NULL DEFAULT 0 COMMENT '租户ID',
    `start_quarter` char(6) NOT NULL COMMENT '生效季度（如 2026Q4）',
    `margin_threshold` decimal(9,6) NOT NULL COMMENT '利润点门槛（小数，0.2 = 20%）',
    `full_cut` decimal(9,6) NOT NULL DEFAULT 0 COMMENT '低于门槛时全职下调（小数）',
    `part_cut` decimal(9,6) NOT NULL DEFAULT 0 COMMENT '低于门槛时兼职下调（小数）',
    `deleted_at` datetime NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by` varchar(32) NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by` varchar(32) NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    KEY `idx_pay_commission_rule_tenant_id` (`tenant_id`),
    KEY `idx_pay_commission_rule_start_quarter` (`start_quarter`),
    KEY `idx_pay_commission_rule_create_time` (`create_time`),
    KEY `idx_pay_commission_rule_deleted_at` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='季度提成规则（按生效季度分版本）';

CREATE TABLE IF NOT EXISTS `pay_commission_tier` (
    `id` bigint NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id` int NOT NULL DEFAULT 0 COMMENT '租户ID',
    `rule_id` bigint NOT NULL COMMENT '提成规则（pay_commission_rule.id）',
    `sales_from` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '季度销售额下限（人民币，含）',
    `sales_to` decimal(18,2) NULL COMMENT '季度销售额上限（人民币，不含）；NULL 表示不封顶',
    `full_rate` decimal(9,6) NOT NULL DEFAULT 0 COMMENT '全职提成比例（小数）',
    `part_rate` decimal(9,6) NOT NULL DEFAULT 0 COMMENT '兼职提成比例（小数）',
    `deleted_at` datetime NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by` varchar(32) NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by` varchar(32) NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    KEY `idx_pay_commission_tier_tenant_id` (`tenant_id`),
    KEY `idx_pay_commission_tier_rule_id` (`rule_id`),
    KEY `idx_pay_commission_tier_create_time` (`create_time`),
    KEY `idx_pay_commission_tier_deleted_at` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='季度提成档位';

CREATE TABLE IF NOT EXISTS `pay_employee` (
    `id` bigint NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id` int NOT NULL DEFAULT 0 COMMENT '租户ID',
    `name` varchar(50) NOT NULL COMMENT '姓名',
    `user_id` bigint NULL COMMENT '关联系统账号（user_basic.id）；NULL 表示不关联',
    `employment_type` tinyint(2) NOT NULL DEFAULT 1 COMMENT '用工（1-全职、2-兼职）',
    `hire_date` date NOT NULL COMMENT '入职日期',
    `leave_date` date NULL COMMENT '离职日期；NULL 表示在职',
    `payee_channel` tinyint(2) NOT NULL DEFAULT 3 COMMENT '收款方式（1-支付宝、2-微信、3-银行卡）',
    `payee_name` varchar(50) NOT NULL DEFAULT '' COMMENT '收款户名',
    `payee_account` varchar(255) NOT NULL DEFAULT '' COMMENT '收款账号（AES-256-GCM 密文）',
    `payee_account_tail` varchar(4) NOT NULL DEFAULT '' COMMENT '收款账号后四位',
    `payee_bank` varchar(100) NOT NULL DEFAULT '' COMMENT '开户行',
    `deleted_at` datetime NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by` varchar(32) NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by` varchar(32) NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    KEY `idx_pay_employee_tenant_id` (`tenant_id`),
    KEY `idx_pay_employee_user_id` (`user_id`),
    KEY `idx_pay_employee_create_time` (`create_time`),
    KEY `idx_pay_employee_deleted_at` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='薪资档案（员工）';

CREATE TABLE IF NOT EXISTS `pay_position` (
    `id` bigint NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id` int NOT NULL DEFAULT 0 COMMENT '租户ID',
    `employee_id` bigint NOT NULL COMMENT '员工（pay_employee.id）',
    `business_unit_id` int NULL COMMENT '事业部（department.id）；NULL 表示公共',
    `grade_id` bigint NOT NULL COMMENT '职级（pay_grade.id）',
    `pay_mode` tinyint(2) NOT NULL DEFAULT 1 COMMENT '计薪方式（1-按职级、2-固定总额）',
    `fixed_wage` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '固定总额（人民币）',
    `base_wage` decimal(18,2) NULL COMMENT '基本工资按人调整（人民币）；NULL 表示取职级标准',
    `manage_allowance` decimal(18,2) NULL COMMENT '管理津贴按人调整（人民币）；NULL 表示取职级标准',
    `overtime_allowance` decimal(18,2) NULL COMMENT '加班津贴按人调整（人民币）；NULL 表示取职级标准',
    `seniority_allowance` decimal(18,2) NULL COMMENT '资历津贴按人调整（人民币）；NULL 表示取职级标准',
    `secrecy_wage` decimal(18,2) NULL COMMENT '保密工资按人调整（人民币）；NULL 表示取职级标准',
    `full_attendance` decimal(18,2) NULL COMMENT '全勤奖按人调整（人民币）；NULL 表示取职级标准',
    `commission_enabled` tinyint(2) NOT NULL DEFAULT 0 COMMENT '参与提成（0-否、1-是）',
    `start_month` char(7) NOT NULL COMMENT '开始月份（如 2026-12）',
    `end_month` char(7) NULL COMMENT '结束月份；NULL 表示未结束',
    `deleted_at` datetime NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by` varchar(32) NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by` varchar(32) NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    KEY `idx_pay_position_tenant_id` (`tenant_id`),
    KEY `idx_pay_position_employee_id` (`employee_id`),
    KEY `idx_pay_position_business_unit_id` (`business_unit_id`),
    KEY `idx_pay_position_grade_id` (`grade_id`),
    KEY `idx_pay_position_create_time` (`create_time`),
    KEY `idx_pay_position_deleted_at` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='岗位（一人可在多个事业部各有一个）';

CREATE TABLE IF NOT EXISTS `pay_sheet` (
    `id` bigint NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id` int NOT NULL DEFAULT 0 COMMENT '租户ID',
    `sheet_no` varchar(24) NOT NULL DEFAULT '' COMMENT '工资表编号（GZ + 年月日 + 3 位流水）',
    `business_unit_id` int NULL COMMENT '事业部（department.id）；NULL 表示公共',
    `pay_month` char(7) NOT NULL COMMENT '工资所属月份（如 2026-12）',
    `due_days` decimal(5,1) NOT NULL COMMENT '应到天数',
    `headcount` int NOT NULL DEFAULT 0 COMMENT '人数',
    `currency_code` char(3) NOT NULL DEFAULT 'CNY' COMMENT '币种（固定人民币）',
    `wage_total` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '工资合计（人民币，HALF_UP 两位）',
    `commission_total` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '提成合计（人民币，HALF_UP 两位）',
    `gross_total` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '应发合计（人民币，HALF_UP 两位）',
    `deduct_total` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '应扣合计（人民币，HALF_UP 两位）',
    `withheld_total` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '代扣合计（人民币，HALF_UP 两位）',
    `net_total` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '实发合计（人民币，HALF_UP 两位）',
    `paid_total` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '已发放（人民币，HALF_UP 两位）',
    `company_margin` decimal(20,10) NULL COMMENT '系统算出的公司利润点（小数）；NULL 表示不是季度末月',
    `status` tinyint(2) NOT NULL DEFAULT 1 COMMENT '状态（1-草稿、2-已结薪、3-部分发放、4-已发放、9-已作废）',
    `expense_id` bigint NULL COMMENT '结薪生成的费用单（fin_expense.id）',
    `settled_by` bigint NULL COMMENT '结薪人',
    `settled_at` datetime NULL COMMENT '结薪时间',
    `withheld_payment_id` bigint NULL COMMENT '代扣款付款单（fin_payment.id）',
    `void_reason` varchar(200) NOT NULL DEFAULT '' COMMENT '作废原因',
    `remark` varchar(500) NOT NULL DEFAULT '' COMMENT '备注',
    `deleted_at` datetime NULL COMMENT '软删除时间，NULL表示未删除',
    `active_key` varchar(40) GENERATED ALWAYS AS (IF(`status` = 9 OR `deleted_at` IS NOT NULL, NULL, CONCAT(`tenant_id`, '-', IFNULL(`business_unit_id`, 0), '-', `pay_month`))) STORED COMMENT '有效工资表的唯一键：租户-事业部-月份；作废后为 NULL',
    `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by` varchar(32) NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by` varchar(32) NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_pay_sheet_active` (`active_key`),
    KEY `idx_pay_sheet_tenant_id` (`tenant_id`),
    KEY `idx_pay_sheet_business_unit_id` (`business_unit_id`),
    KEY `idx_pay_sheet_pay_month` (`pay_month`),
    KEY `idx_pay_sheet_status` (`status`),
    KEY `idx_pay_sheet_expense_id` (`expense_id`),
    KEY `idx_pay_sheet_create_time` (`create_time`),
    KEY `idx_pay_sheet_deleted_at` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='工资表（GZ）：一个事业部一个月一张';

CREATE TABLE IF NOT EXISTS `pay_sheet_line` (
    `id` bigint NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id` int NOT NULL DEFAULT 0 COMMENT '租户ID',
    `sheet_id` bigint NOT NULL COMMENT '工资表（pay_sheet.id）',
    `employee_id` bigint NOT NULL COMMENT '员工（pay_employee.id）',
    `position_id` bigint NOT NULL COMMENT '岗位（pay_position.id）',
    `employee_name` varchar(50) NOT NULL COMMENT '姓名（快照）',
    `employment_type` tinyint(2) NOT NULL COMMENT '用工（1-全职、2-兼职，快照）',
    `grade_code` varchar(16) NOT NULL DEFAULT '' COMMENT '职级代码（快照）',
    `grade_name` varchar(50) NOT NULL DEFAULT '' COMMENT '职务名称（快照）',
    `pay_mode` tinyint(2) NOT NULL COMMENT '计薪方式（1-按职级、2-固定总额，快照）',
    `fixed_wage` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '固定总额（人民币，HALF_UP 两位）',
    `base_wage` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '基本工资（人民币，HALF_UP 两位）',
    `manage_allowance` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '管理津贴（人民币，HALF_UP 两位）',
    `overtime_allowance` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '加班津贴（人民币，HALF_UP 两位）',
    `seniority_allowance` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '资历津贴（人民币，HALF_UP 两位）',
    `secrecy_wage` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '保密工资（人民币，HALF_UP 两位）',
    `full_attendance` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '全勤奖（人民币，HALF_UP 两位）',
    `performance` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '绩效奖金（人民币，HALF_UP 两位）',
    `performance_cap` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '绩效上限（快照，只用于提示）（人民币，HALF_UP 两位）',
    `wage` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '工资合计（人民币，HALF_UP 两位）',
    `commission_enabled` tinyint(2) NOT NULL DEFAULT 0 COMMENT '参与提成（0-否、1-是，快照）',
    `commission_rule_id` bigint NULL COMMENT '采用的提成规则（pay_commission_rule.id）',
    `sys_sales` decimal(18,2) NULL COMMENT '系统算出的季度销售额（人民币）',
    `sys_rate` decimal(9,6) NULL COMMENT '系统算出的提成比例（小数）',
    `sales` decimal(18,2) NULL COMMENT '采用的季度销售额（人民币）',
    `margin` decimal(20,10) NULL COMMENT '采用的利润点（小数）',
    `rate` decimal(9,6) NULL COMMENT '采用的提成比例（小数）',
    `order_count` int NOT NULL DEFAULT 0 COMMENT '季度订单数',
    `unsettled_count` int NOT NULL DEFAULT 0 COMMENT '其中未结算订单数',
    `unsettled_amount` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '未结算订单收入（人民币，HALF_UP 两位）',
    `commission_note` varchar(200) NOT NULL DEFAULT '' COMMENT '改提成的原因',
    `commission` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '提成（人民币，HALF_UP 两位）',
    `other_pay` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '其他应发（人民币，HALF_UP 两位）',
    `other_pay_note` varchar(200) NOT NULL DEFAULT '' COMMENT '其他应发说明',
    `gross` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '应发合计（人民币，HALF_UP 两位）',
    `due_days` decimal(5,1) NOT NULL COMMENT '应到天数',
    `actual_days` decimal(5,1) NOT NULL COMMENT '实际出勤',
    `absence` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '缺勤扣款（人民币，HALF_UP 两位）',
    `absence_manual` tinyint(2) NOT NULL DEFAULT 0 COMMENT '缺勤扣款是否手工填（0-否、1-是）',
    `absence_note` varchar(200) NOT NULL DEFAULT '' COMMENT '改缺勤扣款的原因',
    `other_deduct` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '其他扣款（人民币，HALF_UP 两位）',
    `other_deduct_note` varchar(200) NOT NULL DEFAULT '' COMMENT '其他扣款原因',
    `social` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '代扣社保（人民币，HALF_UP 两位）',
    `housing_fund` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '代扣公积金（人民币，HALF_UP 两位）',
    `tax` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '代扣个税（人民币，HALF_UP 两位）',
    `deduct` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '应扣合计（人民币，HALF_UP 两位）',
    `net` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '实发工资（人民币，HALF_UP 两位）',
    `payment_id` bigint NULL COMMENT '发放的付款单（fin_payment.id）；NULL 表示未发放',
    `pay_date` date NULL COMMENT '发放日期',
    `deleted_at` datetime NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by` varchar(32) NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by` varchar(32) NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    KEY `idx_pay_sheet_line_tenant_id` (`tenant_id`),
    KEY `idx_pay_sheet_line_sheet_id` (`sheet_id`),
    KEY `idx_pay_sheet_line_employee_id` (`employee_id`),
    KEY `idx_pay_sheet_line_position_id` (`position_id`),
    KEY `idx_pay_sheet_line_payment_id` (`payment_id`),
    KEY `idx_pay_sheet_line_create_time` (`create_time`),
    KEY `idx_pay_sheet_line_deleted_at` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='工资表逐人明细（数值快照）';

-- ---------------------------------------------------------------- 菜单与按钮（财务管理 → 工资管理，排在费用管理之后）
SET @pay_sort = (SELECT `sort` + 1 FROM `resource` WHERE `id` = 100106);
UPDATE `resource` SET `sort` = `sort` + 1, `update_time` = NOW()
WHERE `pid` = 100083 AND `sort` >= @pay_sort AND `id` <> 100142;
INSERT INTO `resource` (`id`,`pid`,`code`,`name`,`type`,`sort`,`light_icon`,`light_selected_icon`,`dark_icon`,`dark_selected_icon`,`path`,`permission`,`status`,`micro_app`,`create_by`,`update_by`)
SELECT 100142, 100083, 'RS2100142', '工资管理', 2, @pay_sort, 'solution', '', '', '', '/finance/payroll', '', 1, '', 'sys', 'sys'
WHERE NOT EXISTS (SELECT 1 FROM `resource` WHERE `id` = 100142);
INSERT INTO `resource` (`id`,`pid`,`code`,`name`,`type`,`sort`,`light_icon`,`light_selected_icon`,`dark_icon`,`dark_selected_icon`,`path`,`permission`,`status`,`micro_app`,`create_by`,`update_by`)
SELECT 110274, 100142, 'RS3110274', '工资维护', 3, 1, '', '', '', '', '', 'finance:payroll:edit', 1, '', 'sys', 'sys'
WHERE NOT EXISTS (SELECT 1 FROM `resource` WHERE `id` = 110274);
INSERT INTO `resource` (`id`,`pid`,`code`,`name`,`type`,`sort`,`light_icon`,`light_selected_icon`,`dark_icon`,`dark_selected_icon`,`path`,`permission`,`status`,`micro_app`,`create_by`,`update_by`)
SELECT 110275, 100142, 'RS3110275', '结薪', 3, 2, '', '', '', '', '', 'finance:payroll:settle', 1, '', 'sys', 'sys'
WHERE NOT EXISTS (SELECT 1 FROM `resource` WHERE `id` = 110275);
INSERT INTO `resource` (`id`,`pid`,`code`,`name`,`type`,`sort`,`light_icon`,`light_selected_icon`,`dark_icon`,`dark_selected_icon`,`path`,`permission`,`status`,`micro_app`,`create_by`,`update_by`)
SELECT 110276, 100142, 'RS3110276', '职级与提成维护', 3, 3, '', '', '', '', '', 'finance:payroll:rule', 1, '', 'sys', 'sys'
WHERE NOT EXISTS (SELECT 1 FROM `resource` WHERE `id` = 110276);

UPDATE `tenant_package` SET `menu_ids` = JSON_ARRAY_APPEND(`menu_ids`, '$', 100142)
WHERE `menu_ids` IS NOT NULL AND JSON_VALID(`menu_ids`) AND JSON_CONTAINS(`menu_ids`, '100106') AND NOT JSON_CONTAINS(`menu_ids`, '100142');
UPDATE `tenant_package` SET `menu_ids` = JSON_ARRAY_APPEND(`menu_ids`, '$', 110274)
WHERE `menu_ids` IS NOT NULL AND JSON_VALID(`menu_ids`) AND JSON_CONTAINS(`menu_ids`, '100106') AND NOT JSON_CONTAINS(`menu_ids`, '110274');
UPDATE `tenant_package` SET `menu_ids` = JSON_ARRAY_APPEND(`menu_ids`, '$', 110275)
WHERE `menu_ids` IS NOT NULL AND JSON_VALID(`menu_ids`) AND JSON_CONTAINS(`menu_ids`, '100106') AND NOT JSON_CONTAINS(`menu_ids`, '110275');
UPDATE `tenant_package` SET `menu_ids` = JSON_ARRAY_APPEND(`menu_ids`, '$', 110276)
WHERE `menu_ids` IS NOT NULL AND JSON_VALID(`menu_ids`) AND JSON_CONTAINS(`menu_ids`, '100106') AND NOT JSON_CONTAINS(`menu_ids`, '110276');

INSERT INTO `role_resource` (`role_code`, `resource_id`, `resource_code`)
SELECT r.`code`, s.`id`, s.`code`
FROM `role` r
JOIN `resource` s ON s.`id` IN (100142, 110274, 110275, 110276)
WHERE r.`code` = 'ROLE_ADMIN' AND r.`is_built_in` = 1
  AND NOT EXISTS (SELECT 1 FROM `role_resource` y WHERE y.`role_code` = r.`code` AND y.`resource_id` = s.`id`);
