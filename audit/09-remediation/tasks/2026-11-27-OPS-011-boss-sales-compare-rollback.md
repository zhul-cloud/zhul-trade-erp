# OPS-011 老板工作台 V1.5.61.8 回退脚本只删 key、留下孤立组件

## 结论 / 下一步

已修复（分支 `fix/ops011-rollback`）：回退脚本改为删除整个组件 `$[n]`，本机库验证通过。只影响回退 V1.5.61.8 时手工执行的备用脚本，不影响正常运行和上线。下一步：PR 合并到 develop 后关闭。

## 范围与负责人

| 字段 | 内容 |
| --- | --- |
| 负责人 / 协作者 | Ezio · Claude Code |
| 关联 ID / 原专题 | OPS-011；UI 改造同步 v1.50.0 时的复审发现（`openspec/changes/archive/2026-12-30-ui-redesign/review-log.md`） |
| 目标与影响范围 | `sql/build/rollback/V1.5.61.8__boss_sales_compare_rollback.sql`（提交 `86b2784b`）。`JSON_SEARCH(widgets, 'one', 'sales-compare', NULL, '$[*].key')` 返回 `$[n].key`，`JSON_REMOVE` 按这个路径只删掉 `key` 字段，老板模板里留下没有 key 的 `{"size":"full"}`。期望：删掉整个组件 `$[n]`。不涉及迁移文件本身。 |
| 起点 commit / 工作分支 | develop `c41a5ac8`；`fix/ops011-rollback` |
| OpenSpec | 不适用：运维备用脚本缺陷 |
| PR / 目标分支 | 未创建 |
| 合并证据 | 未合并 |
| 目标版本 / 环境 | 只在需要回退 V1.5.61.8 时使用；不随版本自动执行 |

## 实施与验证结果

改法：路径去掉末尾 `.key`，例如 `JSON_REMOVE(widgets, SUBSTRING_INDEX(JSON_UNQUOTE(JSON_SEARCH(...)), '.', 1))`，WHERE 条件不变。

| 命令 / 操作与证据 | 环境、commit / 版本 | 预期 | 实际 | 结论 |
| --- | --- | --- | --- | --- |
| 复审者在本机测试库只读执行同一 `JSON_REMOVE(JSON_SEARCH(...))` 表达式 | 本机 `zhul_erp_test`，2026-11-27 | 整个组件被删 | 结果为 `[{"key":"a",...}, {"size":"full"}]` | 复现（对方报告） |
| 修复后验证（只读）：同一条 `workbench_template` boss 行，分别算旧、新表达式的结果 | 本机 `zhul_erp`，2026-12-04 | 新写法删掉整个组件 | 原 8 个组件；旧写法仍 8 个，并留下孤立的 `{"size":"full"}`（复现）；新写法 7 个，`sales-compare` 已找不到 | 通过 |
| 在事务里执行修正后的整条 UPDATE，再 ROLLBACK | 本机 `zhul_erp`，2026-12-04 | 更新 1 行、删掉整个组件；回滚后数据不变 | 更新 1 行，剩 7 个组件、`sales-compare` 已不存在；回滚后恢复为 8 个 | 通过 |

## 合并、部署与逐 ID 验收

| ID | 修复 / 验收范围 | 部署与目标环境验收证据 | 验收人 / 日期 | 结论与剩余项 |
| --- | --- | --- | --- | --- |
| OPS-011 | 回退脚本删除整个 sales-compare 组件 | N/A：备用脚本不随部署执行，用本机库验证代替（见上表） | Claude Code / 2026-12-04 | 已修复，待合并 |

## 阻塞与下一步

无阻塞。另开分支修改并在测试库验证；与 UI 改造的 V1.5.63 回退脚本配合时，顺序是先回退 V1.5.63，再回退 V1.5.61.8。

## 事件记录

| 日期 / 作者 | 事件与证据 | 下一步 / 交接 |
| --- | --- | --- |
| 2026-11-27 / Claude Code | UI 改造同步复审第 2 轮发现，登记 | 另开 fix 分支处理 |
| 2026-12-04 / Claude Code | `fix/ops011-rollback` 修正回退脚本（`SUBSTRING_INDEX(..., '.', 1)` 取 `$[n]`），本机库只读对比与事务内试跑都通过 | 提 PR，合并后关闭 |
