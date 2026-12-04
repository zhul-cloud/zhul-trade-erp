-- 老板工作台业务员对比 V1.5.61.8 的反向 SQL（备用，只在需要回退该版本时手工执行，执行后还需从 flyway_schema_history 删除 1.5.61.8 的记录）。
UPDATE `workbench_template`
-- JSON_SEARCH 返回 `$[n].key`，直接拿去 JSON_REMOVE 只会删掉 key 字段、留下孤立组件；取第一个点之前的 `$[n]` 删整个组件（OPS-011）
SET `widgets` = JSON_REMOVE(`widgets`, SUBSTRING_INDEX(JSON_UNQUOTE(JSON_SEARCH(`widgets`, 'one', 'sales-compare', NULL, '$[*].key')), '.', 1)),
    `update_time` = NOW()
WHERE `code` = 'boss'
  AND JSON_SEARCH(`widgets`, 'one', 'sales-compare', NULL, '$[*].key') IS NOT NULL;
