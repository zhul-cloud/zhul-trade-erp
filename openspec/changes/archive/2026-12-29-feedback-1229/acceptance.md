# feedback-1229 验收台账

验收方式：自动化（后端集成测试、前端单测）、本机（BrowserOS 在独立测试库实测）、生产（业务人员上线后验收）。结论随进展更新。
`Shortage` = `ShortageRefundContractTest`，`PoCancel` = `PoCancelUnshippedContractTest`，`Courier` = `OutboundShippingContractTest`。

## 缺货退款只算一次

| # | 验收点 | 方式 | 证据 | 结论 |
|---|---|---|---|---|
| 1 | 按 SO20261204002 的金额：部分取消抵扣已有退款、补登并抵扣余额 295 后，合计 1,325.33、已到账、没有待处理多收；列表、详情、应收、成本、经营统计一致 | 自动化、本机 | `Shortage#refundedShortage_offsetsPartialCancel_thenCreditSettlesOrder`；本机：按生产金额造数走完五步：合计 1,325.33、已到账、应收与待处理多收为空；毛利由 −5,189.79 变为 2,844.81（测试数据只含这张采购单的成本）；列表、详情、工作台排行同为收入 8,554.81。余额按先进先出取用，折算与设计初稿不同，已更正 design.md | 通过 |
| 2 | 退款大于、小于减少的金额，多张退款；只抵减少的金额，差额留作普通退款或待处理多收 | 自动化 | `Shortage#refundLargerSmallerAndSeveral_onlyDecreaseIsOffset_voidGoesBackToOverpaid` | 通过 |
| 3 | 退款单作废后回到待处理多收；作废的、别的订单的、已抵完的不能选 | 自动化 | 同上；`#manualOrder_offsetsOnOrder` | 通过 |
| 4 | 有手续费差额的订单抵扣后仍为已到账 | 自动化 | `Shortage#feeDiffOrder_staysPaidAfterOffset` | 通过 |
| 5 | 上月退款本月抵扣：退款月份不再计退款，收入在订单月份扣 | 自动化 | `Shortage#refundInPreviousMonth_reportMovesToOrderMonth` | 通过 |
| 6 | 两人同时提交只抵一次、只取消一次 | 自动化 | `Shortage#concurrentPartialCancel_refundOffsetOnce` | 通过 |
| 7 | 只有一张少发退款时默认勾选；取消勾选时提醒可能重复退款 | 自动化、本机 | `partialCancel.test.tsx`；本机：默认勾选；取消勾选后提醒并显示多出 1,370.00 | 通过 |

## 退款申请取消型号

| # | 验收点 | 方式 | 证据 | 结论 |
|---|---|---|---|---|
| 8 | 少发、取消类退款必须选还发不发；金额按折扣默认带出，改过的不被覆盖 | 自动化、本机 | `after-sales/dialogs.test.tsx`；`Shortage#request_cancelsModelsOnExecute_andReexecuteAfterVoidOnlyOffsets`；本机：选「少发」出现必选项，填数量后金额自动带出 450.00 | 通过 |
| 9 | 财务执行时退款、取消、抵扣同时生效；执行前已出库整笔不生效；改小金额差额进待处理多收 | 自动化、本机 | 同上；本机：执行弹窗写明取消 6GK7343-1EX30 × 1；执行后合计 600.00、已到账、毛利 930.00，部分取消记录写明抵扣 | 通过 |
| 10 | 退款单作废后重新执行不重复取消；多收已被处理的不能再执行，处理了一部分的只能退剩下的；同时登记两次退款只成功一次 | 自动化 | 同上；`#reexecute_refusedAfterOverpaidProcessed`、`#reexecute_limitedToOverpaidLeft`、`#concurrentDirectRefund_onlyOnce` | 通过 |
| 11 | 驳回不影响订单；额外补偿、只退钱仍是普通退款 | 自动化 | `#request_withExtraCompensation_andKeepItems` | 通过 |
| 12 | 没有销售订单权限不能选型号并写明原因；财务不受订单负责人范围限制 | 自动化 | `#request_withoutOrderPermission_andExecutorOutOfScope` | 通过 |

## PI 转成的订单抵扣客户余额

| # | 验收点 | 方式 | 证据 | 结论 |
|---|---|---|---|---|
| 13 | 不超过未付与余额；作废、取消订单释放；PI 自己的收款不受影响 | 自动化、本机 | `#piOrderCredit_voidAndCancelRelease_piOwnCreditUntouched`；本机：订单详情抵扣 USD 295.00 后由部分到账变为已到账，生成余额抵扣收款记录 | 通过 |
| 14 | 不同币种、不同事业部的余额不能用；别的租户的订单操作不了 | 自动化 | `#piOrderCredit_otherCurrencyOrUnit_notUsable`、`#otherTenantOrder_notReachable` | 通过 |

## 采购单取消未发货的型号

