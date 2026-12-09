## Context

见 proposal.md「Why」。现状：

- 业务附件统一存 `biz_attachment`（归属类型 + 归属 ID），由 `AttachmentService` 管格式与数量，由 `AttachmentOwnerScope.canSee` 按所属单据判断能否签发访问链接；单据附件类（`DOCUMENT_TYPES`）收图片、视频、PDF、Excel，每单 20 个。
- 前端 `DocFilesCard` 已在 20 多张单据上使用（备注 + 附件组 + 预览）。
- 三张单据的查看都按负责人的数据范围：`QuotationStore.visible`、PI 的 `store.visible`、询盘的 `getVisible`，都是 `dataScope.canSee(ownerId)`。
- 报价单、PI 的 `remark` 在版本表里（`quotation_version`、`pi_version`）并印在单据上；询盘的 `remark` 在 `customer_inquiry`（varchar 500，接口也按 500 校验；初稿误写 300，2026-12-09 实施时更正），只在系统内显示。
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
4. **可编辑**：报价单、PI 除已作废外都可改（发送后补客户签回件是主要场景）；询盘除历史迁移外都可改（`MigratedGuard`），已取消的询盘也可以改（取消后常要补记原因、存客户来信；用户 2026-12-09 确认）。改内部备注与挂附件只写对应字段与附件，不更新单据状态、版本或金额。
5. **接口**：沿用其他单据的形状——`PUT /{id}/internal-remark`（询盘为 `/{id}/remark`）、`POST /{id}/attachments`（附件 ID 列表）、`DELETE /{id}/attachments/{attachmentId}`；详情 VO 增加 `files`、`internalRemark`、`docEditable`。
   实施时的两处调整（2026-12-09）：
   - 三个接口只返回卡片内容 `DocNotesVO`（备注、附件、是否可编辑），不返回整张详情：报价单、PI 详情页有未保存的编辑草稿，整页重取会冲掉草稿；页面把返回合并进来即可。
   - 询盘的补充附件用 `POST /{id}/files`、`DELETE /{id}/files/{attachmentId}`：`/{id}/attachments/...` 已是原始附件（另一张表、另一套 ID）的访问链接，混用容易拿错 ID。
   - 询盘的「修改询盘」弹窗不再有备注（一个字段一个入口），修改接口不传备注时不写备注这一列、也不记备注的修改留痕：卡片保存备注是锁行写入，修改询盘不锁行，若把读到的旧值写回，会盖掉别人刚在卡片上保存的备注（复审 2026-12-09）。

## Risks / Trade-offs

- [报价单详情接口较重，补附件查询会多一次 SQL] → 只查一次 `owned(type, id)`，可接受。
- [用户误以为内部备注会印在单据上，或反过来] → 两处备注标签都写明给谁看；导出与 PDF 有测试断言不含内部备注。
- [询盘有两处附件，用户可能找不到原始附件] → 卡片只列补充附件，原始附件位置不变；卡片标题下不加说明文字，靠分区标题「原始附件」「备注与附件」区分。

## Migration Plan

- 迁移 V1.5.86 加两列（原计划 V1.5.81 已被占用），默认空串，旧数据不需要回填。
- 回退：执行 `sql/build/rollback/V1.5.86__quote_pi_internal_remark_rollback.sql`，删除 `quotation.internal_remark`、`proforma_invoice.internal_remark`；已上传的三类附件留在 `biz_attachment`，回退后不显示也不影响其他功能。
