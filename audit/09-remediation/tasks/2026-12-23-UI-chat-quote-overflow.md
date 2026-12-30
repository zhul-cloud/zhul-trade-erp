# UI-153 客户聊天、核对抽屉被长引用撑宽，要左右拖动才能看全

## 结论 / 下一步

已修复并在本机实测，随 `feat/feedback-1223` 的 PR 合入 develop。下一步：上线后业务人员在生产验收。

## 根因与改法

消息列表是没写列宽的 `display: grid`，引用用单行省略，列宽被最长的一条引用撑开，省略不生效，整块出现横向滚动条。

- 列表加 `gridTemplateColumns: 'minmax(0, 1fr)'`；引用显示一行，点开看全文；长链接用 `overflowWrap: 'anywhere'` 换行。
- 规则写入 `.claude/context/ui-design-patterns.md`。

## 同类扫描

1366 宽下打开 22 个主要页面，除业务表格外没有横向滚动。再把单行省略的文字临时换成 320 字，被撑宽的只有状态标签、分段按钮、国家名、单号这类长度固定的内容，没有用户录入的文字，不用改。

## 验证

验收点与证据见 [`openspec/changes/archive/2026-12-30-feedback-1223/acceptance.md`](../../../openspec/changes/archive/2026-12-30-feedback-1223/acceptance.md) 第 1、2 行。
