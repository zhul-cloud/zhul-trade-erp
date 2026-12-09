## Context

见 proposal.md「Why」。现状：

- 业务附件统一存 `biz_attachment`（归属类型 + 归属 ID），由 `AttachmentService` 管格式与数量，由 `AttachmentOwnerScope.canSee` 按所属单据判断能否签发访问链接；单据附件类（`DOCUMENT_TYPES`）收图片、视频、PDF、Excel，每单 20 个。
- 前端 `DocFilesCard` 已在 20 多张单据上使用（备注 + 附件组 + 预览）。
- 三张单据的查看都按负责人的数据范围：`QuotationStore.visible`、PI 的 `store.visible`、询盘的 `getVisible`，都是 `dataScope.canSee(ownerId)`。
- 报价单、PI 的 `remark` 在版本表里（`quotation_version`、`pi_version`）并印在单据上；询盘的 `remark` 在 `customer_inquiry`（varchar 300），只在系统内显示。
- 询盘的原始附件在独立的 `customer_inquiry_attachment` 表，供 AI 解析与「询盘大附件」2GB 合计。

## Goals / Non-Goals

**Goals**：三张单据接入公共的单据附件与备注卡，权限与详情一致。

**Non-Goals**：

- 不给这三张单据补操作日志（目前都没有 `DocLogs`，补日志另立变更）。
- 不迁移询盘原始附件，也不把补充附件接入 AI 解析。
- 不改报价、PI 的版本、导出模板。

## Decisions

1. **内部备注放在表头表，不放版本表。** 内部说明是对整笔生意的，跟着版本复制会在放弃版本、对比时出现无意义的差异。备选：放版本表随版本复制——否决，理由同上。
2. **询盘补充附件用 `biz_attachment` 的新归属 `CUSTOMER_INQUIRY`，不复用 `customer_inquiry_attachment`。** 后者的每一条都会被解析流程与大小合计读到；用 `kind=3` 区分需要改所有读取处，漏改一处就会被解析。备选：`kind=3`——否决。
3. **可见性直接复用三个 `visible` 口径**：`AttachmentOwnerScope` 新增三个分支，按单据 `owner_id` 判断数据范围，和详情页一致，不额外放开菜单级「看全部」。
4. **可编辑**：报价单、PI 除已作废外都可改（发送后补客户签回件是主要场景）；询盘除历史迁移外都可改（`MigratedGuard`）。改内部备注与挂附件只写对应字段与附件，不更新单据状态、版本或金额。
5. **接口**：沿用其他单据的形状——`PUT /{id}/internal-remark`（询盘为 `/{id}/remark`）、`POST /{id}/attachments`（附件 ID 列表）、`DELETE /{id}/attachments/{attachmentId}`；详情 VO 增加 `files`、`internalRemark`、`docEditable`。

## Risks / Trade-offs

- [报价单详情接口较重，补附件查询会多一次 SQL] → 只查一次 `owned(type, id)`，可接受。
- [用户误以为内部备注会印在单据上，或反过来] → 两处备注标签都写明给谁看；导出与 PDF 有测试断言不含内部备注。
- [询盘有两处附件，用户可能找不到原始附件] → 卡片只列补充附件，原始附件位置不变；卡片标题下不加说明文字，靠分区标题「原始附件」「备注与附件」区分。

## Migration Plan

- 迁移 V1.5.81 加两列，默认空串，旧数据不需要回填。
- 回退：删除 `quotation.internal_remark`、`proforma_invoice.internal_remark`；已上传的三类附件留在 `biz_attachment`，回退后不显示也不影响其他功能。
