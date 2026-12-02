# Design

## Context

- 一笔到账（`payment_receipt`）只有一个币种 `currency_code`，等于单据币种；`amount` 计入已到账，`exchange_rate`、`amount_cny`、`net_amount_cny` 是它的人民币。登记时 `PaymentReceiptServiceImpl.doConfirm` 要求收款账户币种等于单据币种。
- `ReceiptMoney.apply` 按币种决定汇率来源与结汇状态：人民币为 1、`SETTLE_NA`；外币为估算汇率、`SETTLE_NONE`，之后由 `FxSettlementService` 先进先出分摊、按新估算汇率重算 `OPEN`（未结汇、部分结汇）的到账。
- 订单成本（`OrderCostCalc`）按到账的 `amount_cny` 计收入，有 `SETTLE_NONE / PARTIAL` 的到账时标「收款还没结汇」。
- 收款账户 `tenant_bank_account` 已支持对私 · 支付宝 / 微信（`pay_channel` 2、3，币种默认人民币），见 `system/bank-account`；水单也存在 `payment_receipt`（`kind` 为水单）。

## Goals / Non-Goals

**Goals:**
- 人民币收款作为一种到账：仍按单据币种计入收款状态，人民币在登记时确定。
- 不动结汇、订单成本、收款状态的算法，只让它们正确地「跳过」或「接受」这类到账。

**Non-Goals:**
- 任意两种外币之间的收款（如欧元账户收美元 PI）。
- 平台收款、余额抵扣的跨币种。
- 汇兑损益单独记账：收入直接按实收人民币计，差异体现在毛利里。

## Decisions

### 1. 在原记录上加「收款币种、实收原币」两列，不拆成两条记录

`payment_receipt` 加 `received_currency varchar(3) NOT NULL DEFAULT ''`（空表示与 `currency_code` 相同）与 `received_amount decimal(18,2) NULL`（收款账户币种的实收金额）。人民币收款时：`currency_code` = 单据币种，`amount` = 抵扣金额，`received_currency` = CNY，`received_amount` = 实收人民币；`amount_cny = net_amount_cny = received_amount`，`exchange_rate = received_amount ÷ amount`（6 位 HALF_UP），`settle_status = SETTLE_NA`，新的汇率来源 `RATE_RMB = 6`（人民币收款折合）。

- 备选：记成一条人民币到账 + 一条「换汇」记录。收款状态、多收、代收都按单据币种累计，要改的地方多，否则会在每处都做折算，放弃。
- 现有所有按 `amount`（单据币种）与 `amount_cny` 的计算（收款状态、`cashRate`、多收折算、订单收入）不用改就是对的。

水单同样用这两列存「客户实付人民币」（`received_currency` = CNY）。

### 2. 收款账户的选择与校验

- 后端 `doConfirm`：账户币种等于单据币种照旧；单据为外币且账户为 CNY 时进入人民币收款分支，要求请求带 `receivedAmount`（>0），金额 `amount` 即抵扣金额；其他组合仍报「币种不同」。
- 平台收款（`platformReceipt` / `orderPlatformReceipt`）保持同币种校验，提示改为「平台收款只能用与单据同币种的账户」。
- 前端 `useBankOptions(currency)` 增加参数：外币单据时返回同币种账户 + CNY 账户两组；与 `receipt-slip-preview-bu-accounts` 的事业部过滤叠加（先按事业部，再按币种分组）。选中 CNY 账户时表单切换为「实收人民币 + 抵扣金额」，显示折合汇率。

### 3. 偏离提示由前端做，后端只做硬校验

5% 偏离只是提醒（可以确认保存；阈值用户 2026-12-02 确认），由前端用系统汇率接口计算并弹确认；后端只校验两个金额大于 0、账户币种合法。这样后端规则简单，测试也不依赖当日汇率。

### 4. 认领：人民币未认领到账在认领时改写

- 候选列表：外币单据额外列出 CNY 未认领到账，标「人民币」。
- 由认领的业务员填抵扣金额，财务可取消认领（用户 2026-12-02 确认）。认领请求带 `offsetAmount`：把原 `currency_code=CNY, amount=¥X` 改写为 `currency_code=单据币种, amount=offset, received_currency=CNY, received_amount=¥X`，汇率重算，`rate_source=RATE_RMB`。
- 取消认领：`received_currency` 为 CNY 的，恢复 `currency_code=CNY, amount=received_amount`，清空两列，汇率回到 1。写日志时记下原抵扣金额。
- 未认领的人民币到账本来就是 `SETTLE_NA`，认领前后都不参与结汇。

### 5. 结汇与订单成本

- `FxSettlementService` 只取 `OPEN`（未结汇、部分结汇）的到账，人民币收款是 `SETTLE_NA`，天然被排除；增加测试锁定这一点。
- `OrderCostCalc` 的「收款还没结汇」只看 `OPEN`，人民币收款不会触发。
- 收款单列表汇总的「未结汇」部分同理排除。

### 6. 精度

折合汇率 = 实收人民币 ÷ 抵扣金额，6 位 HALF_UP；`amount_cny`、`net_amount_cny` 直接等于实收人民币（两位，用户录入），不再由汇率反乘，避免 7.15 × 1000 之类的尾差。

## Risks / Trade-offs

- [业务员认领时填抵扣金额，可能填错汇率] → 偏离 5% 提示；认领与取消认领写日志；财务可取消认领。
- [人民币收款的「到账汇率」和结汇汇率混在同一列，统计平均汇率时可能被拉偏] → 列表标「人民币收款」，汇总的未结汇部分不含它；如需按渠道看，可用付款方式筛选。
- [旧前端（未刷新页面）仍按同币种过滤账户] → 只是选不到，不会写错数据。
- [代收款、多收按加权到账汇率折人民币，会用到人民币收款的折合汇率] → 这是实际收到的人民币，口径正确。

## Migration Plan

1. 迁移：`payment_receipt` 加 `received_currency`、`received_amount` 两列，旧数据默认值即「同币种」。可回退（删两列；回退前需确认没有人民币收款记录，否则这些记录会变成金额与人民币对不上的外币到账）。
2. 上线后由财务在「收款账户」新建支付宝、微信账户（对私，人民币），按事业部归属。
3. 回滚应用版本前先作废已登记的人民币收款，或保留新列只回滚代码（旧代码把它当作 `SETTLE_NA` 的外币到账，金额与人民币仍然正确）。

## Open Questions

- 支付宝、微信商家收款会扣手续费（约 0.6%）；目前按「实收人民币」录到账后的净额，暂不单列手续费。如果以后要统计这部分手续费，再加「渠道手续费」字段，不影响本次设计。
