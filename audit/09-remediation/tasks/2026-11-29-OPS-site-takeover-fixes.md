# OPS-013 / UI-125 生产接管 fouwell.com 时发现的两个发布服务问题

## 结论 / 下一步

两个问题都已在 `fix/site-publisher-takeover` 修复，发布服务单元测试 18/18 通过。生产上的临时处理是把部署目录改写成相对路径 `www/fouwell.com/public_html`，四项连接检测已全部通过。导入任务 #1 的结果页仍会报错，需要等修复上线、重新导入后才能确认导入。下一步：合入 develop，再发版上线。

## 范围与负责人

| 字段 | 内容 |
| --- | --- |
| 负责人 / 协作者 | Claude Code（本会话） |
| 关联 ID / 原专题 | OPS-013、UI-125；原变更 `openspec/changes/website-publish`（任务 9.2） |
| 目标与影响范围 | 发布服务 `scripts/site-publisher`（检测、发布同步、导入）；前端站点任务页 `websites/job.tsx`。不涉及业务数据 |
| 起点 commit / 工作分支 | develop `4361b5c9`；`fix/site-publisher-takeover` |
| OpenSpec | 属于 `website-publish` 的实现缺陷，不另开提案 |
| PR / 目标分支 | 见事件记录 |
| 合并证据 | 未合并 |
| 目标版本 / 环境 | 下一个发布版本，生产 |

## 实施与验证结果

- **OPS-013**：新建站点表单的「目标目录」提示写的是 `~/www/example.com/public_html`，但发布服务把目录放在单引号里执行 `test -d '~/…'`，shell 不会展开 `~`，结果报「目标目录不存在或没有写权限」。rsync 的目标路径也有同样问题。修复：`site.js` 新增 `remotePath`，把开头的 `~/` 去掉，改为相对登录用户主目录解析；检测和发布同步都改用它。
- **UI-125**：站点的 `erp/export-existing.js` 输出的读取提示是对象，比如 `{type:'orphan', field:'photos', key}` 和 `{type:'no_image', model}`。发布服务原样回传，前端按文字渲染对象，React 报错，整页显示「页面出现错误」。修复：发布服务的 `warningText` 把提示转成中文文字；前端对已有任务里的对象提示也按文字显示，不再整页报错。

| 命令 / 操作与证据 | 环境、commit / 版本 | 预期 | 实际 | 结论 |
| --- | --- | --- | --- | --- |
| 生产「检测连接」，目录 `~/www/fouwell.com/public_html` | 生产 v1.53.0 | 部署服务器检测通过 | 目标目录不存在或没有写权限 | 复现 OPS-013 |
| 同一密钥本机执行 `ssh … 'ls -d www/fouwell.com/public_html'` | 本机 | 目录存在 | 存在 | 确认是路径写法问题 |
| 生产把目录改成 `www/fouwell.com/public_html` 后再检测 | 生产 v1.53.0 | 四项通过 | 四项通过 | 临时处理有效 |
| 生产导入任务 #1 结果页 | 生产 v1.53.0 | 显示导入预览 | 页面出现错误；接口返回的 `warnings` 是 5 个对象 | 复现 UI-125 |
| `npm test`（scripts/site-publisher） | 本机，fix 分支 | 全部通过 | 18/18 通过，新增 `remotePath` 用例 | 通过 |
| `biome check`、`tsc --noEmit`、`lint:ui`（前端） | 本机，fix 分支 | 无错误 | 无错误 | 通过 |

## 合并、部署与逐 ID 验收

| ID | 修复 / 验收范围 | 部署与目标环境验收证据 | 验收人 / 日期 | 结论与剩余项 |
| --- | --- | --- | --- | --- |
| OPS-013 | 目录写成 `~/…` 时检测通过 | 未部署 | — | 待上线后在生产用 `~/` 写法再检测一次 |
| UI-125 | 导入结果页正常显示，读取提示为中文 | 未部署 | — | 待上线后重新导入并查看结果页 |

## 阻塞与下一步

修复合入 develop 后需要发版。生产接管（9.2）的「确认导入」要等这次上线。

## 事件记录

| 日期 / 作者 | 事件与证据 | 下一步 / 交接 |
| --- | --- | --- |
| 2026-11-29 / Claude Code | 生产接管 fouwell.com 时发现两个问题，已修复并本机验证 | 提 PR 到 develop |
