# SEC / UI 线索第二期 UI 评审与独立复审发现的问题

## 结论 / 下一步

v1.95.0 上线后做二期 UI 评审（UI 设计师角色、独立审核者），发现两处安全承诺失效（SEC-028 外部图片可经 image-set() 绕过、SEC-029 链接可中键直接打开）和一批界面问题（UI-150、UI-151）。已在 fix/lead-review-1218 修复，本机测试与截图复核通过；下一步提 PR、合并后随下一版上线，再做 Windows 实测。

## 范围与负责人

| 字段 | 内容 |
| --- | --- |
| 负责人 / 协作者 | 烛龙开源 · Claude Code（评审由 UI 设计师角色代理与独立审核者代理完成） |
| 关联 ID / 原专题 | 见台账本记录关联的各条；原变更 `openspec/changes/archive/2026-12-18-lead-intake-rules` |
| 目标与影响范围 | 线索详情的原邮件显示（前端 MailView、后端 MailHtml）、邮件卡、收件规则弹窗与列表、忽略弹窗 |
| 起点 commit / 工作分支 | develop `a1ff2765` 之后 / `fix/lead-review-1218` |
| OpenSpec | 缺陷修复，不另开变更；规格已归档 |
| PR / 目标分支 | 未创建 |
| 合并证据 | 未合并 |
| 目标版本 / 环境 | 下一版；生产租户福唯 |

## 实施与验证结果

- SEC-028：后端 `MailHtml.css` 加样式函数白名单（只放行 rgb、rgba、hsl、hsla、calc）；前端 `cleanMail` 同样过滤样式，http(s) 和 `//` 开头的 src 一律不直接加载（图片转 data-src），去掉 video、audio、source、picture、track 和 poster。
- SEC-029：前端把链接地址移到 data-href，页面上的链接没有 href；点击、中键、回车都先弹确认；发件人未验证时没有 tabindex，任何方式都打不开。确认框里的网址先规范化，仿冒的国际化域名显示成 xn-- 形式；关闭后焦点回到原链接。
- UI-150：邮件卡卡头固定、只滚内容；卡片标题改「邮件」；中文视图去掉重复的标题行，「AI 翻译，以原文为准」移到正文前；规则弹窗只有真有预填时才写「已按识别结果填好」，渠道「不预设」改为占位文字；忽略弹窗说明与按钮同一行，没勾「以后不收」时只写「忽略后可以恢复」；加载失败的外部图片显示占位框。
- UI-151：原邮件取数失败留在「原邮件」并可重试；翻译轮询切走页签时暂停，超时后重试先查状态不重复发起；规则弹窗客户搜索防抖并只认最后一次结果，负责人名单取不到时按名字显示预设；从线索加规则时公共邮箱、平台域名不能选「按域名」；规则列表加空状态。
- 通用规则补进 `.claude/context/ui-design-patterns.md`「交互模式」。

| 命令 / 操作与证据 | 环境、commit / 版本 | 预期 | 实际 | 结论 |
| --- | --- | --- | --- | --- |
| `ReceiveRuleSetTest.mailHtml_cssFunctionsThatFetchImages_dropped` | 本机 | image-set、cross-fade 去掉，rgb、calc 保留 | 一致 | 通过 |
| `MailView.test.tsx`、`detail.test.tsx`（中键、回车、未验证、加载失败重试）、`index.test.tsx`（空状态） | 本机 Jest | — | 线索 42 个全过 | 通过 |
| LeadActionContractTest 23、LeadSupportTest 31 | 本机 | — | 全过 | 通过 |
| `npm run lint`、`npx antd lint` | 本机 | 0 错误 | 0 错误 | 通过 |
| 本机 Chrome 1366×768 截图复核（滚动后卡头、中文视图、规则弹窗、忽略弹窗、图片失败占位） | 本机虚构数据 | 与评审建议一致 | 一致 | 通过 |
| Windows 浏览器实测 | — | — | — | 未执行，需在 Windows 电脑上做 |

## 合并、部署与逐 ID 验收

（未开始）

## 阻塞与下一步

修复、测试、提 PR。

## 事件记录

| 日期 / 作者 | 事件与证据 | 下一步 / 交接 |
| --- | --- | --- |
| 2026-12-18 / Claude Code | 本机截图 16 张交 UI 设计师角色评审、代码交独立审核者复审；两处安全问题已本机核实 | 修复 |
