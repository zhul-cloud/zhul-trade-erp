# BUS-109、BUS-110 独立站发布：一句话规格是中文、竖屏视频上了商品页

## 结论 / 下一步

已关闭（2026-12-03 生产验收通过）。随 v1.59.0 上线，1FK7101-2AK71-1QG0 已补英文、俄文 Spec Summary 并重新发布，线上英俄页面核对无误。英文一句话规格不再退回商品档案的中文摘要，改由营销内容「独立站 / 独立站俄文」SEO 字段表的 Spec Summary 写入；预览拦下缺英文规格或规格里有中文。视频任务生成的竖屏视频不再放到站点。下一步：无。

## 范围与负责人

| 字段 | 内容 |
| --- | --- |
| 负责人 / 协作者 | 烛龙开源 · Claude Code |
| 关联 ID / 原专题 | BUS-109（规格中文，P1）、BUS-110（竖屏视频，P2） |
| 目标与影响范围 | 独立站发布的站点数据（`spec`、`spec_ru`、`videos`）、发布预览检查、营销内容包的 SEO 字段。导入时沿用站点原有内容的商品不受影响 |
| 起点 commit / 工作分支 | develop 6e9a3871；`fix/site-spec-video` |
| OpenSpec | 缺陷修复，直接更新主规格 `product/website-publish`（素材、内容取值、检查项）与 `product/product-content`（独立站 SEO 字段） |
| PR / 目标分支 | 见台账关联 |
| 合并证据 | 未合并 |
| 目标版本 / 环境 | 下一个发版；生产租户 1000，站点 Fouwell（id 1） |

## 实施与验证结果

**现象**（2026-11-30 用户反馈）：首个完全由 ERP 内容发布的新型号 1FK7101-2AK71-1QG0（发布单 WP20261130001），英文页描述和技术详情的 Specification 是中文；页面有两个视频。

**根因**
- BUS-109：`SiteDataService` 取英文一句话规格时，`product_locale` 没有英文就用 `product.spec_summary`。商品档案只存中文，所以退回去就是中文。营销内容包里也没有写英文、俄文一句话规格的章节（`SUMMARY` 只属于中文资料包），新商品必然走到这条退路。预览只检查非空。接管导入的 145 个商品沿用站点原有英文规格，所以之前没暴露。
- BUS-110：视频任务生成横屏 16:9、竖屏 9:16 两个版本，归档到素材库时都默认「用于发品」，站点数据把两个都放了。

**修改**
- `ContentV2Parser`、`ContentWriter`、`ContentImportService`：独立站、独立站俄文的 SEO 字段表新增 `Spec Summary` 行（≤300），写入该语言的 `product_locale.spec_summary`；中文摘要不动。
- 营销包模板 `marketing-site.md`、`marketing-site-ru.md`，AI 生成规范 `scripts/ai-orchestrator/skills/product-content/references/output-format.md`，《商品内容规范 v2》加上这一行。
- `SiteDataService`：`spec` 只取英文摘要，不再退回档案。
- `SitePreviewService`：阻断「缺少英文一句话规格」「英文一句话规格里有中文」「俄文一句话规格里有中文」；提醒「没有俄文一句话规格（俄文页显示英文）」。
- `SiteMediaService`：素材来源是视频任务生成结果、且该结果为 9:16 的视频不放到站点；手工上传的视频照常。

| 命令 / 操作与证据 | 环境、commit / 版本 | 预期 | 实际 | 结论 |
| --- | --- | --- | --- | --- |
| 生产库查 1FK7101-2AK71-1QG0：`product_locale` 只有 zh；站点数据 `spec` 为中文；`videos` 两条，来源 `product_video_output` 8（9:16）、9（16:9） | 生产只读 | — | 与根因一致 | 已确认 |
| `SitePreviewContractTest.blockers_each`：档案有中文摘要、无英文时阻断「缺少英文一句话规格」；英俄规格含中文各自阻断；完整商品出现俄文规格提醒 | 本机 MySQL 集成测试 | 通过 | 通过 | 通过 |
| `SiteMediaTest.portraitVideoFromVideoTask_isSkipped`、`noVideoFromVideoTask_doesNotQueryOutputs` | 单元测试 | 竖屏跳过，横屏与手工视频保留 | 通过 | 通过 |
| `ContentSchemaV2ContractTest.combinedFileWithSiteRussian_completesTask`：独立站英文、俄文 Spec Summary 写入 `product_locale` en/ru，档案中文摘要不变 | 本机 MySQL 集成测试 | 通过 | 通过 | 通过 |
| `mvn test` website、product.content 包 120 个用例 | 本机 | 全部通过 | 全部通过 | 通过 |

未覆盖：手工上传的竖屏视频无法从素材本身判断方向，仍会放到站点；需要时在素材库取消「用于发品」。

## 合并、部署与逐 ID 验收

| ID | 验收方式 | 结果 |
| --- | --- | --- |
| BUS-109 | 发版后 1FK7101-2AK71-1QG0 补 Spec Summary 重新发布，英文页描述与 Specification 为英文，俄文页为俄文 | 待验收 |
| BUS-110 | 同一次发布后页面只有横屏视频 | 待验收 |

## 事件记录

- 2026-11-30 用户反馈；查明根因，修复并本机测试通过。
