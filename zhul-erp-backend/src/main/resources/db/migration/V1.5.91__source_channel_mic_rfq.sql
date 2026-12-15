-- 12-15 反馈第 5 条（openspec feedback-1215）：来源渠道新增「中国制造网 RFQ」，与「中国制造网」分开统计，
-- 中国制造网的获客投入只摊给真正的询盘。字典值取本字典现有最大值 + 1（公司可能自己加过渠道），排在「中国制造网」后面。
-- 回退：把用了该值的客户、商机、客户询盘改回中国制造网（2）后，删除 item_code = 'MADE_IN_CHINA_RFQ' 的字典项。
UPDATE `dict_item` i
JOIN `dict_type` t ON t.id = i.dict_type_id AND t.dict_type = 'crm_source_channel' AND t.tenant_id = 0
SET i.sort_order = i.sort_order + 1, i.update_time = CURRENT_TIMESTAMP
WHERE i.tenant_id = 0 AND i.sort_order >= 3
  AND NOT EXISTS (SELECT 1 FROM (SELECT x.item_code FROM `dict_item` x WHERE x.item_code = 'MADE_IN_CHINA_RFQ') e);

INSERT INTO `dict_item` (`tenant_id`, `dict_type_id`, `dict_type`, `item_code`, `item_name`, `item_value`, `sort_order`, `is_default`, `status`, `create_by`, `update_by`)
SELECT 0, t.id, t.dict_type, 'MADE_IN_CHINA_RFQ', '中国制造网 RFQ',
       (SELECT CAST(MAX(CAST(x.item_value AS UNSIGNED)) + 1 AS CHAR) FROM `dict_item` x WHERE x.dict_type_id = t.id),
       3, 0, 1, 'sys', 'sys'
FROM `dict_type` t
WHERE t.dict_type = 'crm_source_channel' AND t.tenant_id = 0
  AND NOT EXISTS (SELECT 1 FROM `dict_item` i WHERE i.dict_type_id = t.id AND i.item_code = 'MADE_IN_CHINA_RFQ');
