# 12-08 反馈第一批：资金账户删除与编号、付款默认按事业部、采购单备注、素材打包下载、欠款文案

## 结论 / 下一步

六项已随 v1.75.0 上线（PR #626，发版 #630），用户 2026-12-08 生产验收通过，BUS-120~123、UI-143、UI-144 已关闭。同批第 1、2、4 条走 OpenSpec（#627–#629），同版上线并验收后归档。

## 范围与负责人

| 字段 | 内容 |
| --- | --- |
| 负责人 / 协作者 | 烛龙开源 · Claude Code |
| 关联 ID / 原专题 | 用户 2026-12-08 九条反馈的第 3、5、6、7、8、9 条 |
| 目标与影响范围 | ③采购订单表头无备注字段；⑤应付列表「欠款」被读成我方欠供应商（PO20261205007 已付 8850、优惠后应付 8450，供应商应退 400，数据正确）；⑥素材下载选中逐个触发浏览器下载，被拦后只下到一张；⑦资金账户只能停用不能删除；⑧付款默认账户不分事业部，兴业（国际站）与招行（制造网）无法各设私对私银行卡默认；⑨资金账户列表无系统编号 |
| 起点 commit / 工作分支 | 095de571 / fix/1208-feedback-batch1 |
| OpenSpec | ⑧改 fund-accounts 的 D3（付款默认按事业部），在该变更内补设计；其余为缺陷修复 |
| PR / 目标分支 | 未创建 |
| 合并证据 | 未合并 |
| 目标版本 / 环境 | 待定 |

## 实施与验证结果

- BUS-123 付款默认按事业部：`BankAccountServiceImpl.requireNoConflict` 付款场景按事业部判重叠（全部事业部只作兜底），`payDefault(scenario, unitId)` 指定事业部优先；应付 VO 新增 `businessUnitId`（`PayableQueryService.fillUnits`：采购订单对应的销售订单同属一个事业部时填）；前端 `payDefault`、`supplierPayAccounts` 带事业部，费用单、结汇单、登记付款、批量付款传入。fund-accounts 的 design D3 与 spec「默认账户」同步修改。
- BUS-122 资金账户删除：`DELETE /api/v1/system/bank-accounts/{id}`，查 12 处单据与流水引用和期初，未用过的标 status=2（迁移 V1.5.82 只改注释），子表清掉；列表「更多」里删除。
- UI-144 资金账户列表首列「账户编号」。
- BUS-121 素材打包：抽出 `media/support/MediaZip`（发品任务原有打包逻辑），新增 `POST /api/v1/media/zip`；素材抽屉「下载选中」「整型号下载」多于一个时打 zip。前端 `utils/saveZip` 共用。
- BUS-120 采购订单表头备注：迁移 V1.5.83 加 `purchase_order.remark`，`PUT /purchase-orders/{id}/remark`，详情页用备注卡片，改动记操作记录；已取消的只读。
- UI-143 应付「欠款」改「供应商欠」（列表、登记付款、退款）；采购订单「添加费用或优惠」拆成「添加费用」「添加优惠」两个入口。

| 命令 / 操作与证据 | 环境、commit / 版本 | 预期 | 实际 | 结论 |
| --- | --- | --- | --- | --- |
| `mvn test -Dtest=BankAccountContractTest`（新增 payDefault_perBusinessUnit、delete_onlyUnusedAccounts） | 本机隔离库 | 通过 | 8/8 通过 | 通过 |
| `mvn test` ListingTaskContractTest（新增 mediaLibrary_selectedZip_packsAllSelected）、PurchaseContractTest（新增 headerRemark_savedAndLogged）、PayableContractTest（应付带事业部） | 本机隔离库 | 通过 | 全部通过 | 通过：Listing 6、Purchase 22、Payable 24、TenantIsolation 8 全部通过 |
| 前端 `npm run lint`、相关 jest 51 个套件 | 本机 | 通过 | lint 0 错误，177 个用例通过 | 通过 |

## 合并、部署与逐 ID 验收

未开始。

## 阻塞与下一步

开发、测试、提 PR。

## 事件记录

| 日期 / 作者 | 事件与证据 | 下一步 / 交接 |
| --- | --- | --- |
| 2026-12-08 / Claude Code | 调查完成：生产只读核对 PO20261205007 / AP20261205008（应付 8450、已付 8850） | 开发 |
