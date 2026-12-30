# feedback-1211 验收台账

验收方式：自动化（后端集成测试、前端单测）、本机（BrowserOS 实测）、生产（业务人员上线后验收）。结论随进展更新。

| # | 验收点 | 方式 | 证据 | 结论 |
|---|---|---|---|---|
| 1 | 今日待办客户卡片显示主联系人「姓名（职位）」，只有姓名不带括号，没有姓名不显示 | 自动化 | `FollowupApiContractTest#today_showsPrimaryContact`；`TodayList.test.tsx`「主联系人」 | 通过 |
| 2 | 确认过型号的询盘（5–10）能再下一单，待解析等状态不能；客户须一致、来源须有型号 | 自动化 | `InquiryReorderContractTest#reorder_rejectsUnconfirmedOtherCustomerAndEmptySources`；`reorder.test.ts` | 通过 |
| 3 | 再下一单确认页预填来源型号（真实型号优先、顺序与数量不变），确认后记为手动录入；不能 AI 解析 | 自动化 | `InquiryReorderContractTest#reorder_prefillsSourceModels_confirmsAsManual_andShowsSourceNo` | 通过 |
| 4 | 详情、列表返回来源单号；来源删除后只显示单号 | 自动化 | 同上 | 通过 |
| 5 | 再下一单默认商机：原商机在进行中选它，否则选最近一条进行中的，没有不关联 | 自动化 | `reorder.test.ts`「来源询盘的商机…」 | 通过（关联已结束商机的拒绝沿用现有 `onInquiryCreated`，未单独加用例） |
| 6 | 改货代：待打包、已打包、已交货代都能改；同货代、空原因拒绝 | 自动化 | `OutboundShippingContractTest#changeForwarder_pendingPackedHanded_stockFollows_shipmentLocks` | 通过 |
| 7 | 已交货代改货代：库存调到新货代仓且仍预占，快递单寄往货代跟着改，单据日志记原因 | 自动化 | 同上（`stockOf` 4/4 → 新货代、原货代 0/0；库存一致性检查通过） | 通过 |
| 8 | 合并打包组整组改，组的货代跟着改；其他客户的指定货代拒绝 | 自动化 | `OutboundShippingContractTest#changeForwarder_groupTogether_otherCustomersForwarder_sharedWaybillAndClosedMonth` | 通过 |
| 9 | 不能改的三种情况（出运单、快递上有其他单、交货代月份已结账）在详情返回原因，提交时同样拒绝 | 自动化 | 同上两条用例 | 通过 |
| 10 | 改货代弹窗：货代下拉分组、当前货代置灰；已交货代、合并组的说明 | 自动化 | `changeForwarder.test.tsx` | 通过 |
| 11 | 新建 PI 按型号搜：命中文字高亮，命中可开行默认勾、同型号只勾最新一张，已勾的保留 | 自动化 | `newPiSelectAll.test.tsx`「按型号搜索的默认勾选」 | 通过 |
| 12 | 新建 PI 连续搜两个型号保留已勾、换客户先确认 | 本机 | BrowserOS 1366 宽：搜 E3Z 显示整张报价单、命中文字高亮、已在 PI 中的不默认勾；勾 6ES7313 后搜 1756-PB72，提示「另有 1 个已选型号不在当前结果中」，底部「已选 2 个型号 USD 882.90」 | 通过（换客户确认框本机只有一个客户命中，未实测，逻辑见 4.1 代码） |
| 13 | 水单手续费币种跟着客户实付的钱；不能大于付款金额 / 客户实付人民币 | 自动化 | `SlipFeeContractTest#slipFee_currencyFollowsWhatCustomerPaid_andLimits`；`slipFee.test.ts` | 通过 |
| 14 | 登记到账手续费金额计入差额：定金部分到账、尾款结清；超上限、超剩余拒绝；旧勾选仍可用 | 自动化 | `SlipFeeContractTest` 其余两条；`confirmReceipt.test.tsx` | 通过 |
| 15 | 按水单带出：同币种到账金额 = 水单 − 手续费；人民币收款实收人民币扣手续费 | 自动化 | `slipFee.test.ts` | 通过 |
| 16 | 五条主流程在浏览器里走通（浅色、深色抽查） | 本机 | BrowserOS：今日待办显示「John Acme（Purchasing Manager）」；再下一单从弹窗到确认页（预填 3 行、改数量显示「原询盘 20」、无原文时不显示原始内容卡）到生成询价任务、详情来源单号可点；改货代置灰提示出运单原因，已打包单改成新货代并写日志（测后已还原本机数据）；深色抽查再下一单弹窗 | 部分通过：水单与登记到账的手续费本机没有待收款 PI，未做浏览器实测，由 `confirmReceipt.test.tsx`（渲染真实弹窗）与 `SlipFeeContractTest` 覆盖 |
| 17 | 业务人员在生产验收 | 生产 | 上线后 | 待验 |
