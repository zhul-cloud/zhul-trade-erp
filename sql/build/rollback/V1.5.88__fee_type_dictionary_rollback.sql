-- 回退 V1.5.88__fee_type_dictionary.sql（openspec fee-type-dictionary，BUS-114）
-- 删四张费用表的 fee_code、fee_label 和两个费用类型字典；fee_name 迁移时从未改过，回退后单据显示、导出与迁移前一致。
-- 备用，只在需要回退该版本时手工执行；后端、前端代码需同时回退到 V1.5.88 之前。

ALTER TABLE `quotation_fee`        DROP COLUMN `fee_code`, DROP COLUMN `fee_label`;
ALTER TABLE `proforma_invoice_fee` DROP COLUMN `fee_code`, DROP COLUMN `fee_label`;
ALTER TABLE `sales_order_fee`      DROP COLUMN `fee_code`, DROP COLUMN `fee_label`;
ALTER TABLE `purchase_order_fee`   DROP COLUMN `fee_code`, DROP COLUMN `fee_label`;

DELETE FROM `dict_item` WHERE `dict_type` IN ('sales_fee_type', 'purchase_fee_type');
DELETE FROM `dict_type` WHERE `dict_type` IN ('sales_fee_type', 'purchase_fee_type');

DELETE FROM `flyway_schema_history` WHERE `version` = '1.5.88';
