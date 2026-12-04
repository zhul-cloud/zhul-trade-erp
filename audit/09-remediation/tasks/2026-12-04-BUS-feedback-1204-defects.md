# 12-04 用户反馈的四个缺陷（平台收款账户、商品档案素材、导入站点的发品素材、收录链接 404）

## 结论 / 下一步

已查明 3 个根因（平台收款不写账户、商品档案素材不进素材库索引、导入站点的发品任务不登记素材），收录 404 是「在 Google 检查」链接：Google Search Console 的网址检查页已改用加密 ID（`inspect?resource_id=…&id=<加密串>`），系统拼的 `id=<网址>` 深链接一律 404，换 `url=` 参数也只回到概述页。下一步：平台收款账户按用户 12-04 选定「新建平台账户」走 OpenSpec，其余两条直接修。

## 范围与负责人

| 字段 | 内容 |
| --- | --- |
| 负责人 / 协作者 | Claude Code（本会话） |
| 关联 ID / 原专题 | 见台账本记录关联的 4 个 ID；用户 12-04 反馈第 2、9、10、11 条 |
| 目标与影响范围 | 收款（平台收款登记）、素材库列表、发品任务素材、收录任务链接 |
| 起点 commit / 工作分支 | develop 064b8fee；分支待建 |
| OpenSpec | 平台收款账户涉及新账户类型与默认规则，走 OpenSpec；其余为缺陷修复 |
| PR / 目标分支 | 未创建 |
| 合并证据 | 未合并 |
| 目标版本 / 环境 | 生产租户 1000 |

## 实施与验证结果

调查（2026-12-04，生产只读查询）：

| 命令 / 操作与证据 | 环境 | 预期 | 实际 | 结论 |
| --- | --- | --- | --- | --- |
| `PaymentReceiptServiceImpl.doPlatform` 源码 | develop 064b8fee | 平台收款写收款账户 | 线下到账 `doConfirm` 必选账户；平台收款 `doPlatform` 不写 `bank_account_id` | 根因 |
| 生产 `payment_receipt` 按方式统计 | 生产 | 平台收款有账户 | 非迁移的阿里信保 51 笔全部没有账户；`tenant_bank_account` 9 个账户都是银行卡、支付宝、微信，没有平台账户 | 影响：收款凭证「缺少收款账户」不生成、退款默认账户取不到 |
| `MediaLibraryService.page` 源码 | develop | 商品档案的图片、视频出现在素材库列表 | 列表只按 `media_item` 索引（单据附件、询盘附件）列型号；`product_media` 只在型号详情里实时读取，不写索引 | 根因 |
| 生产 `listing_task` 独立站已发布 162 条 | 生产 | 已发布的都有发品素材 | 149 条没有发品素材，其中 148 条是 11-29 导入老站点（`SiteImportService` 注明「不改素材库」）直接标已发布 | 根因 |
| 生产 `website_index_record` 474 个网址逐个请求 | 生产，2026-12-04 | 能打开 | 472 个 200、2 个 301，没有 404 | 网址本身没问题 |
| 用户给的 GSC 检查链接（`IndexRecordService.inspectUrl`）在已登录有权限的浏览器打开 | 2026-12-04 | 打开网址检查 | 404；`/u/0/`、未编码冒号、`url=` 参数均不行；在 GSC 顶部搜索框检查后地址为 `inspect?resource_id=sc-domain%3Afouwell.com&id=<加密串>` | 根因：Google 不再支持按网址的深链接 |

## 合并、部署与逐 ID 验收

未开始。

## 阻塞与下一步

- 收录 404：改为点「在 Google 检查」时复制网址并打开 GSC 资源首页，提示在顶部搜索框粘贴。
- 平台收款历史 51 笔补账户属于改生产数据，执行前单独向用户确认。

## 事件记录

| 日期 / 作者 | 事件与证据 | 下一步 / 交接 |
| --- | --- | --- |
| 2026-12-04 / Claude Code | 登记并调查，见上表 | 按「结论 / 下一步」 |
| 2026-12-04 / Claude Code | UI-141 修复：Google 检查改为打开资源首页并复制网址（`IndexRecordService.inspectUrl`、收录任务页），回归测试 `IndexTrackingContractTest.googleInspectOpensPropertyHome` 通过 | 随第一批提 PR |
