-- 已建档商品合并（openspec product-merge-archived）：合并记录区分合并类型，记录资料搬移明细与规格差异
-- 回退：ALTER TABLE product_merge DROP COLUMN merge_type, DROP COLUMN master_moved;（已合并的数据不还原）
ALTER TABLE `product_merge`
    ADD COLUMN `merge_type`   tinyint(2) NOT NULL DEFAULT 1 COMMENT '合并类型（1-候选并入、2-已建档合并）' AFTER `to_product_id`,
    ADD COLUMN `master_moved` json       NULL               COMMENT '资料搬移明细：{"moved":{表名:条数},"specDiffs":[{label,fromValue,toValue}]}' AFTER `affected`;
