-- 线索自动处理（openspec lead-auto-process）：记下自动处理的类别、时间、撤销时间与没完成的原因。只加列和索引，回退时删掉即可，不影响旧数据
ALTER TABLE `sales_lead`
    ADD COLUMN `auto_class` tinyint(2) NOT NULL DEFAULT 0 COMMENT '自动处理的类别（0-不是自动处理、1-忽略广告和平台通知、2-只提醒负责人、3-已有客户建询盘、4-新客户建客户商机询盘）' AFTER `handled_at`,
    ADD COLUMN `auto_processed_at` datetime NULL COMMENT '自动处理时间，撤销后保留' AFTER `auto_class`,
    ADD COLUMN `auto_undone_at` datetime NULL COMMENT '自动处理被撤销的时间，NULL 表示没撤销' AFTER `auto_processed_at`,
    ADD COLUMN `auto_fail_reason` varchar(200) NOT NULL DEFAULT '' COMMENT '自动处理没有完成的原因，空为没有' AFTER `auto_undone_at`,
    ADD KEY `idx_auto_class` (`tenant_id`, `auto_class`, `auto_processed_at`);