| # | 验收点 | 方式 | 证据 | 结论 |
|---|---|---|---|---|
| 15 | 只能取消未发的数量；应付减少、已付超出成为供应商欠款并标待退款；订单不再要的不回采购需求 | 自动化、本机 | `PoCancel#shortageAfterOthersShipped_reducesPayable_refundExpected_notBackToPool`；本机：PO 合计 13,630.00 → 5,630.00，应付欠款 8,000.00 标待退款；登记供应商退款后归零 | 通过 |
| 16 | 订单还要的回到采购需求；优惠大于剩余货款时拒绝 | 自动化 | `#orderStillNeedsModel_backToPool_andDiscountGuard` | 通过 |
| 17 | 员工垫付不标待退款；开票金额按比例减、已开票的不变 | 自动化 | `#employeeAdvance_notMarkedRefundExpected`、`#invoiceCost_followsRemainingGoods`、`#invoiceAmount_scaledUnlessInvoiced`；`cancelUnshipped.test.tsx` | 通过 |
| 18 | 同时登记发货与取消，同一数量只有一方成功；少发待处理的不能取消；过时页面不能保存 | 自动化 | `#concurrentShipAndCancel_onlyOneTakesTheQuantity`、`#pendingShort_handledInDiscrepancy`、`#savingStalePage_refused` | 通过 |

## 修改国内快递

| # | 验收点 | 方式 | 证据 | 结论 |
|---|---|---|---|---|
| 19 | 同一票的出库单一起更新，运费重新分摊，操作日志完整 | 自动化、本机 | `Courier#courierEdit_sharedWaybill_reallocates_dateFollowsStock_locks`；`editCourier.test.tsx`；本机：运费 80 → 120、改单号，订单成本 5,710 → 5,750，操作日志写明前后值 | 通过 |
| 20 | 已报销锁运费与垫付人，已结账锁寄出日期，并写明原因；不能晚于今天和出运日期 | 自动化 | 同上；`#courierEdit_afterShipped_dateNotAfterShippedDate` | 通过 |
| 21 | 没有打包权限、别的租户不能改 | 自动化 | 同上 | 通过 |

## 列表与工作台

| # | 验收点 | 方式 | 证据 | 结论 |
|---|---|---|---|---|
| 22 | 工作台「超期未到货」打开已筛选的发货跟踪，数量一致；今天到货、直发货代的口径正确 | 自动化、本机 | `PoCancel#overdueArrivalFilter_matchesWorkbench_andUnpaidMetric`；`overdue.test.tsx`；本机：工作台 1 张，点进去筛出同一张 | 通过 |
| 23 | 资金显示应付未付，在应收未收后面，金额与应付列表合计一致 | 自动化、本机 | 同上；本机：三张卡 1366 宽名称完整显示，应付未付 5,200.00，点进去只列未付清 1 张；重置后地址参数清掉 | 通过 |
| 24 | 完整单号、客户编码在「我的」里也能查到并说明；不超出数据范围 | 自动化、本机 | `ListScope/index.test.tsx`；本机：「我的」里查别人负责的 PO20261229002 能查到并提示「按单号查找，已包含全部」；部分编号仍只查自己的 | 通过 |
| 25 | 客户管理：主要联系人在客户编码前面，宽度加倍 | 本机 | 1920 宽一行排完；1366 宽一行 5 格，建档状态排到第二行（状态类筛选按规范保持可见） | 通过 |

## 一并处理

| # | 验收点 | 方式 | 证据 | 结论 |
|---|---|---|---|---|
| 26 | 列表日期列完整日期不折行（13 处，含采购订单、资金、结汇、月结、应收、运费账单、砍价统计、供应商往来） | 自动化、本机 | lint:ui 新规则 `date-width` 全站 0 处；`lint-ui.test.js`；本机 1366 宽：采购订单逾期未发、发货跟踪、应付等 7 个列表没有横向滚动，日期一行显示 | 通过 |

## 独立审核

| 审核 | 结论 |
|---|---|
| 后端 | 三轮。第三轮确认没有重复退款、重复抵扣、死锁、跨租户问题；修复：累计取消超过 127 个后采购单不能保存（包装类型比较）、只有订单菜单的人补抵余额后不能作废。均补自动化测试 |
| 前端与界面 | 三轮。第三轮修复：多收已处理完的退款申请没有提示驳回、折价或退货冲减过应付时弹窗欠款偏少、连续勾选退款时预览失败与勾选不一致、没开票却写「已开票」、弹窗开着时重新取数清掉已填快递信息、收款工作台没写缺货退款、四个列表迟到响应覆盖新结果；工作台「应付未付」图标改为前端已有的 |

## 生产验收

2026-12-29 随 v1.110.0 上线，同日用户确认生产验收通过。

- SO20261204002 已按 design.md「上线后数据处理」做完第 1～4 步：已出运、已到账、毛利 ¥732.34。第 5 步登记供应商退款等财务提供金额、日期、收款账户和截图。
- PR20261217001 按现有流程：采购在采购退货单登记退款结果，收款账户选对私卡。
