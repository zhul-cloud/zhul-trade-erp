-- 费用类型字典（openspec fee-type-dictionary，台账 BUS-114）
-- 1. 报价单、PI、销售订单、采购订单的费用行加类型编码与中文名；fee_name 不改：销售侧是对客名称，导出照旧读它
-- 2. 新增销售费用类型、采购费用类型两个平台字典（tenant_id = 0）
-- 3. 历史费用行按写法一次性归类；只更新 fee_code 为空的行，可重复执行
-- 回退：sql/build/rollback/V1.5.88__fee_type_dictionary_rollback.sql（删两列和两个字典，fee_name 从未改过）

ALTER TABLE `quotation_fee`
    ADD COLUMN `fee_code`  varchar(32) NOT NULL DEFAULT '' COMMENT '费用类型编码（字典 sales_fee_type；空为回填前）' AFTER `fee_name`,
    ADD COLUMN `fee_label` varchar(32) NOT NULL DEFAULT '' COMMENT '费用中文名快照（系统内显示；fee_name 为对客名称）' AFTER `fee_code`;

ALTER TABLE `proforma_invoice_fee`
    ADD COLUMN `fee_code`  varchar(32) NOT NULL DEFAULT '' COMMENT '费用类型编码（字典 sales_fee_type；代收款行为空）' AFTER `fee_name`,
    ADD COLUMN `fee_label` varchar(32) NOT NULL DEFAULT '' COMMENT '费用中文名快照（系统内显示；fee_name 为对客名称）' AFTER `fee_code`;

ALTER TABLE `sales_order_fee`
    ADD COLUMN `fee_code`  varchar(32) NOT NULL DEFAULT '' COMMENT '费用类型编码（字典 sales_fee_type；代收款行为空）' AFTER `fee_name`,
    ADD COLUMN `fee_label` varchar(32) NOT NULL DEFAULT '' COMMENT '费用中文名快照（系统内显示；fee_name 为对客名称）' AFTER `fee_code`;

ALTER TABLE `purchase_order_fee`
    ADD COLUMN `fee_code`  varchar(32) NOT NULL DEFAULT '' COMMENT '费用类型编码（字典 purchase_fee_type，方向决定 fee_type）' AFTER `fee_name`,
    ADD COLUMN `fee_label` varchar(32) NOT NULL DEFAULT '' COMMENT '费用中文名快照（系统内显示）' AFTER `fee_code`;

-- ---------------------------------------------------------------- 字典

INSERT INTO `dict_type` (`tenant_id`, `dict_type`, `dict_name`, `is_builtin`, `status`, `remark`, `create_by`, `update_by`)
SELECT 0, v.t, v.n, 1, 1, v.r, 'sys', 'sys'
FROM (
              SELECT 'sales_fee_type' AS t, '销售费用类型' AS n, '报价单、PI、销售订单的费用行类型；英文名称为对客名称的默认值；OTHER 选它时手填名称' AS r
    UNION ALL SELECT 'purchase_fee_type', '采购费用类型', '采购订单的费用行类型；字典值为方向（1-费用、2-优惠）；OTHER_FEE、OTHER_DISCOUNT 选它时手填名称'
) v
WHERE NOT EXISTS (SELECT 1 FROM `dict_type` d WHERE d.`dict_type` = v.t AND d.`tenant_id` = 0);

INSERT INTO `dict_item` (`tenant_id`, `dict_type_id`, `dict_type`, `item_code`, `item_name`, `item_name_en`, `item_value`, `sort_order`, `is_default`, `status`, `remark`, `create_by`, `update_by`)
SELECT 0, t.`id`, t.`dict_type`, v.code, v.name, v.en, v.val, v.s, 0, 1, '', 'sys', 'sys'
FROM `dict_type` t
JOIN (
              SELECT 'sales_fee_type' AS dt, 'SHIPPING' AS code, '运费' AS name, 'Shipping Cost' AS en, 'SHIPPING' AS val, 1 AS s
    UNION ALL SELECT 'sales_fee_type',    'BANK_CHARGE',       '银行手续费',   'Bank Charge', 'BANK_CHARGE', 2
    UNION ALL SELECT 'sales_fee_type',    'OTHER',             '其他',         '',            'OTHER',       99
    UNION ALL SELECT 'purchase_fee_type', 'SHIPPING',          '运费',         '',            '1',           1
    UNION ALL SELECT 'purchase_fee_type', 'CARD_FEE',          '信用卡手续费', '',            '1',           2
    UNION ALL SELECT 'purchase_fee_type', 'OTHER_FEE',         '其他费用',     '',            '1',           9
    UNION ALL SELECT 'purchase_fee_type', 'SUPPLIER_DISCOUNT', '供应商优惠',   '',            '2',           11
    UNION ALL SELECT 'purchase_fee_type', 'PLATFORM_DISCOUNT', '平台优惠',     '',            '2',           12
    UNION ALL SELECT 'purchase_fee_type', 'CARD_DISCOUNT',     '信用卡优惠',   '',            '2',           13
    UNION ALL SELECT 'purchase_fee_type', 'OTHER_DISCOUNT',    '其他优惠',     '',            '2',           19
) v ON v.dt = t.`dict_type`
WHERE t.`tenant_id` = 0
  AND NOT EXISTS (SELECT 1 FROM `dict_item` i WHERE i.`dict_type_id` = t.`id` AND i.`item_code` = v.code);

