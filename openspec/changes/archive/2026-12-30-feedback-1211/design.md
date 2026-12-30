# Design

## Context

五条反馈的动机见 proposal.md，行为见各 spec。这里只写实现方式。

现状里和方案有关的几点（2026-12-13 核对代码与生产数据，生产只读）：

- 今日待办 `FollowupService.today()` 组装 `FollowupTodayVO.Customer` 时已有客户数据，客户主联系人在 `customer.contact_name / contact_title`。生产今天到期的 154 个客户，150 个填了姓名，14 个填了职位。
- 询盘确认页的数据来自 `draft()`：待确认且是 AI 解析的才预填，待解析、解析失败的从空表开始；`confirm()` 对待解析的询盘直接记为手动录入。
- 商机已结束时 `OpportunityService.onInquiryCreated` 会拒绝关联（「商机已结束，不能再创建询盘」）。
- 出库单的货代还记在三处：合并打包组 `outbound_pack.forwarder_id`、国内快递单 `courier_waybill.forwarder_id`、交货代时的库存调拨（调入这家货代的货代仓）。出运单要求组内出库单的货代与出运单一致，运费对账和应付按出运单的货代走。生产 69 张出库单里 60 张已放进出运单。
- 新建 PI 弹窗 `NewPiModal`：按型号搜时后端 `candidateQuotations(customerId, model)` 只返回含该型号的报价单，但每张都是全部型号；前端只显示匹配行，`pickCustomer` 每次都清空已勾。
- 登记到账的手续费差额 `payment_receipt.fee_diff` 已有，收款状态、应收、订单成本、收款凭证都按它算；目前只能在本次到账后的剩余金额不超过上限时整笔记入。

## Goals / Non-Goals

**Goals:** 五条都按已确认的 8 个决定实现。改货代后库存、快递单、合并打包组与出库单一致。手续费沿用现有的 `fee_diff` 口径，不新增财务科目。

**Non-Goals:**
- 已放进出运单的出库单改货代；出运单本身改货代。
- 认领到账带出水单手续费。
- 平台收款与结汇不变。
- 再下一单不做 AI 解析，也不复制原询盘的附件、铭牌图片。

## Decisions

### D1 今日待办主联系人
`FollowupTodayVO.Customer` 加 `contactName`、`contactTitle`，在 `today()` 里从已取到的客户数据填入，不增加查询。前端 `TodayCard` 在国家后面显示，空字符串视为没有。

### D2 再下一单
- **数据**：`customer_inquiry` 加 `source_inquiry_id BIGINT NULL`（加索引），表示来源询盘。
- **提交**：`SubmitCustomerInquiryRequest` 加 `sourceInquiryId`。带它提交时：
  - 来源须能查看、同一客户、状态在 5–10 之间，且有有效型号；
  - 内容与附件可以为空；
  - 其余校验不变：公海客户、商机客户一致、商机已结束拒绝。
- **草稿**：`draft()` 对 `source_inquiry_id` 不为空、状态为待解析或解析失败的询盘，从来源询盘的有效型号（按 `line_no`）生成 `DraftRowVO`：
  - 型号取 `actualModel` 有值时用它，否则用 `confirmedModel`；`originalModel` 同型号；
  - 照常调用 `priceHistoryService.match`。
  - 每次打开都从来源重新生成，不另存草稿，所以离开后再进来仍是预填好的。来源询盘之后加删型号，会反映到下一次打开。
- **入口**：`start-parse`、`retry-parse` 对这类询盘拒绝（「再下一单的询盘请直接确认型号」）；列表与详情对它只显示「确认型号」。
- **前端**：复用 `NewInquiryModal`，加 `reorderFrom`（来源询盘）。有它时：
  - 客户锁定；来源渠道、等级取来源询盘；紧急程度默认不紧急；
  - 商机下拉的默认值：来源询盘的商机在进行中列表里就选它，否则选最近一条进行中的，没有就不关联；
  - 选商机不带入需求摘要与附件，内容与附件变成选填；
  - 保存后直接跳确认页。
