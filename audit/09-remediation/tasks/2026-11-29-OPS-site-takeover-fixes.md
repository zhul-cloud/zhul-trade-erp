# OPS-013 / UI-125 / BUS-102 生产接管 fouwell.com 时发现的三个问题

## 结论 / 下一步

三个问题都已修复（PR #521、#523），随 v1.54.0 上线，并在生产验收、关闭。部署目录已改回 `~/` 写法，检测通过；重新导入（任务 #2）结果页正常，已匹配从 67 个增至 91 个。无待办。

## 范围与负责人

| 字段 | 内容 |
| --- | --- |
| 负责人 / 协作者 | Claude Code（本会话） |
| 关联 ID / 原专题 | OPS-013、UI-125、BUS-102；原变更 `openspec/changes/website-publish`（任务 9.2） |
| 目标与影响范围 | 发布服务 `scripts/site-publisher`（检测、发布同步、导入）；前端站点任务页 `websites/job.tsx`；后端导入匹配 `SiteImportService.match`。不涉及业务数据 |
| 起点 commit / 工作分支 | develop `4361b5c9`；`fix/site-publisher-takeover` |
| OpenSpec | 属于 `website-publish` 的实现缺陷，不另开提案 |
| PR / 目标分支 | 见事件记录 |
| 合并证据 | #521、#523 合入 develop；release/1.54.0（PR #522）合入 main |
| 目标版本 / 环境 | 下一个发布版本，生产 |

## 实施与验证结果

- **OPS-013**：新建站点表单的「目标目录」提示写的是 `~/www/example.com/public_html`，但发布服务把目录放在单引号里执行 `test -d '~/…'`，shell 不会展开 `~`，结果报「目标目录不存在或没有写权限」。rsync 的目标路径也有同样问题。修复：`site.js` 新增 `remotePath`，把开头的 `~/` 去掉，改为相对登录用户主目录解析；检测和发布同步都改用它。
- **UI-125**：站点的 `erp/export-existing.js` 输出的读取提示是对象，比如 `{type:'orphan', field:'photos', key}` 和 `{type:'no_image', model}`。发布服务原样回传，前端按文字渲染对象，React 报错，整页显示「页面出现错误」。修复：发布服务的 `warningText` 把提示转成中文文字；前端对已有任务里的对象提示也按文字显示，不再整页报错。
- **BUS-102**：导入时只按品牌名称匹配商品档案。站点上常写简称，比如 Mitsubishi、Schneider、Weinview，商品档案里的品牌是 Mitsubishi Electric、Schneider Electric、Weintek，这些简称已经登记成品牌别名，但匹配时没有用到。生产导入 #1 共 150 个站点商品，只匹配上 67 个；未匹配的 83 个中，查到 21 个型号在商品档案里存在，品牌写法不同，其余约 62 个商品档案里没有。修复：匹配时同时按品牌别名（`product_brand_alias`）查找品牌。
  - 补充：从商品文件导入候选时发现，还有 9 个型号已在商品库，但型号写法不同（档案里是 `UA 75 - 30 -00 RA`、`AC 3216`，站点上是 `UA75-30-00RA`、`AC3216`）。原因是站点导入要求型号完全一致，而商品主数据按归一化型号去重。改为与商品主数据同一套规则：品牌用 `BrandResolver`（名称加别名）识别，型号用 `MpnNormalizer` 归一化后比较；别名部分也改由 `BrandResolver` 处理。

| 命令 / 操作与证据 | 环境、commit / 版本 | 预期 | 实际 | 结论 |
| --- | --- | --- | --- | --- |
| 生产「检测连接」，目录 `~/www/fouwell.com/public_html` | 生产 v1.53.0 | 部署服务器检测通过 | 目标目录不存在或没有写权限 | 复现 OPS-013 |
| 同一密钥本机执行 `ssh … 'ls -d www/fouwell.com/public_html'` | 本机 | 目录存在 | 存在 | 确认是路径写法问题 |
| 生产把目录改成 `www/fouwell.com/public_html` 后再检测 | 生产 v1.53.0 | 四项通过 | 四项通过 | 临时处理有效 |
| 生产导入任务 #1 结果页 | 生产 v1.53.0 | 显示导入预览 | 页面出现错误；接口返回的 `warnings` 是 5 个对象 | 复现 UI-125 |
| `npm test`（scripts/site-publisher） | 本机，fix 分支 | 全部通过 | 18/18 通过，新增 `remotePath` 用例 | 通过 |
| `mvn test -Dtest=SiteImportContractTest,TenantIsolationContractTest` | 本机，fix 分支 | 通过 | 3 + 8 个用例通过；新增按别名匹配的断言 | 通过 |
| `mvn test -Dtest='com.zhul.erp.modules.website.**.*Test,TenantIsolationContractTest'` | 本机，fix/site-import-normalized-match | 全部通过 | 86 个用例通过；导入用例覆盖别名加型号空格不同 | 通过 |
| `biome check`、`tsc --noEmit`、`lint:ui`（前端） | 本机，fix 分支 | 无错误 | 无错误 | 通过 |

## 合并、部署与逐 ID 验收

| ID | 修复 / 验收范围 | 部署与目标环境验收证据 | 验收人 / 日期 | 结论与剩余项 |
| --- | --- | --- | --- | --- |
| OPS-013 | 目录写成 `~/…` 时检测通过 | v1.54.0 生产：`~/www/fouwell.com/public_html` 检测四项通过 | Claude Code / 2026-11-29 | 通过 |
| UI-125 | 导入结果页正常显示，读取提示为中文 | v1.54.0 生产：导入任务 #2 结果页正常，提示为中文 | Claude Code / 2026-11-29 | 通过 |
| BUS-102 | 重新导入时，品牌写简称或型号写法不同的商品也能匹配上 | v1.54.0 生产：导入任务 #2 已匹配 91 个（修复前 67 个） | Claude Code / 2026-11-29 | 通过 |

## 阻塞与下一步

无。生产接管（9.2）的后续步骤在 website-publish 变更里继续。

## 事件记录

| 日期 / 作者 | 事件与证据 | 下一步 / 交接 |
| --- | --- | --- |
| 2026-11-29 / Claude Code | 生产接管 fouwell.com 时发现 OPS-013、UI-125，已修复并本机验证，提 PR #521 | 合入 develop |
| 2026-11-29 / Claude Code | 分析导入结果发现 BUS-102，修复后追加到 PR #521 | 合入 develop |
| 2026-11-29 / Claude Code | PR #521 已合入 develop；导入候选时发现型号写法不同也匹配不上，BUS-102 补充修复为与商品主数据同一套匹配规则 | 合入 develop 后并入 v1.54.0 |
| 2026-11-29 / Claude Code | v1.54.0 上线（releases.log 10:31:43 成功），生产验收三项通过，台账关闭 | 无 |
