-- 品牌名称的填写说明跟着新规则改（openspec listing-sheet-feedback）：没有授权时填 Original。
-- 只改没被人工改过的说明文字，不动表结构。回退：可直接回退应用版本。

UPDATE `listing_platform_attribute`
SET `hint` = '有授权的填品牌名称，没有授权的填 Original。', `update_time` = NOW()
WHERE `source_type` = 'brand' AND `hint` = '使用确认的品牌名称，Original 不是默认品牌。';
