# Design

## Context

工作台按角色的模板显示看板组件（`system/workbench`）。内置「仓库」「拍摄」角色的模板是「通用」，通用模板里的商机统计、过期未收款 PI 需要销售页面权限，所以这两个角色的工作台是空的（2026-12-03 角色抽查，UI-134 记录）。

仓库各页面已有待办数量接口：采购入库 `GET /warehouse/receipts/counts`（待收货）、销售出库 `counts`（待打包 `pending`、待交快递 `packed`）、退货入库 `counts`（待入库 `pending`、待处理 `received`）、实拍任务 `counts`（待拍摄 `pending`）。

## Goals / Non-Goals

**Goals**

- 仓库、拍摄人员打开工作台就看到今天要做的事和数量，点一下进对应列表。
- 看清最近一个月收货、发货的节奏。

**Non-Goals**

- 不放到货差异（采购员处理）、库存金额、库龄等管理类指标（仓库负责人看板以后另议）。
- 不改通用模板，不改公司自建角色的模板设置。

## Decisions

1. **新模板而不是往通用模板里加组件。** 通用模板给没有岗位看板的角色用，加仓库组件会让其他通用角色（如普通员工）看到不相干的卡片。新模板「仓库」职级 3，与业务员、采购员同级。
2. **「仓库待办」一个组件、按项判权。** 照「我的采购」的做法：组件需要任一仓库页面权限（采购入库、销售出库、退货入库、实拍任务）即显示，返回的数字只包含用户有菜单权限的项，前端只渲染返回的项。拍摄角色因此只看到待拍摄。
3. **数量复用各页面的 counts 服务**，不另写统计，保证与列表状态下拉上的数量一致。
4. **两个柱图组件分开判权**：近 30 天入库要采购入库菜单，近 30 天出库要销售出库菜单。
   - 入库：`purchase_receipt.received_date` 在近 30 天、状态为已入库（不含已冲销），排除发货单带直发货代（`supplier_shipment.direct_forwarder_id` 不为空，货代代收、没进仓库，同「待收货」的 `countInTransit`），按日期汇总 `purchase_receipt_item.received_qty`。
   - 出库：`outbound_order.packed_at` 在近 30 天、来源为发货通知（`source = 1`，同销售出库列表；直发货代的出库单不经过仓库）、状态为已打包或已交货代（不含待打包、已撤回），按日期汇总 `outbound_order_item.quantity`。
   - 日期按北京时间；没有数据的日子补 0，前端照「近 30 天回价」画柱，标合计。
5. **点击去向**：待收货 → 采购入库（待收货）；待打包、待交快递 → 销售出库对应状态；退货待入库、待处理 → 退货入库对应状态；待拍摄 → 实拍任务（待拍摄）。各列表已支持状态参数的直接用；不支持的在列表补读取地址参数。
6. **迁移**：新增 `workbench_template` 记录 `warehouse`；`role` 表内置（`is_built_in = 1`）的 `ROLE_WH`、`ROLE_SHOOTER` 的 `workbench_template` 改为 `warehouse`。回退：删除模板记录、两个角色改回 `general`。

## Risks / Trade-offs

- 内置角色对各公司只读（角色管理「内置角色由平台维护，不能修改」），只有平台账号能改模板。迁移只改模板仍为 `general` 的内置仓库、拍摄角色，平台改过的不动。
- 柱图按件数，不按单数：仓库关心工作量，件数更接近；单数可在列表里看。
- 性能：`purchase_receipt.received_date`、`outbound_order.packed_at` 没有索引，每次按租户扫本租户单据再取明细。现在的数据量没问题；量大以后加 `(tenant_id, received_date)`、`(tenant_id, packed_at)` 索引或改一条 `GROUP BY`（独立审核建议，暂缓）。
