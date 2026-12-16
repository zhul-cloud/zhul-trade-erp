## Context

新建品牌最终都走 `BrandServiceImpl.create`（品牌管理、`PendingBrandServiceImpl.createBrand`、候选审核 `resolveBrand` 的 NEW），新建品类只有 `CategoryServiceImpl.create`。相近规则已有 `BrandSuggest`，用于待确认品牌和候选审核的提示，但提示可以被忽略，后端不拦。

## Goals / Non-Goals

- Goal：所有入口同一套规则，后端拦截，不只靠页面提示
- Goal：真正的新品牌仍能新建（Bauer 与 Baumer 只差一个字母，是两家公司）
- Non-Goal：合并已有的重复品牌、品类；靠 AI 判断是不是同一家

## Decisions

### 1. 相同禁止，相似确认

「相同」= 只留字母、数字、汉字并忽略大小写后一致（`BrandSuggest.alnum`）。只有符号的名称（去掉后为空）退回按原文比较。

「相似」沿用 `BrandSuggest` 现有规则：互相包含（≥4 个字符）或拼写只差 1～2 个字母（≥5 个字符）。返回全部命中的品牌（最多 5 个，拼写接近在前），不只第一个。

不采用「相似也禁止」：会建不了 Bauer 这类真正的新品牌，用户只能乱改名字绕过，数据更差。

### 2. 确认方式

请求带 `distinctReason`（1～200 字）表示已确认不是同一个。相似且没带时后端返回 `BRAND_SIMILAR` / `CATEGORY_SIMILAR`，`detail.similar` 列出命中项。相同的带了也拒绝。说明写进操作日志；不加表字段。

### 3. 修改名称

名称（品类还有上级）没变时不查，避免老数据一编辑就被拦。变了才按新建的规则查，排除自己。别名沿用现有「不能与其他品牌重复」，比较改为与「相同」同一口径。

### 4. 品类

按同一上级比较（一级品类之间互相比较）；不同上级下允许同名，如各大类都有「附件」。中文名、英文名分别比较。相似：拼写规则与品牌相同；中文名按互相包含（≥3 个字）。停用的也算已有，提示「已停用，可以启用」；已删除的不算。

### 5. 并入时确认别名

候选品牌没认出（`brand_id` 为空，或 AI 认不出记为 Others）且有品牌原文时，并入请求必须带 `brandAlias`：`true` 把原文加为目标品牌的别名，`false` 不加。没带时返回 `CANDIDATE_BRAND_CONFIRM_REQUIRED`。不给默认选项：SEW Eurodrive / ROD426 并入 Heidenhain 是候选填错品牌，自动加别名会把以后的 SEW 都认成 Heidenhain。

目标品牌是 Others 时不问、不加。建档时发现同型号改为并入的，品牌已在审核里选定（设为别名、新建或已有），不再问。

加别名与并入在同一本地事务内；别名与其他品牌冲突时整体失败。并发新建由现有品牌名唯一键兜底，只差符号的并发新建概率很低，不另加锁。

### 6. 查重接口

`GET /product/brands/similar?name=&excludeId=`、`GET /product/categories/similar?nameZh=&name=&parentId=&excludeId=`，返回 `{ same, similar[] }`，每项含名称、依据、商品数；品类的依据写明是中文名还是英文名，页面把提示放在对应的输入框下面。另加 `POST /product/brands/{id}/aliases`（品牌编辑权限），新增品牌时可以直接设为已有品牌的别名。品牌接口对有品牌新增权限或候选审核权限的账号开放，品类接口对有品类新增权限的账号开放。输入停 300ms 后查，保存时后端再查一次。

租户审核候选时，命中的品牌不在本公司行业内的，「相同」仍拒绝并显示品牌名；「相似」不列出。

## Risks / Trade-offs

- 相似规则会多提示 → 只需勾选并写一句说明
- LS Electric 与 LS INDUSTRIAL SYSTEMS 这种字面差很远的查不出来 → 靠第 5 点在并入时人工确认
- 已有的重复品牌要另外清理
