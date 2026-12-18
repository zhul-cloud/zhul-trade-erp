-- 线索 12-18 反馈：来源渠道新增「老客户询盘」。客户直接发邮件来、对上已有客户的线索不再算独立站。
-- 字典值取本字典现有最大值 + 1（公司可能自己加过渠道），排在「老客户转介绍」前面；可重复执行。
-- 回退：把用了该值的线索、客户、商机、客户询盘改回独立站（3）后，删除 item_code = 'EXISTING_CUSTOMER' 的字典项。
UPDATE `dict_item` i
JOIN `dict_type` t ON t.id = i.dict_type_id AND t.dict_type = 'crm_source_channel' AND t.tenant_id = 0
SET i.sort_order = i.sort_order + 1, i.update_time = CURRENT_TIMESTAMP
WHERE i.tenant_id = 0
  AND i.sort_order >= (SELECT r.sort_order FROM (SELECT x.sort_order FROM `dict_item` x
                       WHERE x.dict_type = 'crm_source_channel' AND x.tenant_id = 0 AND x.item_code = 'REFERRAL') r)
  AND NOT EXISTS (SELECT 1 FROM (SELECT x.item_code FROM `dict_item` x WHERE x.item_code = 'EXISTING_CUSTOMER') e);

INSERT INTO `dict_item` (`tenant_id`, `dict_type_id`, `dict_type`, `item_code`, `item_name`, `item_value`, `sort_order`, `is_default`, `status`, `create_by`, `update_by`)
SELECT 0, t.id, t.dict_type, 'EXISTING_CUSTOMER', '老客户询盘',
       (SELECT CAST(MAX(CAST(x.item_value AS UNSIGNED)) + 1 AS CHAR) FROM `dict_item` x WHERE x.dict_type_id = t.id),
       COALESCE((SELECT x.sort_order - 1 FROM `dict_item` x WHERE x.dict_type_id = t.id AND x.item_code = 'REFERRAL'),
                (SELECT MAX(x.sort_order) + 1 FROM `dict_item` x WHERE x.dict_type_id = t.id)),
       0, 1, 'sys', 'sys'
FROM `dict_type` t
WHERE t.dict_type = 'crm_source_channel' AND t.tenant_id = 0
  AND NOT EXISTS (SELECT 1 FROM `dict_item` i WHERE i.dict_type_id = t.id AND i.item_code = 'EXISTING_CUSTOMER');
