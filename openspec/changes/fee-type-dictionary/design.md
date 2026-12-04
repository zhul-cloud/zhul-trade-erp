# Design

## Context

- 动机见 proposal.md「Why」，行为见 `specs/master-data/fee-type/spec.md` 与 `specs/purchase/purchase-order/spec.md`。
- 四张费用表各存一份手填名称 `fee_name`，各自已有 `fee_type`：
  - `quotation_fee`、`proforma_invoice_fee`、`sales_order_fee`：1-普通费用、2-代收款；
  - `purchase_order_fee`：1-费用、2-优惠。
- 客户单据（报价单、PI、商业发票，后者经 `DocGroupService`）直接输出 `fee_name`。
- 字典已有先例：费用单类别用字典 `expense_category`，单据只存 `item_code`。
  - 内置项由迁移插入，`tenant_id = 0`，公司可加自己的项；
  - `dict_item` 自带 `item_name_en`（英文名）和 `item_value`。
- 2026-12-04 生产统计（只读）：
  - 销售侧普通费用名只有两类：运费类 197 行、银行手续费类 163 行（含大小写和写法差异）；
  - 采购侧 37 行。

## Goals / Non-Goals

**Goals:**
- 费用行带上稳定的类型编码，以后的统计、报表可以直接按编码汇总。
- 已开出的客户单据重新导出时文字完全不变。
- 复用字典管理，不新建维护页面。

**Non-Goals:**
- 不做新的费用统计报表。
- 不改代收款的计算、转余额规则。
- 不改费用单（`finance/expense`）的「费用类别」字典。那是公司运营支出的分类，和单据费用行不是一回事，两个字典分开。

## Decisions

### 1. 表结构：加类型编码和中文名，保留 `fee_name` 作对客名称

四张费用表都加：
- `fee_code varchar(32) NOT NULL DEFAULT ''`：字典项编码；空表示没有类型，即代收款行或回填前。
- `fee_label varchar(32) NOT NULL DEFAULT ''`：中文名快照。

`fee_name` 的含义：
- 销售侧：对客名称，导出照旧读它，所以历史单据重印不变。
- 采购侧：继续存显示名称，和 `fee_label` 相同。保留它是为了兼容现有读取方。

为什么存快照，不在显示时按编码查字典：字典项会被改名或停用，单据上的名称应停在保存当时。费用单类别只存编码，是因为它不出现在对外单据上，这里的情况不同。

备选：只加 `fee_code`、显示时实时查字典。缺点是改名会改写历史单据，被否决。

### 2. 两个字典：`sales_fee_type`、`purchase_fee_type`

- 内置项由迁移以 `tenant_id = 0` 插入，编码固定：
  - 销售：`SHIPPING`、`BANK_CHARGE`、`OTHER`；
  - 采购：`SHIPPING`、`CARD_FEE`、`OTHER_FEE`、`SUPPLIER_DISCOUNT`、`CARD_DISCOUNT`、`OTHER_DISCOUNT`。
- 采购项的方向存 `item_value`：`1` 为费用，`2` 为优惠，和 `purchase_order_fee.fee_type` 取值一致。保存费用行时，后端按所选项的方向写 `fee_type`，前端不再提交方向。
- 「其他」类编码（`OTHER`、`OTHER_FEE`、`OTHER_DISCOUNT`）由代码识别：需要手填名称，且不能停用。

备选：一个字典里用前缀区分销售和采购。被否决，因为两边的字段含义不同（销售要英文名，采购要方向），合在一起反而要写更多判断。

### 3. 保存与校验放在后端统一的一处

新增 `FeeTypeResolver`（`modules/system` 下）：
- 输入字典类型、编码，以及「其他」类时手填的中文名、对客名称；
- 输出 `fee_code`、`fee_label`、`fee_name`，采购侧还输出 `fee_type`；
- 编码不存在或已停用时抛业务异常。

四处保存逻辑都调用它：报价单、PI、销售订单（创建、费用订单、修改订单费用）、采购订单。

复制场景（开 PI、转订单、出新版本、复制报价单）直接复制三个字段，不再经过字典。这样即使源单据的类型后来被停用，也能照样复制。

### 4. 历史回填放在 Flyway 迁移里，用 SQL 一次完成

规则见 spec「历史费用行归类」。销售侧对 `fee_type = 1` 的行：
- `LOWER(TRIM(fee_name))` 含 `shipping` 或等于 `dhl` 的，归 `SHIPPING`；
- 含 `bank` 的，归 `BANK_CHARGE`；
- 其余归 `OTHER`。

回填时：
- `fee_label` 为对应中文名；`OTHER` 取原名称，截到 32 字。
- 不改 `fee_name`、金额，也不动其他表。
- 采购侧同理，并带上原 `fee_type` 一起判断。

迁移可以重复执行：只更新 `fee_code = ''` 的行。

### 5. 前端

- 费用行的「名称」输入框改为「类型」下拉加「对客名称」：
  - 选了类型就带出英文名，可以改；
  - 选「其他」时显示中文名输入框。
- 采购订单去掉「费用 / 优惠」单选，下拉按方向分两组。
- 详情和列表显示 `fee_label`；为空时退回 `fee_name`，用于代收款和异常数据。
- 字典管理页给这两个字典显示「英文名」列。英文名字段已有，确认这一列可编辑。

## Risks / Trade-offs

- [风险] 归类规则误判，比如运费类名称里不含 shipping。
  → 生产 2026-12-04 的数据已全部按规则核过：销售侧只有 DHL 一个特例，已写进规则。上线前在生产只读跑一遍归类结果的统计，和迁移后的计数对照。
- [风险] 前端以后可能有旧接口调用方只传 `feeName`。
  → 后端兼容一个版本：没传编码时，销售侧按回填规则推断类型，采购侧按原 `fee_type` 归「其他费用 / 其他优惠」，并记 WARN 日志。下一个版本再改成必填。
- [取舍] `fee_label` 是快照，字典改名不回写历史单据。这是有意的：历史单据要稳定。统计按编码汇总，不受改名影响。

## Migration Plan

1. 迁移 `V1.5.76__fee_type_dictionary.sql`（版本号以合并时为准）：
   - 四表加两列；
   - 插入两个字典及内置项；
   - 回填历史行。
   - 能否回退：可以。回退脚本删两列和两个字典，`fee_name` 从没改过，数据不丢。脚本放在 `sql/build/rollback/`。
2. 后端、前端随同一版本发布。接口新增字段，旧字段保留。
3. 发版前在生产只读统计各类型的行数，发版后再统计一次，两次一致即可。

## Open Questions

- 内置销售费用是否再加「保险费 / Insurance」「包装费 / Packing Charge」。现有数据里没有，先不加，公司需要时可在字典里自己加，不影响方案。
