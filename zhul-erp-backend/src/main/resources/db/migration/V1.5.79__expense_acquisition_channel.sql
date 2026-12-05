-- 12-04 反馈第 7 条（openspec feedback-1204-batch3）：费用单可指定获客渠道（如中国制造网年费），
-- 按分摊月数平摊到每月，作为该渠道的获客投入，商机统计「投入产出」按渠道算投入、成交毛利与 ROI。
-- 回退：ALTER TABLE fin_expense DROP COLUMN source_channel, DROP INDEX idx_source_channel（只删新列，不影响已有费用）。

ALTER TABLE `fin_expense`
    ADD COLUMN `source_channel` int(11) NOT NULL DEFAULT 0
        COMMENT '获客渠道（字典 crm_source_channel 编码，0-不是获客投入）：指定后按分摊月数计入该渠道的获客投入' AFTER `amortize_months`,
    ADD KEY `idx_source_channel` (`tenant_id`, `source_channel`);
