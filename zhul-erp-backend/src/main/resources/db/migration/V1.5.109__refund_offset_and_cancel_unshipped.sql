-- 缺货退款抵扣部分取消、采购订单取消未发货的型号（openspec feedback-1229）
-- 1. fin_customer_refund        这张退款里用来抵部分取消的金额
-- 2. proforma_invoice、sales_order  有效退款的已抵金额合计（净到账 = 已到账 − 已抵退款）
-- 3. sales_order_partial_cancel 来源退款申请、这次取消抵扣的退款金额
-- 4. purchase_order_item        已取消数量
-- 只加列，都可空或默认 0，不回填；旧版本代码不受影响，可以回退

ALTER TABLE `fin_customer_refund`
    ADD COLUMN `cancel_offset_amount` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '用来抵部分取消的金额（原币，不超过退款金额）；这部分不再作为退款冲减收入' AFTER `amount_cny`;

ALTER TABLE `proforma_invoice`
    ADD COLUMN `refund_offset_amount` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '已抵退款：转成的订单上有效售后退款的已抵金额合计（原币），随收款状态重算' AFTER `fee_diff_amount`;

ALTER TABLE `sales_order`
    ADD COLUMN `refund_offset_amount` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '已抵退款：手动订单有效售后退款的已抵金额合计（原币），随收款状态重算；PI 转成的订单记在 PI 上' AFTER `fee_diff_amount`;

ALTER TABLE `sales_order_partial_cancel`
    ADD COLUMN `refund_request_id` bigint(20) NULL COMMENT '来源退款申请：财务执行退款申请时取消的型号' AFTER `result`,
    ADD COLUMN `refund_offset_amount` decimal(18,2) NOT NULL DEFAULT 0.00 COMMENT '这次取消抵扣的退款金额合计（原币），同一次取消的各行相同' AFTER `refund_request_id`,
    ADD INDEX `idx_partial_cancel_request` (`refund_request_id`);

ALTER TABLE `purchase_order_item`
    ADD COLUMN `cancelled_quantity` int(11) NOT NULL DEFAULT 0 COMMENT '下单后取消的数量（没发货的）；quantity 为剩余数量，取消完的行 quantity 为 0' AFTER `so_reduced_quantity`;