- **详情与列表**：`CustomerInquiryDetailVO`、列表 VO 加 `sourceInquiryId`、`sourceInquiryCode`。来源询盘被软删除时仍返回单号，`sourceInquiryId` 置空，页面不显示链接。列表的「来源单号」列用 `SourceNos mode="cell"`，默认收在列设置里。
- **规范同步**：`ui-design-patterns.md`「来源单号」里「询盘单没有来源单号」一句改为只有再下一单的询盘有。

不选「复制原询盘的型号行直接生成询价」：客户再买时型号、数量常有变化，而且不经确认页就绕开了历史价复用和待核实的流程。

### D3 改货代
- **接口**：新接口 `PUT /api/v1/logistics/outbounds/{id}/forwarder {forwarderId, reason}`，权限与「修改通知」相同（`sales:order:ship-notice`），按数据范围 `visible(id, true)` 校验。
- **提前说明**：`OutboundVO` 加 `forwarderLock`（不能改货代的原因，能改时为空），按下面第 2、3 步和结账检查算好；详情页「改货代」据此禁用并悬停写原因，不打开弹窗。结账检查用库存期间服务按快递单寄出日期判断。提交时事务里再校验一遍。
- **事务**（单个事务，READ_COMMITTED）：
  1. 确定改动范围：有 `pack_id` 时是整组（`lockGroup`），否则是单张，按 ID 顺序加锁。
  2. 逐张校验：
     - `source = 通知`；
     - 状态为 1、2、3；
     - `logistics_id` 为空，否则提示出运单号；
     - 新货代与当前不同；
     - `requireForwarder(new, customerId)`。
  3. 已交货代的：快递单上未删除的出库单集合必须等于改动范围，否则拒绝并列出多出来的单号。先锁快递单再锁出库单，与撤销交货代的顺序一致。
  4. 库存：已交货代的每张单先 `inventoryHooks.handoverUndone(...)`，再 `inventoryHooks.handedOver(..., newForwarderId, waybill.sentDate, lines)`。库存结账检查由过账自己做（`periods.requireOpen`）：交货代所在月份已结账时报错，整个事务回滚。
  5. 改出库单、合并打包组、快递单的 `forwarder_id`。写单据日志、操作日志，触发 `followupHooks.ordersChanged`。
- **不动**：国内快递运费、运费分摊（`freight.allocateDomestic` 按快递单摊，与货代无关）、报销。

库存复用「撤销交货代 + 交货代」两个现成钩子，而不是新写一个「货代仓之间调拨」。这两个钩子已经处理了预占、无货源补系统外入库和结账检查，行为也和用户手动撤销再交货代一模一样。代价是库存流水里显示为「撤销交货代」「交货代」两组，单据日志里有「改货代」说明原因。

不选「让仓库先撤销交货代、业务员改完再交」：要两个岗位来回，还要重填快递信息。

### D4 新建 PI 按型号搜索
只改前端 `NewPiModal`：
- **保留已勾**：维护 `seen: Map<quotationId, CandidateQuotation>`，每次加载候选报价单都并进去。已勾型号的合计、币种、重复检查和提交都按 `seen` 算，这样换搜索后不在当前结果里的已勾型号也不会丢。
- **搜到后的显示**：按型号搜时显示全部行，`QuotationLines` 行结构不变，只把型号里与关键词相同的文字用 `<mark>` 样式高亮（不给整行加底色，免得和勾选的浅底混淆）。新加载的报价单里，命中且可开的行默认勾上，已在勾选里的不重复处理。
- **全选**：沿用 `QuotationLines` 现有的「全选」（半选、排除已在其他 PI 与已成交的行），不另加按钮。
- **换客户**：`pickCustomer` 只在换客户时清空勾选和 `seen`，有已勾时先 `modal.confirm`。
- 后端不改。

