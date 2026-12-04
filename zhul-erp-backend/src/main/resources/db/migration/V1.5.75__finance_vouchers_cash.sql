-- 业务凭证第二期（openspec finance-vouchers-cash）：收款、付款、结汇、客户退款生成凭证，分录带外币与分析维度，
-- 公司账户与客户的 T+ 对照，凭证按张记录导出，到账记账汇率，到账与退款单记作废时间。
-- 回退见文件末尾（手动执行）；回退后旧版本代码可以照常运行，新加的列不影响旧代码。

-- ---------------------------------------------------------------- 1. 分录：外币、往来单位名称快照、分析维度
ALTER TABLE `fin_voucher_entry`
    MODIFY COLUMN `partner_type` tinyint NOT NULL DEFAULT 0 COMMENT '往来单位类型（0-无、1-供应商（含货代）、2-客户、3-线上店铺、4-员工、5-公司账户）',
    MODIFY COLUMN `partner_id` bigint NULL COMMENT '往来单位ID（供应商supplier.id、客户customer.id、员工sys_user.id、公司账户tenant_bank_account.id；线上店铺为空）',
    MODIFY COLUMN `currency_code` varchar(8) NOT NULL DEFAULT 'CNY' COMMENT '原币币种（公司账户一侧为账户币种，其余为CNY）',
    MODIFY COLUMN `amount` decimal(18,2) NOT NULL DEFAULT 0 COMMENT '人民币金额（红字为负）',
    ADD COLUMN `orig_amount` decimal(18,2) NOT NULL DEFAULT 0 COMMENT '原币金额（人民币分录等于amount，红字为负）' AFTER `currency_code`,
    ADD COLUMN `exchange_rate` decimal(18,6) NOT NULL DEFAULT 1 COMMENT '汇率（1原币=人民币），6位小数' AFTER `orig_amount`,
    ADD COLUMN `partner_name` varchar(128) NOT NULL DEFAULT '' COMMENT '往来单位名称快照（线上店铺、员工按名称记）' AFTER `partner_id`,
    ADD COLUMN `business_unit_id` int NULL COMMENT '分析维度：事业部ID，取不到为空' AFTER `amount`,
    ADD COLUMN `salesperson_id` bigint NULL COMMENT '分析维度：业务员ID（sys_user.id），取不到为空' AFTER `business_unit_id`,
    ADD COLUMN `so_id` bigint NULL COMMENT '分析维度：销售订单ID，取不到为空' AFTER `salesperson_id`,
    ADD KEY `idx_business_unit_id` (`business_unit_id`),
    ADD KEY `idx_so_id` (`so_id`);

UPDATE `fin_voucher_entry` SET `orig_amount` = `amount`, `exchange_rate` = 1, `update_time` = NOW();

-- ---------------------------------------------------------------- 2. 凭证类别扩到 8 类，按张记录导出时间
ALTER TABLE `fin_voucher`
    MODIFY COLUMN `category` tinyint NOT NULL COMMENT '类别（1-采购入库、2-销售成本结转、3-其他出库、4-成本调整、5-收款、6-付款、7-结汇、8-客户退款）',
    ADD COLUMN `exported_at` datetime NULL COMMENT '最近导出时间，NULL表示没导出过' AFTER `status`;

UPDATE `fin_voucher` v
    JOIN `fin_voucher_month` m ON m.`tenant_id` = v.`tenant_id` AND m.`period_month` = v.`period_month` AND m.`deleted_at` IS NULL
SET v.`exported_at` = m.`exported_at`, v.`update_time` = NOW()
WHERE m.`export_count` > 0 AND v.`deleted_at` IS NULL;

ALTER TABLE `fin_voucher_month`
    ADD COLUMN `cash_generated_at` datetime NULL COMMENT '收付款类凭证生成时间，NULL表示还没生成（上线前结账的月份）' AFTER `generated_at`;

-- ---------------------------------------------------------------- 3. T+ 对照：公司账户科目、客户往来单位编码
ALTER TABLE `tenant_bank_account`
    ADD COLUMN `tplus_code` varchar(32) NOT NULL DEFAULT '' COMMENT 'T+ 科目编码（业务凭证导出用），空表示未设置' AFTER `remark`,
    ADD COLUMN `tplus_name` varchar(64) NOT NULL DEFAULT '' COMMENT 'T+ 科目名称' AFTER `tplus_code`;

