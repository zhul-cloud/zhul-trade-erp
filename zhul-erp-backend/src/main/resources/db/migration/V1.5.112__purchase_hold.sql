-- 暂不采购（openspec purchase-hold-and-batch）
-- 1. sales_order 加「暂不采购」标记：默认 0，存量订单不变
-- 2. 权限「结薪」改名「确认工资」：只改显示名称，编码与授权不变
-- 回退应用版本前要先把暂不采购的订单全部通知采购，否则旧版本会把它们当作系统外采购。

ALTER TABLE `sales_order`
    ADD COLUMN `purchase_hold` tinyint(2) NOT NULL DEFAULT 0 COMMENT '暂不采购（0-否、1-是）：客户没付款，先不生成采购需求；收款或通知采购后改为 0' AFTER `pay_later_at`,
    ADD INDEX `idx_sales_order_purchase_hold` (`purchase_hold`);

UPDATE `resource` SET `name` = '确认工资', `update_time` = NOW() WHERE `permission` = 'finance:payroll:settle';
