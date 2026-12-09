## Context

- 现有 `ProductMergeService.merge` 只允许候选 → 已建档：
  - 按 `DocumentProductTables.ENTRIES` 把各单据明细的 `product_id` 改指向主商品；
  - 库存转到主商品（`InventoryMerge`），订货号补到主商品；
  - 原商品标 `ARCHIVE_MERGED` 并记 `merged_into_id`，写 `product_merge`。
- 商品是平台共享数据（`tenant_id = 0`），各公司单据都引用同一商品，所以合并 SQL 有意不带租户条件。
- 已建档商品有大量资料表，带 `product_id` 的有 50 多张。素材库 `media_item` 按「品牌 + 型号」（`asset_key`）归类，不按商品 ID。

## Goals / Non-Goals

**Goals：**
- 两个已建档商品能合成一个，单据和资料都到保留的商品上；
- 合并前看得清影响范围；
- 合并可追溯。

**Non-Goals：**
- 不做撤销（拆分）；
- 不做批量合并；
- 不做独立站旧网址跳转（目前没有重定向机制；两个都上线的先下架一个）。

## Decisions

### D1 资料表分三类处理，清单登记在代码里

新建 `ProductMasterTables`（与 `DocumentProductTables` 同样的做法）登记每张带 `product_id` 的资料表属于哪一类：

| 类别 | 处理 | 例子 |
|---|---|---|
| 多条 | 全部改指向主商品 | `product_media`、`product_document`、`product_faq`、`product_keyword`、`product_video_task` |
| 一份 | 主商品没有就改指向，有就原商品的保留不动（随原商品一起失效） | `product_seo`、`product_locale`、`product_logistics`、`product_customs`、`product_platform_content`、`product_reference_price`、`product_fact_task`、`product_content_task` |
| 按键合并 | 主商品没有的键补进去，冲突以主商品为准并记差异 | `product_specification`（按规格项） |

用一个契约测试检查：所有带 `product_id` 的表都要么在单据清单里，要么在资料清单里，要么写明排除理由。这样以后新加表不会漏。

### D2 素材库按品牌型号改归

- `media_item.asset_key / brand / model` 从原商品的品牌型号改为主商品的；
- 各公司的素材都改（商品是平台共享的，与现有合并改单据引用的做法一致）；
- 同一公司两边都有同一个文件的，不去重，保留两条。

### D3 发品任务与独立站

- 发品任务（`listing_task`）按「公司 + 平台」：只有原商品有的，改指向主商品；两边都有的，原商品的标「已关闭（商品已合并）」。
- 独立站商品（`website_product`）按站点处理：
  - 只有原商品在这个站点有的，转给主商品，网址不变；
  - 两边都有，但原商品的还没上线：关闭原商品的；
  - 两边都已上线：不能合并（D4）。

### D4 合并前检查是一个只读接口

`GET /products/{id}/merge-check?into={targetId}` 返回：
- 两边各类单据的引用条数（本公司按类型列出，其他公司合计条数）；
- 各类资料条数与处理方式；
- 会关闭的任务与页面；
- 不能合并的原因。

确认合并时后端重新检查一遍，不信前端。

### D5 权限：有商品管理权限都能合并

- 用户 2026-12-08 选定。
- 风险是误合并影响其他公司的单据，所以合并前检查要列清，并强制填合并原因；
- 合并记录可在商品档案查到操作人。

### D6 事务与加锁

- 按 ID 顺序锁两个商品（与现有一致）；
- 单据引用、库存、资料、素材、任务在一个事务里完成；
- 资料表多，单个商品数据量小，不分批。

## Risks / Trade-offs

- **误合并不能撤销**：检查页列清影响，填原因，日志可追。必要时由开发按合并记录手工拆回。
- **其他公司看到商品资料变化**：平台共享商品本来就是共用的，合并后统一到一份，符合预期。

## Migration Plan

- 迁移 V1.5.8x：`product_merge` 加 `merge_type tinyint(2) NOT NULL DEFAULT 1 COMMENT '合并类型（1-候选并入、2-已建档合并）'`、`master_moved json NULL COMMENT '资料搬移明细'`。
- 回退：删列，已合并的数据不还原。

## Open Questions

- 两个都在独立站上线时，以后是否要做旧网址跳转：本期先要求下架一个。