ALTER TABLE `customer`
    ADD COLUMN `tplus_partner_code` varchar(32) NOT NULL DEFAULT '' COMMENT 'T+ 往来单位编码（业务凭证导出用），空表示用客户编码';

-- ---------------------------------------------------------------- 4. 退款单：退款账户、作废时间
ALTER TABLE `fin_customer_refund`
    ADD COLUMN `bank_account_id` int NULL COMMENT '退款账户ID（钱从哪个公司账户退出），关联tenant_bank_account.id；转客户余额为空' AFTER `method_name`,
    ADD COLUMN `voided_at` datetime NULL COMMENT '作废时间，NULL表示未作废' AFTER `void_reason`,
    ADD KEY `idx_refund_bank_account` (`bank_account_id`);

UPDATE `fin_customer_refund` SET `voided_at` = `update_time` WHERE `status` = 2 AND `voided_at` IS NULL;

-- ---------------------------------------------------------------- 5. 到账：记账汇率、作废时间
-- 到账汇率在结汇后会按实际结汇重算，凭证不能用；记账汇率在登记时定下（与登记时的估算汇率相同），之后不变，
-- 收款凭证的人民币与结汇的账面价值都按它算。
ALTER TABLE `payment_receipt`
    ADD COLUMN `book_rate` decimal(18,6) NULL COMMENT '记账汇率（登记时的汇率，结汇后不变；业务凭证用），仅到账' AFTER `exchange_rate`,
    ADD COLUMN `voided_at` datetime NULL COMMENT '作废时间，NULL表示未作废' AFTER `void_reason`;

-- 还没结汇的、人民币单据、人民币收款：汇率就是登记时的汇率
UPDATE `payment_receipt` SET `book_rate` = `exchange_rate`
WHERE `kind` = 2 AND `book_rate` IS NULL
  AND (`settled_amount` = 0 OR `currency_code` = 'CNY' OR `received_currency` = 'CNY');
-- 已结汇的：登记时的汇率已被结汇重算覆盖，取登记当时的系统汇率；查不到时用现在的到账汇率
UPDATE `payment_receipt` r SET r.`book_rate` = COALESCE(
    (SELECT l.`new_rate` FROM `exchange_rate_log` l
     WHERE l.`tenant_id` = r.`tenant_id` AND l.`currency_code` = r.`currency_code` AND l.`operated_at` <= r.`create_time`
     ORDER BY l.`operated_at` DESC, l.`id` DESC LIMIT 1),
    r.`exchange_rate`)
WHERE r.`kind` = 2 AND r.`book_rate` IS NULL;

UPDATE `payment_receipt` SET `voided_at` = `update_time` WHERE `kind` = 2 AND `status` = 2 AND `voided_at` IS NULL;

-- ---------------------------------------------------------------- 回退（手动执行）
-- ALTER TABLE `payment_receipt` DROP COLUMN `book_rate`, DROP COLUMN `voided_at`;
-- ALTER TABLE `fin_customer_refund` DROP INDEX `idx_refund_bank_account`, DROP COLUMN `bank_account_id`, DROP COLUMN `voided_at`;
-- ALTER TABLE `customer` DROP COLUMN `tplus_partner_code`;
-- ALTER TABLE `tenant_bank_account` DROP COLUMN `tplus_code`, DROP COLUMN `tplus_name`;
-- ALTER TABLE `fin_voucher_month` DROP COLUMN `cash_generated_at`;
-- UPDATE `fin_voucher` SET `status` = 2, `deleted_at` = NOW() WHERE `category` >= 5 AND `deleted_at` IS NULL;
-- ALTER TABLE `fin_voucher` DROP COLUMN `exported_at`;
-- ALTER TABLE `fin_voucher_entry` DROP INDEX `idx_business_unit_id`, DROP INDEX `idx_so_id`, DROP COLUMN `orig_amount`,
--     DROP COLUMN `exchange_rate`, DROP COLUMN `partner_name`, DROP COLUMN `business_unit_id`, DROP COLUMN `salesperson_id`, DROP COLUMN `so_id`;
