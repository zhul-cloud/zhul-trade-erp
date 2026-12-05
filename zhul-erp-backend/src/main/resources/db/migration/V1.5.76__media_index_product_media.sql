-- BUS-116：商品档案上传的图片、视频补登记到上传公司的素材库（此后由 MediaIndexer.indexOfficial 实时登记）
-- 上传公司按上传账号（product_media.create_by = user_basic.username）所在租户；平台账号（租户 0）不登记
-- 已有索引行（含标记过、已移出的）不动：唯一键 uk_source_asset + INSERT IGNORE
INSERT IGNORE INTO `media_item` (`tenant_id`, `asset_key`, `brand`, `model`, `category`, `kind`, `source_table`, `source_id`,
                                 `can_send`, `for_listing`, `note`, `flag_by`, `create_time`, `create_by`, `update_time`, `update_by`)
SELECT u.`tenant_id`,
       LOWER(CONCAT(TRIM(COALESCE(b.`brand_name`, '')), ' ', TRIM(p.`mpn_raw`))),
       TRIM(COALESCE(b.`brand_name`, '')), TRIM(p.`mpn_raw`),
       1, pm.`media_type`, 'product_media', pm.`id`,
       1, 0, '', 0, pm.`create_time`, 'sys', NOW(), 'sys'
FROM `product_media` pm
JOIN `product` p ON p.`id` = pm.`product_id`
LEFT JOIN `product_brand` b ON b.`id` = p.`brand_id`
JOIN `user_basic` u ON u.`username` = pm.`create_by`
WHERE pm.`deleted_at` IS NULL
  AND pm.`media_type` IN (1, 2)
  AND u.`tenant_id` > 0
  AND p.`mpn_raw` <> '';

-- 回退：DELETE FROM `media_item` WHERE `source_table` = 'product_media' AND `create_by` = 'sys' AND `flag_by` = 0;
