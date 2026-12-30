# feedback-1223 验收台账

验收方式：自动化（后端集成测试、前端单测）、本机（BrowserOS 在独立测试库实测）、生产（业务人员上线后验收）。结论随进展更新。

| # | 验收点 | 方式 | 证据 | 结论 |
|---|---|---|---|---|
| 1 | 客户聊天、核对抽屉在 1366 宽下双方消息同屏，没有横向滚动条；长引用显示一行、点开看全文；500 字符链接自动换行 | 自动化、本机 | `chat.test.tsx`「引用可以点开看全文」；BrowserOS 实测列表 `scrollWidth` 等于 `clientWidth`，长引用 22 → 77 px | 通过 |
| 2 | 全站没有其他被单行文字撑宽的位置 | 本机 | 22 个主要页面在 1366 宽下扫描，除业务表格外没有横向滚动；再把单行省略的文字临时换成 320 字，被撑宽的只有状态标签、分段按钮、国家名、单号这类长度固定的内容，不用改 | 通过 |
| 3 | 平台收款的订单：默认原路退回，只禁用银行汇款并写原因，可转客户余额并提醒先核对平台（登记、申请、退货退款三处） | 自动化、本机 | `CustomerCreditContractTest#platformOrderRefund_noBankTransfer_canGoBackOrToCredit`、`AfterSalesContractTest#returnRefund_platformReceipt_noBank_canGoToCredit`；`RefundModal`、`after-sales/dialogs`、`returns/dialogs` 单测；BrowserOS 执行退款申请后客户余额增加 USD 18.50 | 通过 |
| 4 | 申请银行汇款之后才登记平台收款：执行时改为原路退回 | 自动化 | `RefundModal.test.tsx`「申请银行汇款之后又登记了平台收款」 | 通过 |
| 5 | 「客户收款信息」只在选银行汇款时显示和提交 | 本机 | 深色 1440 宽实测发现平台收款仍显示该框，已改 | 通过 |
| 6 | 余额提现时提醒来自平台退款且还能作废的退款单；线下收款、已用掉、已作废不提醒 | 自动化、本机 | `CustomerCreditContractTest#platformRefundReminder_ignoresOfflineReceipts` 等；`CreditModals.test.tsx`；BrowserOS 余额管理「转给客户」 | 通过 |
| 7 | 验收照片上限 = max(20, 型号数 × 6)，同型号只算一个，补传同一上限，不良品照片仍为 20 | 自动化、本机 | `ReceiptPhotoLimitTest`（1、3、4、8 个型号）、`ReceivingContractTest#receiptPhotoLimit_followsModelCount`；`modelTags.test.tsx`「上限」；BrowserOS 4 个型号显示 0 / 24，选 26 张只传 24 张，入库后详情 24 / 24 | 通过 |
| 8 | 型号标注默认全部、收起，每行带缩略图；改成部分后只提交改过的，不能清空 | 自动化、本机 | `modelTags.test.tsx`；BrowserOS 验收入库、采购登记发货、销售出库打包三处 | 通过 |
| 9 | 从报价单添加型号：按型号、报价单号搜索，分页，币种过滤，无货行不出现 | 自动化、本机 | `PiContractTest#candidateQuotationPage_searchCurrencyPaging`；BrowserOS 30 张报价单分 3 页，搜 lc1d2 命中 10 张，搜不到时可清除搜索 | 通过 |
| 10 | 翻页、换搜索词时已选保留，可移除，一次添加；已在 PI 中的不能选；有已选时关闭先确认，搜索与展开已选时按钮不跳动 | 自动化、本机 | `AddItemsModal.test.tsx`；BrowserOS 跨第 1、3 页各选 1 个，一次添加 2 个；1366 × 768 下展开已选分页仍可见 | 通过 |
| 11 | 深色、1440 × 900 下界面正常 | 本机 | BrowserOS 截图；UI 设计师角色评审 1 条必须改、6 条建议改、3 条可选均已处理 | 通过 |
| 12 | 业务人员在生产验收 | 生产 | 上线后 | 待验 |
