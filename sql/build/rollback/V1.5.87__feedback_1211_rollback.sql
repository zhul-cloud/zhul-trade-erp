-- 12-11 反馈 V1.5.87 的反向 SQL（备用，只在需要回退该版本时手工执行，执行后还需从 flyway_schema_history 删除 1.5.87 的记录；后端代码需同时回退）。
-- 回退后再下一单生成的询盘仍在，只是不再显示来源单号；水单手续费不再显示，已登记到账的手续费差额（fee_diff）不受影响。
ALTER TABLE `customer_inquiry` DROP INDEX `idx_customer_inquiry_source`, DROP COLUMN `source_inquiry_id`;
ALTER TABLE `payment_receipt` DROP COLUMN `slip_fee_currency`, DROP COLUMN `slip_fee`;
