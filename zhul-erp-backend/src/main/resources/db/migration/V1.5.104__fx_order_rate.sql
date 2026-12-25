-- 订单收入用下单汇率、业务凭证用结汇汇率（openspec fx-order-rate）
-- 只加列并回填，不改任何收款金额；旧版本可以照常运行，回退应用时保留新列。

ALTER TABLE `payment_receipt`
    MODIFY COLUMN `book_rate` decimal(18,6) NULL COMMENT '记账汇率 = 下单汇率（所属PI或手动订单的汇率快照），未认领时为登记时的系统汇率；结汇不改变它',
    ADD COLUMN `voucher_rate` decimal(18,6) NULL COMMENT '收款凭证里未结汇部分用的汇率，结账生成凭证时写入、反结账清空；NULL表示还没有凭证' AFTER `book_rate`;

ALTER TABLE `fin_voucher_month`
    ADD COLUMN `fx_rule` tinyint(2) NOT NULL DEFAULT 2 COMMENT '收付款凭证的外币口径（1-按记账汇率，v1.102.0及以前生成、2-到账月末前已结汇的按结汇汇率，其余按下单汇率）' AFTER `cash_generated_at`;
UPDATE `fin_voucher_month` SET `fx_rule` = 1 WHERE `cash_generated_at` IS NOT NULL;

-- 已有收付款凭证的月份：凭证按当时的记账汇率生成，记下来供以后月份结汇时转出
UPDATE `payment_receipt` r
    JOIN `fin_voucher_month` m ON m.`tenant_id` = r.`tenant_id` AND m.`period_month` = DATE_FORMAT(r.`receipt_date`, '%Y-%m')
        AND m.`deleted_at` IS NULL AND m.`cash_generated_at` IS NOT NULL
SET r.`voucher_rate` = COALESCE(r.`book_rate`, r.`exchange_rate`)
WHERE r.`kind` = 2 AND r.`currency_code` <> 'CNY' AND r.`deleted_at` IS NULL;

ALTER TABLE `fin_fx_cutover_item`
    MODIFY COLUMN `kind` tinyint(2) NOT NULL COMMENT '类型（1-改了汇率的收款单、2-标为旧口径的收款单、3-补生成的汇兑差异单、4-重算的汇兑差异单）',
    ADD COLUMN `batch` tinyint(2) NOT NULL DEFAULT 2 COMMENT '批次（1-记账汇率启用切换，已不能恢复、2-改用下单汇率）' AFTER `tenant_id`,
    ADD COLUMN `old_book_rate` decimal(18,6) NULL COMMENT '切换前的记账汇率' AFTER `old_exchange_rate`;
UPDATE `fin_fx_cutover_item` SET `batch` = 1;
