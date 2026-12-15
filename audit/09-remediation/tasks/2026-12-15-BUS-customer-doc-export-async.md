# BUS-126 客户清单导出型号多时要等很久，有时报 524

## 结论 / 下一步

已改为后台生成，v1.86.0 于 2026-12-15 21:59 部署到生产，服务健康。大字号版式与导出记录按 200% 打开（#675）随 v1.87.0 于 2026-12-15 23:36 上线，服务健康。下一步：用户重新上传抬头模板，并在生产用型号多的订单导出一次，确认不再报 524、版式清楚后关闭。

## 范围与负责人

| 字段 | 内容 |
| --- | --- |
| 负责人 / 协作者 | 烛龙开源 · Claude Code |
| 关联 ID / 原专题 | BUS-126；业务员 12-15 反馈；openspec feedback-1215「清单后台生成」 |
| 目标与影响范围 | 交付跟进的到货清单、发货清单导出；`CustomerDocJobs`、`CustomerDocService`、`DocumentConverter`、`PdfOpenZoom`、`customer_doc_export`（迁移 V1.5.93）、前端 `useDocExport` 与两个抽屉、通知节点。报价单、PI 等其他导出不变 |
| 起点 commit / 工作分支 | develop 5a45da5c；feat/doc-export-async |
| OpenSpec | feedback-1215：新增「清单后台生成」，修改「导出客户清单」 |
| PR / 目标分支 | #672 → develop；#673 → main（release/1.86.0） |
| 合并证据 | develop 6e385b56；main 383c911f |
| 目标版本 / 环境 | 1.86.0 |

## 实施与验证结果

根因：取照片、拼图、LibreOffice 转 PDF、上传全在一次请求里做，型号多时超过网关约 100 秒的时限；另外转 PDF 时限 30 秒，型号多时也会失败。生产上的 524 没有看日志核对，原因来自代码分析。

做法见 openspec feedback-1215 的 design.md「12-15 后台导出与 PDF 打开比例」。

| 命令 / 操作与证据 | 环境、commit / 版本 | 预期 | 实际 | 结论 |
| --- | --- | --- | --- | --- |
| `DeliveryContractTest`（后台完成并通知导出人、重启中断标失败且不算已告知等）、`PdfOpenZoomTest`、`CustomerDocWriterTest`、`CustomerDocTextTest`、`DocumentTemplateContractTest`、`NotificationContractTest`、`TenantIsolationContractTest`、`BackgroundEntryTenantContractTest` | 本机测试库 | 通过 | 7 + 2 + 7 + 5 + 6 + 6 + 8 + 1 个通过 | 通过 |
| 前端 biome、tsc、lint:ui、antd lint、交付跟进与外壳 jest | 本机 | 通过 | 通过（jest 23 个） | 通过 |
| 接口导出 SO20261008004（12 个型号） | 本机 | 马上返回，重复提交被拒 | 0.26 秒返回，17 秒后完成；重复提交提示正在生成；PDF 打开动作为 200% | 通过 |
| 浏览器：到货清单停在抽屉里导出、导出后关抽屉、从通知打开；发货清单导出 Excel | 本机 1366×768 浅色 | 自动下载、收到通知、能回到单据 | 符合 | 通过 |
| 46 个型号 × 4 张照片（放大加噪点的模拟照片）单独生成并转 PDF | 本机 | 不超过 10 分钟 | Excel 29 秒、PDF 9 秒，PDF 6.6 MB、47 页 | 通过 |

未覆盖：深色模式；生产服务器上的耗时；同时转换两份时的服务器内存；失败提示只有自动测试，没有在页面上看过。

## 合并、部署与逐 ID 验收

生产发版运行 49554719320 成功，日志「全部服务健康，v1.86.0 部署完成」（2026-12-15 21:59），迁移 V1.5.93 随后端启动执行。生产上还没有实际导出过清单，业务验收未做。

## 阻塞与下一步

等用户在生产验收。

### 上线后反馈（v1.86.0）

从导出记录下载 PDF 后打开是 93%：浏览器忽略文件里的打开比例。本机 Chromium 实测直接打开为 100%，地址带 `#zoom=200` 为 200%。导出记录的 PDF 改为新标签页按 200% 打开（fix/doc-pdf-open-zoom）；附件链接实测为 `inline`，浏览器内直接显示。jest 11 个通过。

同一分支加上清单大字号版式（原型 V1、V2 已确认）。本机验证：后端 CustomerDoc、DocumentTemplate、Delivery、PdfOpenZoom 测试通过，新增默认字体统一、整批合照标题不分页两个用例；内置与抬头模板各转 PDF 目视检查（30 个型号、超长型号与客户名、3 种照片张数）；真实接口导出到货清单 15.8 秒、发货清单 6.3 秒；页面点导出记录的 PDF，新标签页显示 200%。
