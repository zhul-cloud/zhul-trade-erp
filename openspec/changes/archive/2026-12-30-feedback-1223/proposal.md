# Proposal

## Why

2026-12-23 业务反馈 7 条，本变更做其中 4 条：不改业务流程、可以先上线的。另外 3 条（公海客户认领、报价后补传实物图、询盘自动确认）在 `feedback-1223-flow`。

- 客户在阿里平台付的款，售后退款只能选「原路退回平台」。客户愿意把钱留着抵下一单时，没有办法记成客户余额。
- 验收照片固定最多 20 个（含视频），型号多的发货单不够传；照片默认就标了全部型号，但每个文件都铺开所有型号的勾选框，看起来像要逐个勾。
- PI 详情「从报价单添加型号」一次列出该客户的全部报价单，没有搜索和分页。生产上报价最多的客户有 802 张报价单、1911 行型号。
- 核对 WhatsApp 聊天时，消息里只要引用了一段长文字，整个列表就被撑宽，我方的消息跑到屏幕外，要拖横向滚动条。已保存的 1546 条消息里有 206 条引用超过 60 字。

待定点用户已按推荐确认（2026-12-23）。

## What Changes

- **平台收款可以转客户余额**：订单有平台收款时，售后退款、退款申请、退货退款的去向可以选「原路退回平台」（仍是默认）或「转客户余额」，银行汇款仍不能选。客户之后又要退现金时，先作废转余额的退款单再原路退回；财务做余额提现时提醒这笔余额来自平台收款，不拦截。
- **验收照片上限随型号数增加**：验收照片与视频合计最多「型号数 × 6」个，不足 20 个时按 20 个。上传区显示已传数和上限。不良品照片仍为 20 个。
- **型号标注默认收起**：每个文件显示一行「全部型号」，点「修改」才展开勾选。默认标注全部型号的规则不变。
- **从报价单添加型号支持搜索和分页**：按型号或报价单号搜索，按报价单分页，翻页或换搜索词时保留已勾选的型号。
- **聊天核对页双方同屏**：消息列表不超过可用宽度，长引用用省略号截断，点开可看全文；客户详情的聊天记录同样处理。

不改：多收的处理方式；默认标注全部型号的规则；新建 PI 弹窗。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `finance/customer-refund`：「登记退款单」中有平台收款时允许转客户余额。
- `finance/refund-request`：「提出退款申请」中有平台收款时允许建议转客户余额。
- `finance/customer-credit`：新增余额提现时提醒平台来源。
- `warehouse/purchase-receipt`：新增验收照片数量上限、型号标注的显示方式。
- `system/file-attachment`：「业务附件」中采购入库单的数量上限改为随型号数计算。
- `sales/proforma-invoice`：新增从报价单添加型号的搜索与分页。
- `crm/chat-record`：新增聊天内容不超出可视宽度。

## Impact

- 数据库：无迁移。`.env`：无新增。
- 后端：`CustomerRefundService`、`RefundRequestService`、`CustomerCreditService`；`AttachmentService` 数量上限、`ReceiptService`；PI 候选报价单新增分页接口。
- 前端：`finance/refunds/RefundModal`、`sales/after-sales/dialogs`、`sales/returns/dialogs`、`finance/credits/CreditModals`；`warehouse/components` 的 `ModelTags`（采购发货单、销售出库共用，一起变）、`warehouse/receipts`；`sales/pi/dialogs`；`customer/chat`。
- 财务影响：平台收款的订单转余额时冲减订单收入，不产生资金流水，平台手续费不退。