-- ---------------------------------------------------------------- 历史费用行归类（spec「历史费用行归类」）
-- 销售侧：不分大小写，含 shipping、freight、运费或单词 dhl、fedex、ups 的归运费（与订单成本原来识别运费的规则一致），
-- 含 bank 归银行手续费，其余归其他（中文名取原名称）；代收款行不归类

UPDATE `quotation_fee`
SET `fee_code`  = CASE WHEN LOWER(`fee_name`) REGEXP 'shipping|freight|运费|(^|[^a-z])(dhl|fedex|ups)([^a-z]|$)' THEN 'SHIPPING'
                       WHEN LOWER(`fee_name`) LIKE '%bank%' THEN 'BANK_CHARGE' ELSE 'OTHER' END,
    `fee_label` = CASE WHEN LOWER(`fee_name`) REGEXP 'shipping|freight|运费|(^|[^a-z])(dhl|fedex|ups)([^a-z]|$)' THEN '运费'
                       WHEN LOWER(`fee_name`) LIKE '%bank%' THEN '银行手续费' ELSE LEFT(TRIM(`fee_name`), 32) END
WHERE `fee_code` = '';

UPDATE `proforma_invoice_fee`
SET `fee_code`  = CASE WHEN LOWER(`fee_name`) REGEXP 'shipping|freight|运费|(^|[^a-z])(dhl|fedex|ups)([^a-z]|$)' THEN 'SHIPPING'
                       WHEN LOWER(`fee_name`) LIKE '%bank%' THEN 'BANK_CHARGE' ELSE 'OTHER' END,
    `fee_label` = CASE WHEN LOWER(`fee_name`) REGEXP 'shipping|freight|运费|(^|[^a-z])(dhl|fedex|ups)([^a-z]|$)' THEN '运费'
                       WHEN LOWER(`fee_name`) LIKE '%bank%' THEN '银行手续费' ELSE LEFT(TRIM(`fee_name`), 32) END
WHERE `fee_code` = '' AND `fee_type` = 1;

UPDATE `sales_order_fee`
SET `fee_code`  = CASE WHEN LOWER(`fee_name`) REGEXP 'shipping|freight|运费|(^|[^a-z])(dhl|fedex|ups)([^a-z]|$)' THEN 'SHIPPING'
                       WHEN LOWER(`fee_name`) LIKE '%bank%' THEN 'BANK_CHARGE' ELSE 'OTHER' END,
    `fee_label` = CASE WHEN LOWER(`fee_name`) REGEXP 'shipping|freight|运费|(^|[^a-z])(dhl|fedex|ups)([^a-z]|$)' THEN '运费'
                       WHEN LOWER(`fee_name`) LIKE '%bank%' THEN '银行手续费' ELSE LEFT(TRIM(`fee_name`), 32) END
WHERE `fee_code` = '' AND `fee_type` = 1;

-- 采购侧：按名称与原方向归类（fee_type 1-费用、2-优惠），认不出的归其他费用 / 其他优惠（中文名取原名称）
UPDATE `purchase_order_fee`
SET `fee_code` = CASE
        WHEN `fee_type` = 1 AND (TRIM(`fee_name`) IN ('运费', '邮费', '运费i', '顺丰到付') OR `fee_name` LIKE '%运费%'
                                 OR `fee_name` LIKE '%邮费%' OR `fee_name` LIKE '%快递%') THEN 'SHIPPING'
        WHEN `fee_type` = 1 AND TRIM(`fee_name`) = '信用卡' THEN 'CARD_FEE'
        WHEN `fee_type` = 1 THEN 'OTHER_FEE'
        WHEN `fee_name` LIKE '%信用卡%' THEN 'CARD_DISCOUNT'
        WHEN `fee_name` LIKE '%平台%' THEN 'PLATFORM_DISCOUNT'
        WHEN `fee_name` LIKE '%减免%' OR `fee_name` LIKE '%优惠%' OR `fee_name` LIKE '%供应商%' OR `fee_name` LIKE '%让利%' THEN 'SUPPLIER_DISCOUNT'
        ELSE 'OTHER_DISCOUNT' END,
    `fee_label` = CASE
        WHEN `fee_type` = 1 AND (TRIM(`fee_name`) IN ('运费', '邮费', '运费i', '顺丰到付') OR `fee_name` LIKE '%运费%'
                                 OR `fee_name` LIKE '%邮费%' OR `fee_name` LIKE '%快递%') THEN '运费'
        WHEN `fee_type` = 1 AND TRIM(`fee_name`) = '信用卡' THEN '信用卡手续费'
        WHEN `fee_type` = 1 THEN LEFT(TRIM(`fee_name`), 32)
        WHEN `fee_name` LIKE '%信用卡%' THEN '信用卡优惠'
        WHEN `fee_name` LIKE '%平台%' THEN '平台优惠'
        WHEN `fee_name` LIKE '%减免%' OR `fee_name` LIKE '%优惠%' OR `fee_name` LIKE '%供应商%' OR `fee_name` LIKE '%让利%' THEN '供应商优惠'
        ELSE LEFT(TRIM(`fee_name`), 32) END
WHERE `fee_code` = '';
