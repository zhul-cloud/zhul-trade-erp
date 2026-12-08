-- 库存退回后重新采购（openspec stock-return-repurchase）：退回数量从原采购订单行扣回、回到采购需求
-- 回退：ALTER TABLE `purchase_return` DROP COLUMN `reorder`;（已重新采购的单据按普通库存退回显示，原采购订单数量不还原）
ALTER TABLE `purchase_return`
    ADD COLUMN `reorder` tinyint(1) NOT NULL DEFAULT 0 COMMENT '是否重新采购（0-否、1-是）：库存退回时勾选，退回数量回到采购需求' AFTER `source_type`;
