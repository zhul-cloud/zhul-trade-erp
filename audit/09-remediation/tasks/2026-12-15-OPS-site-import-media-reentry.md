# SiteImportContractTest 偶发失败：老站点素材导入同时跑两批

## 结论 / 下一步

已修复，待合并。`SiteImportMediaService.run()` 改为同一时间只跑一批，定时任务与手动调用不再同时下载同一件商品。下一步：PR 合并后观察 CI，没有复发就关闭。

## 范围与负责人

| 字段 | 内容 |
| --- | --- |
| 负责人 / 协作者 | 烛龙开源 · Claude Code |
| 关联 ID / 原专题 | 本条；v1.82.0 发版 PR #661 首跑失败、重跑通过 |
| 目标与影响范围 | 老站点导入图片下载（`SiteImportMediaService`）；生产只有定时任务一个入口，实际只影响测试 |
| 起点 commit / 工作分支 | develop；fix/site-import-media-reentry |
| OpenSpec | 缺陷修复，不走 OpenSpec |
| PR / 目标分支 | #663 → develop |
| 合并证据 | 未合并 |
| 目标版本 / 环境 | 下一个版本 |

## 实施与验证结果

根因：`run()` 带 `@Scheduled(fixedDelay = 600_000L, initialDelay = 120_000L)`。CI 上测试进程启动 2 分钟后定时任务开始跑，恰好与 `SiteImportContractTest.importedPublished_siteMediaBecomesListingMedia` 里手动调用的 `importMedia.run()` 同时执行。两边都查到同一件待处理商品，各下载、登记一遍，附件数变成 4（期望 2）。

修复：`run()` 加 `synchronized`，后进来的调用等前一批跑完再查待处理。已处理的商品已有附件，不会再查出来。

| 命令 / 操作与证据 | 环境、commit / 版本 | 预期 | 实际 | 结论 |
| --- | --- | --- | --- | --- |
| PR #661 CI 后端测试（2/2） | GitHub Actions，release/1.82.0 | 通过 | 首跑 `expected: <2> but was: <4>`，重跑通过 | 偶发，与发版内容无关 |
| `SiteImportContractTest`、`BackgroundEntryTenantContractTest` | 本机，6f0f4931 | 通过 | 通过（4 + 1） | 修复不影响原有行为 |

## 合并、部署与逐 ID 验收

未开始。

## 事件记录

| 日期 / 作者 | 事件与证据 | 下一步 / 交接 |
| --- | --- | --- |
| 2026-12-15 / 烛龙开源 · Claude Code | 发版 1.82.0 时 CI 首跑失败，查明原因并修复 | 提 PR |
