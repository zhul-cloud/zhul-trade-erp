## Context

- **怎么取、怎么拦**：独立站英文一句话规格只取 `product_locale`（lang=en）的 `spec_summary`，没有时发布预览拦下。俄文取 lang=ru，没有时只提醒，俄文页显示英文。这是 v1.59.0、BUS-109 的规定。
- **数据归属**：`product_locale` 属于共享商品库（tenant_id=0），中文那行由资料包写，英文、俄文由营销内容独立站 SEO 字段表的 Spec Summary 写（`ContentWriter.writeSeo` → `writeSummary`）。
- **AI 任务机制**：现成的 AI 任务机制（`AiTaskService.createAndSubmit` → AI 编排服务 → 回调 → `AiTaskResultHandler`）已用于多个「AI 写、人确认」的场景。品类库的海关编码「AI 补全」（`HsTariffService.submitAi` / `aiStatus`）就是：提交后页面轮询，结果不自动写入，人核对后另行保存。本变更照搬这个模式。
- **编排服务的轻量技能**：编排服务里，`followup-reply` 等不联网的轻量技能用 `call_api(..., role="translate")`，并带 JSON schema，在 `do_POST` 里按 skill_id 分派。
- **现状数据**：生产 2026-11-30 有 503 个待发布独立站任务，全部没有英文规格；497 个有中文规格摘要；只有 10 个有发品图片。

## Goals / Non-Goals

**Goals:**
- 单个（商品运营详情）、批量（发布预览，每批 ≤20）用 AI 写英文、俄文一句话规格，人确认后写入。
- 手工编辑一句话规格。
- 导入营销内容时提醒漏写 Spec Summary。

**Non-Goals:**
- 不自动写入、不自动发布。
- 不在商品档案（商品资料）页面加入口：一句话规格是独立站营销内容，入口放在运营侧。
- 不批量处理「全部缺规格商品」的后台任务。493 个商品没有图片，补图时在预览里顺手补即可。
- 不改中文规格摘要。

## Decisions

### D1 一个 AI 任务处理一批商品

- 一次提交一个 AI 任务，输入是 1～20 个商品，输出逐个商品的英文、俄文两句。
- 单个补写就是 1 个商品的批。
- 不按商品拆成多个任务：轮询、取消、结果确认都按一个任务来，页面简单；20 个商品的资料合起来也不大。
- 上限 20：模型一次输出的稳定性，加上确认表一屏能看完。

技能 `spec-summary`，不联网，`role="translate"`（轻量模型，几十秒内完成）。

输入：

```json
{"products": [{"productId": 11691, "brand": "Siemens", "model": "1FK7062-2AK71-1QG0", "category": "伺服电机",
  "series": "SIMOTICS S-1FK7", "nameEn": "…", "summaryZh": "…",
  "specs": [{"label": "额定功率", "value": "1.5 kW", "evidence": "官方确认"}]}]}
```

输出 schema：

```json
{"items": [{"productId": 11691, "en": "…", "ru": "…", "basis": "参数依据，中文一句"}]}
```

- 编排服务清理结果：按输入的商品逐个返回一项（AI 漏掉的商品给空句子），不在输入里的丢掉；`en`、`ru` 去多余空白后截到 300 字符；含汉字的句子置空，页面显示为「AI 没写出可用的句子」。
- AI 任务不保存输入，确认时以任务结果里的商品为准：不在结果里的商品不能写入。
- `basis` 只给人看，不保存。

### D2 结果只存在 AI 任务里，确认接口负责写入

- 不新增表。轮询接口读 `ai_task.output`，再按当前数据组装成「商品 + 原句 + AI 新句」。
- 确认接口接收人改过的句子，逐个校验后写入 `product_locale`：
  - 校验：≤300、无汉字、非空白；
  - 写入：在一个事务里完成，不通过的行逐条返回原因，其余照写；
  - 写入路径：复用 `ContentWriter.writeSummary`，写完发布现有的「内容写入」事件，触发发品任务重算和「内容在发布后更新过」提醒。