### D5 水单手续费
- **数据**：`payment_receipt` 加两列：
  - `slip_fee DECIMAL(18,2) NULL COMMENT '水单手续费（仅水单），客户付款时被扣的钱'`
  - `slip_fee_currency VARCHAR(3) NOT NULL DEFAULT '' COMMENT '水单手续费币种（PI 币种或 CNY），没有手续费时为空'`

  这两列是业务员申报的参考值，不入账，所以不存本位币。入账的仍是到账记录的 `fee_diff`，它随到账汇率折人民币，口径不变。
- **上传水单**：`uploadSlip` 加 `fee` 参数。
  - 币种规则：PI 为外币、付款方式是微信或支付宝、且填了客户实付人民币时为 CNY，并须 < 客户实付人民币；否则为 PI 币种，并须 < 付款金额。
  - 金额 HALF_UP 保留 2 位。
  - `ReceiptVO`（水单）返回 `slipFee`、`slipFeeCurrency`。
- **登记到账**：`ConfirmReceiptRequest` 加 `feeAmount`（PI 币种）。
  - `doConfirm` 先算 `after = 剩余 − 到账金额`，再判断：`feeAmount` 有值时须 > 0、≤ 上限、≤ `after`，记入 `fee_diff`；没有值但 `feeDiff = true` 时按原逻辑记 `after`，兼容发版时还开着旧页面的用户。
  - 人民币收款同样可以填 PI 币种的手续费（与现有「抵扣后差额记为手续费」一致）。
  - 金额精度：两位小数，HALF_UP；`fee_diff` 折人民币沿用到账汇率，规则不变。
- **前端 `SlipModal`**：手续费输入框的前缀随币种变（CNY 或 PI 币种）；币种变化时清空手续费。
- **前端 `ConfirmReceiptModal`**：
  - 勾选框换成「手续费（选填）」输入框和「差额填为手续费」文字按钮；
  - 选中带手续费的水单时，按 spec 规则预填到账金额、手续费或实收人民币；
  - 水单下拉的文字加上手续费。

不另设「手续费币种可选」：手续费币种由客户实际付的钱决定，让人选反而会选错（用户已确认按推荐）。

### 迁移
一个迁移 `V1.5.87__feedback_1211.sql`：
- 给 `customer_inquiry` 加 `source_inquiry_id` 及索引；
- 给 `payment_receipt` 加 `slip_fee`、`slip_fee_currency`。

只加列，可回退：删掉这三列和索引即可，旧代码不读它们。

### 事务边界
- 改货代：出库单、合并打包组、快递单、库存流水在同一事务里，任何一步失败（结账、库存不足）都整体回滚。
- 再下一单：提交询盘与商机推进在同一事务里，与现有提交相同。
- 水单与登记到账：沿用现有事务。

## Risks / Trade-offs

- [库存模式下改货代时，原货代仓的货已被其他出库挪用，重做交货代会库存不足] → 整体回滚，提示库存不足，与交货代相同；无货源模式会自动补系统外入库。
- [`rmb-wallet-receipt`、`receipt-slip-preview-bu-accounts` 还没归档，也改了 `sales/payment-receipt`] → 本变更的「财务登记到账」以 rmb-wallet-receipt 的版本为底稿，没有改「上传付款水单」（改用新增「水单手续费」）。归档时先归档那两个，再归档本变更。
- [登记到账的勾选框换成金额输入，财务要适应] → 保留「差额填为手续费」一键填入，原来的用法一步不多。
- [再下一单的确认页每次从来源重新生成，来源询盘被改后预填随之变化] → 这是期望的行为：业务员要的是原询盘当前的型号。确认后就固定下来。
- [`customer-courier-pickup` 的出库 delta 改了「发货通知」] → 本变更只新增要求，不改它。

## Open Questions

- 生产里 5 笔「支付宝付美元 PI」的到账客户付的是美元还是人民币，用户还没答复。不影响本变更的实现，只影响要不要另外更正那几笔账、要不要建支付宝或微信的人民币收款账户。
