## 1. 原型

- [x] 1.1 OpenPencil 画报价单、PI、询盘单详情的「备注与附件」卡位置与两种备注的标签：R55（`docs/03-产品原型/界面改造/UI-139第7批原型.op`，PNG 含深色）
- [ ] 1.2 原型交 UI 设计师角色评审、按对标检查表逐项通过后，交用户确认（确认后才开发页面）

## 2. 数据库与公共

- [ ] 2.1 迁移 V1.5.81：`quotation`、`proforma_invoice` 加 `internal_remark`，回退脚本放 `sql/build/rollback/`；验证：本机 Flyway 启动成功
- [ ] 2.2 `AttachmentService` 新增 `QUOTATION`、`PI`、`CUSTOMER_INQUIRY` 归属（单据附件类）；`AttachmentOwnerScope` 按三张单据负责人的数据范围判断；验证：`AttachmentOwnerScopeContractTest` 补三类可见与不可见用例

## 3. 报价单

- [ ] 3.1 详情返回附件、内部备注、可编辑；改内部备注、挂附件、删附件接口；作废后拒绝修改；验证：契约测试
- [ ] 3.2 文字报价、导出、预览、PDF 不含内部备注，版本复制与对比不涉及内部备注；验证：`QuotationDocumentServiceTest` 断言
- [ ] 3.3 详情页加 `DocFilesCard`，原备注标签统一为「备注（印在单据上）」，`DocFilesCard` 新增 `remarkHint`；验证：Jest 与本机 1366 实测

## 4. PI

- [ ] 4.1 详情返回附件、内部备注、可编辑；改内部备注、挂附件、删附件接口；作废后拒绝修改；验证：契约测试
- [ ] 4.2 导出、预览、PDF 不含内部备注；验证：测试断言
- [ ] 4.3 详情页加 `DocFilesCard`；验证：Jest 与本机 1366 实测

## 5. 询盘单

- [ ] 5.1 详情返回补充附件、可编辑；改备注、挂附件、删附件接口；历史迁移拒绝修改；补充附件不进解析与大小合计；验证：契约测试
- [ ] 5.2 详情页加 `DocFilesCard`（只列补充附件），备注从基本信息挪进卡片，「原始内容」卡不变；验证：Jest 与本机 1366 实测

## 6. 验证与文档

- [ ] 6.1 后端定向测试、前端 lint / lint:ui / tsc / Jest 通过，CI 全绿
- [ ] 6.2 独立审核者复审；BrowserOS 在 1366 下走查三张单据的上传、预览、删除、备注保存与只读态
- [ ] 6.3 更新使用手册里报价单、PI、询盘单详情的说明
