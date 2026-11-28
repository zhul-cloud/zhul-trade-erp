# OPS-012 v1.52.0 发版因 site-publisher 无健康检查判为失败

## 结论 / 下一步

已修复并上线：v1.53.0（#519）的「生产发版」运行 [46155196245](https://github.com/zhul-cloud/zhul-trade-erp/actions/runs/46155196245) 成功，健康检查通过。合回 develop（含 v1.52.0）并把版本升到 1.54.0 的 PR 见事件记录。

## 范围与负责人

| 字段 | 内容 |
| --- | --- |
| 负责人 / 协作者 | Ezio · Claude Code 会话 1a5ed417。v1.52.0 发版（#513）由另一个会话完成，知识库里没有该会话的记录 |
| 关联 ID / 原专题 | OPS-012；#508（OpenSpec `website-publish`）、#513（发版 v1.52.0） |
| 目标与影响范围 | 生产部署流程。新服务的镜像要有健康检查，部署才能判为成功。不改服务器上的部署脚本 |
| 起点 commit / 工作分支 | develop `30944b5b`，合入 main `790e618d`；`release/1.53.0` |
| OpenSpec | 不适用：属于部署缺陷修复 |
| PR / 目标分支 | [#519](https://github.com/zhul-cloud/zhul-trade-erp/pull/519)（release/1.53.0 → main） |
| 合并证据 | main `cca848f4`（#519，2026-11-28 22:32） |
| 目标版本 / 环境 | v1.53.0，生产 |

## 实施与验证结果

- 根因：「生产发版」运行 [46146424921](https://github.com/zhul-cloud/zhul-trade-erp/actions/runs/46146424921) 的六个镜像都构建成功，容器全部启动。`prod-deploy.sh` 等待每个容器变成 `healthy`：有健康检查的读 `.State.Health.Status`，没有的读 `.State.Status`，此时为 `running`，被当成失败。后端、前端、AI 编排、视频生成的 Dockerfile 都有 `HEALTHCHECK`，新增的 `scripts/site-publisher/Dockerfile` 没有，于是 20:56:40 报「zhul-erp-site-publisher 状态为 running」退出。
- 修复：`scripts/site-publisher/Dockerfile` 加 `HEALTHCHECK`，用 node 请求服务自带的 `GET /health`（在令牌校验之前，不需要令牌），参数与其他服务一致。服务器上的部署脚本不用改。

| 命令 / 操作与证据 | 环境、commit / 版本 | 预期 | 实际 | 结论 |
| --- | --- | --- | --- | --- |
| `gh run view 46146424921 --log-failed` | GitHub Actions，v1.52.0 | 找到失败步骤 | 部署步骤报「zhul-erp-site-publisher 状态为 running」 | 定位 |
| 本机用 node 启动 `src/server.js`，执行健康检查命令 | 本机 Node | 服务在跑时退出码 0，停掉后为 1 | 0 / 1 | 通过 |

未在本机构建 Playwright 基础镜像（体积大），镜像里的命令由发版流程构建、部署时验证。

## 合并、部署与逐 ID 验收

| ID | 修复 / 验收范围 | 部署与目标环境验收证据 | 验收人 / 日期 | 结论与剩余项 |
| --- | --- | --- | --- | --- |
| OPS-012 | v1.53.0「生产发版」健康检查通过 | 运行 46155196245 成功，标签 v1.53.0 | Claude Code / 2026-11-28 | 通过 |

## 阻塞与下一步

- 无阻塞。合回 develop（含 v1.52.0）并升到 1.54.0 随 `chore/back-merge-1.53.0` 完成。

## 事件记录

| 日期 / 作者 | 事件与证据 | 下一步 / 交接 |
| --- | --- | --- |
| 2026-11-28 / Claude Code 1a5ed417 | 用户要求发版时发现 v1.52.0 发版失败，定位根因，在 `release/1.53.0` 上修复 | 发 PR 到 main |
| 2026-11-28 / Claude Code 1a5ed417 | #519 合并（`cca848f4`），「生产发版」46155196245 成功；从 main 拉 `chore/back-merge-1.53.0` 合回 develop，版本升到 1.54.0 | 无 |
