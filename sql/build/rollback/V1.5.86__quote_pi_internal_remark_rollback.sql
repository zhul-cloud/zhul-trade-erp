-- 报价单、PI 内部备注 V1.5.86 的反向 SQL（备用，只在需要回退该版本时手工执行，执行后还需从 flyway_schema_history 删除 1.5.86 的记录；后端代码需同时回退）。
-- 已上传的 QUOTATION、PI、CUSTOMER_INQUIRY 附件留在 biz_attachment，回退后不显示，也不影响其他功能。
ALTER TABLE `quotation` DROP COLUMN `internal_remark`;
ALTER TABLE `proforma_invoice` DROP COLUMN `internal_remark`;