- 任务归属与查看权限：只能读、确认自己提交的任务，按租户和 `requested_by` 校验，照 `HsTariffService.aiStatus`。
- 过期：AI 任务完成后 24 小时内可确认，超过提示重新补写。生成的句子不应长期悬着，资料也可能已经改过。

### D3 手工编辑走同一个保存校验

- 商品运营详情的「编辑」直接调保存接口，接口与确认接口共用校验。
- 只写英文或只写俄文都可以。
- 空白不能保存；要去掉就删除这一句。删除只清空该语言行的 `spec_summary`（列不允许 NULL，存空字符串），不影响中文。

### D4 接口

| 接口 | 权限 | 说明 |
| --- | --- | --- |
| `GET /api/v1/product/content-tasks/products/{id}` | 商品运营菜单 | 原有接口，`langs.en/ru` 增加 `specSummary`、`specSummaryAt` |
| `PUT /api/v1/product/content-tasks/products/{id}/spec-summary` | 营销内容维护 | 手工保存 `{lang, text}`；`text` 为空表示删除 |
| `POST /api/v1/product/content-tasks/spec-summary/ai` | 营销内容维护 | `{productIds}`（1～20），返回 `{taskId, status}` |
| `GET /api/v1/product/content-tasks/spec-summary/ai/{taskId}` | 营销内容维护 | 状态、错误、逐商品 `{productId, brand, model, currentEn, currentRu, en, ru, basis}` |
| `POST /api/v1/product/content-tasks/spec-summary/ai/{taskId}/confirm` | 营销内容维护 | `{items: [{productId, en, ru}]}`，返回逐行结果 |

- 权限沿用 `ContentTaskController` 的 `OPS_MENU` / `OPS_EDIT`（`operations:marketing:edit`）。
- 发布预览本身不新增接口：预览结果已有 blockers；前端按「缺少英文一句话规格」筛出商品，调上面的 AI 接口。是否显示补写按钮由前端按现有权限码 `operations:marketing:edit` 判断（`access.ts` 已有），预览接口不加字段。

### D5 导入预览提醒

- 位置：`ContentImportService.analyzeDraft` 对 platform=site 的项。
- 条件：SEO_FIELDS 里没有 SPEC_SUMMARY，且 `product_locale` 该语言为空。
- 处理：在这一项的 `notes` 里加一条提醒（notes 是现有的非阻断提示），`confirmable` 不变。

### D6 界面（原型确认后定稿）

- **商品运营详情 → 独立站**：
  - 语言切换下面、SEO 标题之前，加「一句话规格」行：原句或「未填写」，右侧「编辑」「AI 补写」。
  - 生成中：按钮转圈并显示「AI 正在写…」，可以离开；任务编号记在本机浏览器（按商品），回来后接着看结果。
  - 结果出来：弹窗显示原句、新句（可改），英文、俄文两栏，底部「放弃」「确认写入」。
- **发布预览**：
  - 有缺规格的商品时，列表上方显示一条提示「N 个商品缺少英文一句话规格」，右侧「AI 补写一句话规格」。
  - 点开是同一个确认弹窗的批量版：每行一个商品，英文、俄文两列可编辑，行首勾选。
  - 写入后，预览自动重新加载。

## Risks / Trade-offs

- [AI 编造参数] → 技能要求只用输入资料，`basis` 给人看依据。确认前人工过目，空参数时只写产品类型。
- [中文资料本身是调研备注，不是规格，如 1FK7101 那种] → 输入同时带规格参数表和产品识别，技能说明里写明这种情况怎么处理，场景见规格「资料没有参数」。
- [批量确认时人不细看] → 确认表默认展开每一行，不折叠；超过 20 个分批。
- [写入共享商品库影响其他公司] → `product_locale` 本来就是共享的，营销导入也写这里，维持现状；只有营销内容维护权限能写。

## Migration Plan

- 无数据迁移。发版后在发布预览里对那 10 个有图片的商品批量补写、确认、发布，作为生产验收。
- 回退：撤掉按钮和接口即可，已写入的一句话规格保留，正常可用。

## Open Questions

- 无。
