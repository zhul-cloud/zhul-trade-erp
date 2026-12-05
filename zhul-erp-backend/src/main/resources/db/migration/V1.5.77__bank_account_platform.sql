-- 12-04 反馈第 11 条（BUS-115）：公司账户新增「平台」渠道，平台收款（阿里巴巴信用保障等）记到平台账户
ALTER TABLE `tenant_bank_account`
    MODIFY COLUMN `pay_channel` tinyint NOT NULL DEFAULT 1 COMMENT '付款渠道（1-银行卡、2-支付宝、3-微信、4-平台）；支付宝、微信只用于对私账户，平台只用于对公账户',
    ADD COLUMN `platform_method` varchar(32) NOT NULL DEFAULT '' COMMENT '收款平台：平台账户对应的线上付款方式（字典 payment_method 的 item_code，如 ALIBABA_TA）；其他渠道为空' AFTER `pay_channel`;

-- 回退：ALTER TABLE `tenant_bank_account` DROP COLUMN `platform_method`;（回退前先停用或删除平台账户）
