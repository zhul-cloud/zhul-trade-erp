-- 仓库看板（openspec warehouse-workbench）：新增「仓库」工作台模板，内置的仓库、拍摄角色改用它。
-- 原来这两个内置角色用「通用」模板，通用模板的组件要销售页面权限，仓库人员打开工作台一张卡片都没有。
-- 只改模板仍为 general 的内置角色（平台改过的不动）；公司自建角色不改，管理员可在角色管理里改选。
-- 回退：UPDATE role SET workbench_template = 'general' WHERE workbench_template = 'warehouse';
--       DELETE FROM workbench_template WHERE code = 'warehouse'; UPDATE workbench_template SET sort = 7 WHERE code = 'general';
--       注意第一句会把管理员后来手动改成「仓库」的自建角色也改回通用。只回退代码不回退数据也可以：
--       旧版本不认识仓库组件，看板会退回显示通用看板的组件。

INSERT INTO `workbench_template` (`code`, `name`, `seniority`, `widgets`, `description`, `sort`) VALUES
('warehouse', '仓库', 3,
 '[{"key":"warehouse-todo","size":"full"},{"key":"warehouse-inbound","size":"half"},{"key":"warehouse-outbound","size":"half"}]',
 '仓库待办、近 30 天入库与出库', 7);

UPDATE `workbench_template` SET `sort` = 8, `update_time` = NOW() WHERE `code` = 'general';

UPDATE `role`
SET `workbench_template` = 'warehouse', `update_time` = NOW()
WHERE `code` IN ('ROLE_WH', 'ROLE_SHOOTER') AND `is_built_in` = 1 AND `workbench_template` = 'general';
