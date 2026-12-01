## Why

v1.59.0（BUS-109）起，独立站的英文一句话规格不再退回商品档案的中文摘要，改由营销内容「独立站」「独立站俄文」SEO 字段表的 Spec Summary 写入；缺少时发布预览拦下。这一行是新加的，此前生成营销内容的约 500 个待发布商品全部没有英文、俄文一句话规格，新生成的内容也可能漏写。现在补写只能重新生成整份营销内容或手工写文件导入，成本高、容易出错。

## What Changes

- 商品运营详情的「独立站」营销内容按语言显示一句话规格（英文、俄文），可手工编辑，也可「AI 补写」。
- 发品任务的独立站发布预览：被「缺少英文一句话规格」拦下的商品，可勾选多个一起「AI 补写一句话规格」。
- AI 按商品的中文资料（规格摘要、规格参数、产品识别、品类）写英文、俄文各一句，≤300 字符，只写资料里已核实的参数；资料没有参数时只写产品类型并注明按铭牌核对；不写中文，不编造。
- AI 结果先列出、可逐条修改，人工确认后才写入；保存时校验长度、不含中文。
- 导入营销内容时，独立站（或独立站俄文）没写 Spec Summary 且商品还没有该语言一句话规格，导入预览给提醒。
- AI 编排服务新增技能 `spec-summary`（不联网，只按输入资料写）。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `product/product-content`：新增「独立站一句话规格」（详情显示、手工编辑、AI 补写与确认）和「导入时提醒缺少一句话规格」两条需求。
- `product/website-publish`：新增「发布预览里补写一句话规格」需求。

## Impact

- 后端：`product/content`（多语言一句话规格的读取、保存、AI 补写任务与结果处理，导入预览提醒）、`website`（预览返回的缺规格标记，复用上面的保存接口）、`aitask`（新技能接入，复用现有 AI 任务与结果处理机制）。不新增表；结果存在 AI 任务记录里，确认后写 `product_locale`（en、ru）。
- AI 编排服务：`scripts/ai-orchestrator/skills/spec-summary/SKILL.md`。
- 前端：`pages/product/products/cards/SeoCard.tsx`（独立站区块）、`pages/operations/listings/site/BatchPreviewModal.tsx`、`PreviewParts.tsx`，新增补写结果确认弹窗。
- 原型：OpenPencil 两屏（预览批量补写、确认弹窗）与商品详情一屏，用户确认后才开发。
- 无数据库迁移，无新配置项。写入一句话规格会触发已发布商品的「内容更新」提醒（沿用现有事件）。
