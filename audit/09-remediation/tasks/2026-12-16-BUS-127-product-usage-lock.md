# BUS-127 被引用的商品不能删除、不能改品牌型号（保护没有生效）

## 结论 / 下一步

已修复，随 v1.92.0 于 2026-12-17 上线，同日用户验收通过，已关闭。引用次数改为按全部单据明细统计；候选审核建档不受锁定限制。用户于 2026-12-16 确认按此修复。

## 范围与负责人

| 字段 | 内容 |
| --- | --- |
| 负责人 / 协作者 | 烛龙开源 · Claude Code |
| 关联 ID / 原专题 | BUS-127；开发 OpenSpec `others-product-rebrand` 时发现 |
| 目标与影响范围 | 商品删除、修改品牌和原始型号；其他字段、停用、合并不变 |
| 起点 commit / 工作分支 | a40ad7b2；fix/product-usage-lock |
| OpenSpec | 按现有规格 `product/product`「被引用的商品不可删除，品牌与型号不可修改」修复缺陷，规格不变 |
| PR / 目标分支 | #692 → develop；发版 #693 → main |
| 合并证据 | develop 90c7a95a；main 6ec5903c；合回 develop 1616d313（#694） |
| 目标版本 / 环境 | v1.92.0 / 生产 |

## 实施与验证结果

根因：`ProductUsageChecker` 只定义了扩展点，没有任何模块实现，引用次数恒为 0。

修复：

1. 新增 `DocumentUsageChecker`：按 `DocumentProductTables` 登记的全部单据明细合计，复用 `ProductMergeService.references`，口径与商品合并检查一致。已删除的明细不算；商品各公司共用，所以各公司的引用都算。新单据在登记表里登记就会自动统计。
2. `ProductServiceImpl.update`：候选审核建档（`PlatformScopeGuard.inCandidateReview`）不受锁定限制。建档时先把商品标为已建档再写资料，所以不能按建档状态判断。

行为变化：有单据的商品立即不能删除、不能改品牌和型号。Others 商品仍可改到真实品牌，改完即锁定。型号录错时：正确型号已有商品的走「合并到其他商品」；没有的先新建正确型号，再合并过去。

| 命令 / 操作与证据 | 环境、commit / 版本 | 预期 | 实际 | 结论 |
| --- | --- | --- | --- | --- |
| `ProductMergeArchivedContractTest.referencedByDocuments_cannotDeleteOrChangeModel` | 本机测试库 | 3 处引用（含其他公司）时拒绝删除和改型号，型号不变的保存成功；引用删除后都可以 | 符合 | 通过 |
| `ProductMergeArchivedContractTest.othersProduct_changeBrand_mediaAndTasksFollow` | 本机测试库 | Others 商品改完品牌后再改被拒绝 | 符合 | 通过 |
| `ProductServiceImplTest.referencedProductCanChangeMpnInCandidateReview` | 本机 | 候选审核时可改型号 | 符合 | 通过 |
| 去掉候选审核的放行后重跑 | 本机 | 测试应失败 | 候选建档的 2 个契约测试和 1 个单元测试失败，已恢复 | 放行确实必要 |
| 后端全量测试 2331 个 | 本机 | 全部通过 | 2 个跳过；49 个（5 个类）因本机数据库连接数用满（上限 151）没能启动，单独重跑 49/49 通过 | 通过 |

未覆盖：只有库存、没有单据明细的商品（如期初库存）不算被引用，规格只约定了业务单据。

## 合并、部署与逐 ID 验收

| ID | 修复 / 验收范围 | 部署与目标环境验收证据 | 验收人 / 日期 | 结论与剩余项 |
| --- | --- | --- | --- | --- |
| BUS-127 | 有单据的商品不能删除、不能改品牌型号；候选审核正常 | v1.92.0，部署日志「全部服务健康」；用户在生产验收 | 用户 / 2026-12-17 | 通过，无剩余项 |

## 阻塞与下一步

无。
