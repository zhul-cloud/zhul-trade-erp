-- 询盘到时自动确认与询价实物图（openspec feedback-1223-flow）
-- 1. customer_inquiry  自动确认时间、是否由系统确认
-- 2. sys_config        自动确认小时数，默认 0（关闭）
-- 3. resource          按钮权限「设置自动确认」
-- 4. media_item        类别注释补上 12–14
-- 只加列、配置和权限，旧版本代码不受影响，可以回退

ALTER TABLE `customer_inquiry`
    ADD COLUMN `auto_confirm_at` datetime NULL COMMENT '自动确认时间：待确认时为计划时间，已自动确认的为实际时间，NULL 表示不自动确认' AFTER `ai_task_id`,
    ADD COLUMN `auto_confirmed` tinyint(2) NOT NULL DEFAULT 0 COMMENT '是否由系统到时自动确认（0-否、1-是）' AFTER `auto_confirm_at`,
    ADD KEY `idx_auto_confirm_at` (`auto_confirm_at`);

INSERT INTO `sys_config` (`tenant_id`, `config_key`, `config_name`, `config_value`, `config_type`, `is_builtin`, `config_group`, `remark`, `create_by`, `update_by`)
SELECT 0, 'inquiry.confirm.auto-hours', '询盘自动确认时长（小时）', '0', 'INTEGER', 1, 'inquiry',
       'AI 解析完成后多久还没确认就自动确认，0–72 的整数，0 为关闭；有待核实型号或没解析出的内容时只提醒负责人', 'sys', 'sys'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `sys_config` WHERE `tenant_id` = 0 AND `config_key` = 'inquiry.confirm.auto-hours');

INSERT INTO `resource` (`id`,`pid`,`code`,`name`,`type`,`sort`,`light_icon`,`light_selected_icon`,`dark_icon`,`dark_selected_icon`,`path`,`permission`,`status`,`micro_app`,`create_by`,`update_by`)
SELECT 110269, 100051, 'RS3110269', '设置自动确认', 3, 2, '', '', '', '', '', 'inquiry:customer:auto-confirm', 1, '', 'sys', 'sys'
WHERE NOT EXISTS (SELECT 1 FROM `resource` WHERE `id` = 110269);

UPDATE `tenant_package` SET `menu_ids` = JSON_ARRAY_APPEND(`menu_ids`, '$', 110269)
WHERE `menu_ids` IS NOT NULL AND JSON_VALID(`menu_ids`) AND JSON_CONTAINS(`menu_ids`, '100051') AND NOT JSON_CONTAINS(`menu_ids`, '110269');

-- 角色：内置管理员，以及有客户询盘菜单又能改系统参数的角色
INSERT INTO `role_resource` (`role_code`, `resource_id`, `resource_code`)
SELECT r.`code`, s.`id`, s.`code`
FROM `role` r
JOIN `resource` s ON s.`id` = 110269
WHERE r.`code` = 'ROLE_ADMIN' AND r.`is_built_in` = 1
  AND NOT EXISTS (SELECT 1 FROM `role_resource` y WHERE y.`role_code` = r.`code` AND y.`resource_id` = s.`id`);
INSERT INTO `role_resource` (`role_code`, `resource_id`, `resource_code`)
SELECT DISTINCT rr.`role_code`, s.`id`, s.`code`
FROM `role_resource` rr
JOIN `resource` p ON p.`id` = rr.`resource_id` AND p.`permission` = 'system:config:edit'
JOIN `resource` s ON s.`id` = 110269
WHERE EXISTS (SELECT 1 FROM `role_resource` m WHERE m.`role_code` = rr.`role_code` AND m.`resource_id` = 100051)
  AND NOT EXISTS (SELECT 1 FROM `role_resource` y WHERE y.`role_code` = rr.`role_code` AND y.`resource_id` = s.`id`);

ALTER TABLE `media_item`
    MODIFY COLUMN `category` tinyint(2) NOT NULL DEFAULT 0 COMMENT '类别（1-官方图片、2-产品文档、3-客户来图、4-供方实拍、5-网络图片、6-供方发货、7-验货记录、8-到货异常、9-营销实拍、10-打包发货、11-客户反馈、12-图片素材、13-视频素材、14-询价实物图）';
