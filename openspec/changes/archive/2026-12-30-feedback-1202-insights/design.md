# Design

## Context

- 看板组件接口 `GET /workbench/widgets/{key}` 只取当前用户数据范围，没有事业部参数；老板组件取数时传的是全公司（如 `report.year(year, null)`）。经营统计、利润统计、销售统计已经支持事业部，并由 `BusinessUnitService.statsUnit` 在服务端判定可选范围。
- 销售统计里 PI 的「待付款」= 已发出、没付清、没关闭，包含已转订单但只收了定金的 PI。
- 询盘型号备注（openspec item-remark）只在系统内显示；PI 行已有 `remark` 字段和 `${item.remark}` 占位符，从报价单开 PI 时写成空；报价行、订单行没有给客户看的备注；CI 渲染没有填 `item.remark`。
- 订单详情「订单毛利」在采购、运费还没结算时按估算成本计算（`OrderCostService`）。

## Goals / Non-Goals

**Goals:**
- 老板看板的全部组件按事业部取数，可选范围与统计页一致；
- 「每日下单」复用订单毛利的现有口径，不另算一套；
- 行备注从报价单到 PI、订单、CI 一路带下去，和内部型号备注分开；
- 销售统计给出「还能跟进的 PI」金额。

**Non-Goals:**
- 业务负责人、业务员等其他看板不加事业部切换（它们本来按团队或本人范围）；
- 不改订单毛利的估算算法；
- 不自动改各公司已上传的导出模版（`${item.remark}` 由管理员自己加）；
- 不改 PI 的「过期未收款」等其他卡片口径。

## Decisions

1. **事业部参数走组件接口**：`GET /workbench/widgets/{key}?businessUnitId=` 增加可选参数，由框架统一调 `statsUnit` 判定后传给组件（`WorkbenchWidget.load(Integer businessUnitId)`，参数已校验，为空表示不限事业部；默认转调无参 `load()`，不区分事业部的组件不用改）。组件里能按事业部过滤的传下去，不能的在返回数据里标 `scope: "company"`，前端显示「全公司口径」。不在每个组件里各自判权限。备选：每个组件读请求参数——判权分散，容易漏，不选。
2. **切换只放老板看板**：其他看板的范围来自数据权限，加切换会和团队范围打架。切换的选择存 localStorage（按用户），只是显示偏好。
3. **每日下单的毛利**：按订单逐张调用 `OrderCostService.of(orders)`（销售统计已在用的批量方法），合计 `profit`；30 天最多几百张单，批量取够用。
4. **待转订单**：`status` 不是「已转订单」「已关闭」「已作废」的已发送 PI。和「待付款」口径不同，前端列名、工作台漏斗不再出现「待付款」；需要看已转订单的欠款时去应收。
5. **报价行备注的数据**：
   - `quotation_item` 新增 `customer_note varchar(200) NOT NULL DEFAULT ''`；
   - 生成报价单时行备注为空；编辑页接口返回推荐回价（`sourcing_quote.recommended = 1`）的 `note` 与询盘型号备注作参考，前端「带入」填进行备注（截到 200 字）；
   - PI 开单时 `pi_item.remark` 取 `quotation_item.customer_note`（原来写空）；
   - `sales_order_item` 新增 `customer_note varchar(300) NOT NULL DEFAULT ''`（PI 行备注 `proforma_invoice_item.remark` 上限 300，订单行与之相同，转单时不截断），PI 转订单时取 PI 行备注；原 `remark` 仍只用于内部型号备注；
   - CI 渲染 `item.remark` 取订单行 `customer_note`。
   迁移只新增列，可回退（删列即可）。
6. **报价单版本**：行备注是行内容，和单价、货期一样进版本快照与版本对比。

## Risks / Trade-offs

- **采购备注可能含内部信息**：店铺名、「闲鱼」「拆机」等内部说法不能出现在客户单据上。用户 2026-12-02 定为只作参考、点一下才带入，不自动填；代价是业务员每行多点一下。
- **「待付款」消失**：习惯看「待付款」的人会找不到，发版说明里写明改到「待转订单」，已转订单的欠款在应收管理看。
- **事业部切换后数字对不上全公司合计**：没有事业部归属的数据不按事业部过滤，各事业部相加可能不等于全公司；靠「全公司口径」标注说明。
