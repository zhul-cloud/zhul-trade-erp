-- 人民币收款（openspec rmb-wallet-receipt）：外币 PI / 手动订单用人民币账户（支付宝、微信、人民币银行卡）收款。
-- currency_code、amount 仍是单据币种与抵扣金额（计入已到账）；新增两列记收款账户币种与实际到的金额，
-- 人民币收款时 amount_cny = net_amount_cny = received_amount，exchange_rate = received_amount ÷ amount，rate_source = 6，结汇状态不适用。
-- 水单也用这两列存「客户实付人民币」。
-- 只新增列、旧数据取默认值（与单据同币种）；回退：先确认没有 received_currency <> '' 的记录（否则这些记录金额与人民币对不上），再删这两列。

ALTER TABLE `payment_receipt`
    ADD COLUMN `received_currency` char(3) NOT NULL DEFAULT '' COMMENT '收款账户币种：空表示与 currency_code 相同；CNY 表示人民币收款（外币单据用人民币账户收款）或水单填了客户实付人民币' AFTER `net_amount_cny`,
    ADD COLUMN `received_amount` decimal(18,2) NULL COMMENT '按收款账户币种实际到的金额（人民币收款的实收人民币、水单的客户实付人民币）；与单据同币种时为空' AFTER `received_currency`;
