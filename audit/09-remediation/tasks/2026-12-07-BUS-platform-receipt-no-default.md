# BUS-118 平台收款没有默认账户时，起算日前也被拦截

## 结论 / 下一步

已修复，待用户确认后经 hotfix/1.74.1 上线。上线前生产登记阿里信保、中国制造网平台收款都会被拦（12-07 上线后到发现时还没有人登记过）。上线后在生产登记一笔平台收款验收；租户 1000 的账户整理（1000 改阿里巴巴平台账户并设阿里信保默认）另行确认执行。

## 范围与负责人

| 字段 | 内容 |
| --- | --- |
| 负责人 / 协作者 | Claude Code（会话 585f3870） |
| 关联 ID / 原专题 | BUS-118；相关 BUS-115（平台收款记到平台账户）；OpenSpec `fund-accounts` D3、D8 |
| 目标与影响范围 | 平台收款（`POST /pi/{id}/platform-receipts` 等）不选账户时按默认账户入账；找不到默认账户时，只有在资金起算日之后才拦截，起算日前或未设起算日照旧不挂账户 |
| 起点 commit / 工作分支 | main `v1.74.0`；分支 `hotfix/1.74.1` |
| OpenSpec | 属于 `fund-accounts` 的实现缺陷，规格（D8）本身正确，不改规格 |
| PR / 目标分支 | 待创建：`hotfix/1.74.1` → `main` |
| 合并证据 | 未合并 |
| 目标版本 / 环境 | v1.74.1，生产 |

## 实施与验证结果

根因：`PaymentReceiptServiceImpl` 平台收款在没有指定账户时取 `receiveDefault`，取不到就抛错，没有判断资金起算日。生产只有「银行转账」的默认账户、没有平台账户，所以所有平台收款都会失败。

改法：取不到默认账户时用 `FundLedger.active(收款日期)` 判断，起算日之后才拦截；否则账户为空照常保存（与 v1.73.0 一致）。

| 命令 / 操作与证据 | 环境、commit / 版本 | 预期 | 实际 | 结论 |
| --- | --- | --- | --- | --- |
| `ReceiptManagementContractTest.platformReceipt_noDefaultAccount_savedWithoutAccountUntilStartDate` | 本机测试库，hotfix/1.74.1 | 未设起算日时保存成功、账户为空；设起算日后拦截 | 符合 | 通过 |
| `ReceiptManagementContractTest`、`FundLedgerContractTest`、`RmbWalletReceiptContractTest`、`BusinessUnitContractTest` | 同上 | 原有用例不变 | 21 个用例全部通过 | 通过 |
| 生产只读查询：近三个月阿里信保收款 112 笔（阿里国际站事业部 107、制造网事业部 5），上线后 0 笔、后端日志无拦截记录 | 生产 v1.74.0 | — | — | 影响尚未发生 |

## 合并、部署与逐 ID 验收

未执行。
