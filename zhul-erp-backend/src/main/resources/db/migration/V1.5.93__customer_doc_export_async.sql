-- 客户清单改为后台生成（openspec feedback-1215「后台导出」）：导出记录加状态与失败原因。历史记录都是已完成。
-- 回退：ALTER TABLE `customer_doc_export` DROP COLUMN `error`, DROP KEY `idx_customer_doc_export_status`, DROP COLUMN `status`;
ALTER TABLE `customer_doc_export`
    ADD COLUMN `status` tinyint(2) NOT NULL DEFAULT 2 COMMENT '状态（1-生成中、2-已完成、3-失败）' AFTER `has_pdf`,
    ADD COLUMN `error` varchar(200) NOT NULL DEFAULT '' COMMENT '失败原因；已完成但没有 PDF 时为 PDF 没生成的原因' AFTER `status`,
    ADD KEY `idx_customer_doc_export_status` (`status`);
