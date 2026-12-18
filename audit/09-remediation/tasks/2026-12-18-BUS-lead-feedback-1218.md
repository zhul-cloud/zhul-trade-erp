# BUS-129 / UI-148 / UI-149 12-18 反馈（线索、单据业务员）

## 结论 / 下一步

PR #706 随 v1.95.0 于 2026-12-18 上线。BUS-129、UI-148 用户在生产验收通过，已关闭；UI-149（单据业务员显示）待验收。

## 范围与负责人

| 字段 | 内容 |
| --- | --- |
| 负责人 / 协作者 | 烛龙开源 · Claude Code |
| 关联 ID / 原专题 | UI-148（附件预览）、BUS-129（付款水单归类、老客户渠道）、UI-149（单据业务员显示）；原变更 `openspec/changes/lead-intake` |
| 目标与影响范围 | 线索详情附件、线索识别的类型与渠道、来源渠道字典（客户、商机、询盘共用）；不改已建的客户、商机、询盘 |
| 起点 commit / 工作分支 | `49e73972`（develop）/ `fix/lead-feedback-1218` |
| OpenSpec | lead-intake 未归档，直接在其 spec 里补场景（渠道与类型识别、线索详情预览附件） |
| PR / 目标分支 | [#706](https://github.com/zhul-cloud/zhul-trade-erp/pull/706)：fix/lead-feedback-1218 → develop |
| 合并证据 | 2026-12-18 合入 develop（dd59d33d），随 v1.95.0 上线（PR #708） |
| 目标版本 / 环境 | 下一版（1.95.0）；生产租户福唯 |

## 实施与验证结果

生产实际数据（只读查询）：

- 水单邮件：AI 判成「客户回复」（type=2），发件邮箱对上老客户，建议「提醒负责人」，所以进了待处理。
- 询价邮件：判成「新询盘」、对上同一老客户，但规则是「非平台邮件一律独立站」，渠道显示为独立站。
- 附件：「查看」在新标签打开签名链接；表格类浏览器直接下载，图片、PDF 也要离开页面。

改动：

- AI 技能 `scripts/ai-orchestrator/skills/lead-extract/SKILL.md`：付款通知、水单、发票、发货与物流单据、对账单归 `other`（后端规则把 `other` 归入「建议忽略」），「确认收款」不算需求。
- 迁移 `V1.5.96__source_channel_existing_customer.sql`：来源渠道字典新增「老客户询盘」（编码 EXISTING_CUSTOMER，码值取现有最大值 + 1，排在「老客户转介绍」前）。可回退：先把用了该值的数据改回 3，再删字典项。
- `LeadRecognitionService`：客户直接来信对上已有客户或公海客户时，渠道改为「老客户询盘」；字典项停用时仍算独立站。
- 前端：共用预览弹窗 `useDocPreview` 支持调用方给取链接的方法，并能按表格预览 CSV；线索详情 `MailCard` 的附件改为在弹窗里预览，可左右切换、可下载。

| 命令 / 操作与证据 | 环境、commit / 版本 | 预期 | 实际 | 结论 |
| --- | --- | --- | --- | --- |
| `mvn test -Dtest=LeadReceiveIntegrationTest,LeadActionContractTest,LeadSupportTest,TenantIsolationContractTest` | 本机隔离库，JDK 17 | 老客户回复渠道为老客户询盘，其余不变 | 75 个全部通过 | 通过 |
| `mvn test -Dtest=InquiryIntakeContractTest,OpportunityApiContractTest,CustomerProfileContractTest` | 同上 | 字典多一项，其他不受影响 | 字典项数断言由 9 改 10 后全部通过 | 通过 |
| `npx jest src/pages/crm/lead src/components/DocFiles src/pages/sales/orders` | 本机 | 新增附件预览用例通过，订单附件预览不受影响 | 78 个全部通过 | 通过 |
| UI-149：`npx jest src/pages/{sales,quotation,purchase,warehouse,logistics,inquiry,finance} src/components` | 本机 | 改说明行与客户列后不影响现有用例 | 748 个全部通过（第一次并行跑 3 个超时，重跑通过） | 通过 |
| `tsc --noEmit`、biome、`lint:ui` | 本机 | 无错误 | 0 错误 | 通过 |
| AI 判类效果 | — | 水单判为 other | 未执行：本机用假 AI，须上线后对生产那条线索重新识别核对 | 未执行 |

UI-149（用户 12-18 选定）：
- 根因：销售订单列表「业务员」「采购员」都默认收进「列」，宽屏按列顺序先补出采购员；默认列已约 1016，再加 110 宽的业务员列会超过 1366 下的 1035 上限。详情页头说明行只写「张三 · 时间 创建」，读起来像创建人。
- 列表：销售订单、PI、报价、客户询盘看「全部」时，客户列第二行写「业务员 张三」（询盘写「负责人」），排在主联系人前面，免得窄列截掉；公共 `CustomerSubLine` 的补充项顺序随之调整。
- 详情：新增公共 `docByline`，说明行写明角色（业务员、采购员、负责人、收货人），11 个负责人类详情页统一改；登记人、申请人本来就是创建人的单据（到账、结汇、退款申请）不改。

## 合并、部署与逐 ID 验收

未合并、未部署。
