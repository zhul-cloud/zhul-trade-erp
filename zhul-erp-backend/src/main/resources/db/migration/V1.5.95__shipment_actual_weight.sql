-- 12-17 反馈第 1 条（openspec feedback-1217「登记出运填写实际重量」）：整票实际总重，只作记录，不影响运费分摊。
-- 回退：删除本列即可。
ALTER TABLE `logistics_shipment`
    ADD COLUMN `actual_weight` decimal(10,2) NULL COMMENT '实际重量（kg，整票总重，选填，只作记录）' AFTER `freight`;
