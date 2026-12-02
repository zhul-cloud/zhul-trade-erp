-- 行备注（客户可见，openspec feedback-1202-insights）：报价单行、销售订单行各加一列，随报价单 → PI → 订单 → CI 一路带下去。
-- PI 行沿用已有的 proforma_invoice_item.remark；sales_order_item.remark 仍只用于系统内的型号备注，和这里的客户备注是两项。
-- 只新增列、不改已有数据；回退：删掉这两列即可。

ALTER TABLE `quotation_item`
    ADD COLUMN `customer_note` varchar(200) NOT NULL DEFAULT '' COMMENT '行备注（客户可见，导出报价单、PI 时输出）' AFTER `warranty`;

ALTER TABLE `sales_order_item`
    ADD COLUMN `customer_note` varchar(300) NOT NULL DEFAULT '' COMMENT '行备注（客户可见，来自 PI 行备注，上限与 PI 行备注同为 300，导出 CI 时输出）' AFTER `remark`;
