# SEC-027 公司账号能改动平台内置字典项

## 结论 / 下一步

- 2026-12-13 已修复（用户「按你推荐的做」）：平台字典类型和平台字典项（`tenant_id = 0`）对公司账号只读，公司需要不同选项时新增本公司的项；公司设默认项不再取消平台项的默认。待合并、发版后验收。
- 现状：字典管理不在平台专属菜单里，公司账号可以进入；`dict_item` 在 `TenantTables` 里是 SHARED_WRITE，`DictItemServiceImpl.update / delete` 不区分 `tenant_id = 0` 的平台内置项。公司账号改名、停用、删除内置项，所有公司都会受影响。
- 生产目前只有 1 家公司（只读核对：`tenant` 1 行；`dict_item` 平台项 201 行、公司项 2 行），实际影响暂时小，定为 P3。
- 采用的做法：内置项对公司账号只读。没有选「公司改内置项时复制一份」，因为所有按字典取数的地方都是 `tenant_id IN (0, 当前公司)`，复制后同一编码会出现两条，要改全部读取方。

## 范围与负责人

| 字段 | 内容 |
| --- | --- |
| 负责人 / 协作者 | Ezio · Claude Code（会话 1a5ed417） |
| 关联 ID / 原专题 | SEC-027；发现于 BUS-114（OpenSpec `fee-type-dictionary`） |
| 目标与影响范围 | 所有字典（`dict_type` / `dict_item`）的平台内置项；不含公司自己新增的项 |
| 起点 commit / 工作分支 | `feat/fee-type-dictionary`（依赖 BUS-114 的字典保护代码）上拉 `fix/dict-platform-readonly`，#646 合并后变基到 develop |
| OpenSpec | 缺陷修复，走台账；同步修改了 `fee-type-dictionary` 规格与设计里「公司可以改内置项」的说法 |
| PR / 目标分支 | 未创建 |
| 合并证据 | 未合并 |
| 目标版本 / 环境 | 未定 |

## 实施与验证结果

- 后端 `DictItemServiceImpl.platformReadOnly`：当前是公司账号、数据是平台的（`tenant_id = 0`）即只读。字典项的修改、删除，字典类型的修改、删除、删除预检都拦下并说明原因；`clearOtherDefaults` 只取消本公司的默认项。列表 VO 带 `readOnly`。
- 前端字典管理页：只读的类型、字典项的「编辑」「删除」置灰并写明原因。
- 规格、设计、费用类型使用手册同步改为「内置项只有平台能改，公司新增本公司的项」。

| 命令 / 操作与证据 | 环境、commit / 版本 | 预期 | 实际 | 结论 |
| --- | --- | --- | --- | --- |
| `DictPlatformReadOnlyContractTest`（新增 2 个用例）、`FeeTypeDictionaryContractTest`、`PricingStrategyContractTest` | 本机 Maven 隔离库 | 公司改、删平台项和平台类型被拒；本公司项可改；只读标记正确；公司设默认不动平台默认 | 通过 | 通过 |
| 前端 `npm run lint`、`tsc`、`src/pages/system` Jest 94 个 | 本机 | 通过 | 通过 | 通过 |
| BrowserOS：本机公司账号（租户 1001）打开字典管理 → 销售费用类型 | 本机 | 平台项编辑、删除置灰并说明原因 | 「编辑：平台内置，只有平台能改…」置灰；更多菜单「删除」置灰同一原因 | 通过 |

## 合并、部署与逐 ID 验收

| ID | 修复 / 验收范围 | 部署与目标环境验收证据 | 验收人 / 日期 | 结论与剩余项 |
| --- | --- | --- | --- | --- |
| SEC-027 | 公司账号不能改动平台内置字典项 | 未部署 | — | 待处理 |

## 阻塞与下一步

- 合并、发版后验收。

## 事件记录

| 日期 / 作者 | 事件与证据 | 下一步 / 交接 |
| --- | --- | --- |
| 2026-12-13 / Ezio · Claude Code | 做 BUS-114 原型时读 `DictItemServiceImpl`、`EffectivePermissionResolver.PLATFORM_ONLY_PATHS`、`TenantTables` 发现；生产只读核对租户与字典项数量 | 向用户说明并等决定 |
| 2026-12-13 / Ezio · Claude Code | 用户「按你推荐的做」：实施内置项只读，测试与本机实测通过 | 提 PR |
