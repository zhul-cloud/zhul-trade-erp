-- 12-11 反馈（openspec feedback-1211）：询盘「再下一单」记来源询盘；水单记客户付款时被扣的手续费。
-- 只加列，旧数据为空，不需要回填。可回退（删列即可，回退脚本见 sql/build/rollback）。
ALTER TABLE `customer_inquiry`
    ADD COLUMN `source_inquiry_id` bigint(20) NULL COMMENT '来源询盘ID（再下一单生成的询盘），其他询盘为空' AFTER `opportunity_id`,
    ADD INDEX `idx_customer_inquiry_source` (`source_inquiry_id`);

ALTER TABLE `payment_receipt`
    ADD COLUMN `slip_fee` decimal(18,2) NULL COMMENT '水单手续费（仅水单）：客户付款时被银行、支付宝等扣掉、我们少收到的钱；没填为空' AFTER `received_amount`,
    ADD COLUMN `slip_fee_currency` varchar(3) NOT NULL DEFAULT '' COMMENT '水单手续费币种（单据币种或 CNY），没有手续费时为空' AFTER `slip_fee`;
