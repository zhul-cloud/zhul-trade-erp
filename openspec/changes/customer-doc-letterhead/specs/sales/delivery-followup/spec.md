## MODIFIED Requirements

### Requirement: 导出客户清单
有「导出客户清单」按钮权限的业务员 SHALL 能把到货清单、发货清单导出为 PDF 和 Excel，两者内容一致，全部为英文，不出现单价、金额、成本、供应商等内部信息。页头按「单据模板」里该类清单的默认版本生成（见 document/document-template「客户清单模版」）：内置版本为清单名称（到货清单为 Order Status Report，发货清单为 Packing Details）、单号、日期、客户名称、PI 号、Prepared by（业务员姓名、邮箱、电话），不带公司抬头；租户上传的版本可以加上公司抬头与 Logo。型号分两列：Customer P/N（客户型号，没有时写真实型号）与 Model（真实型号）；数量列右对齐，表格末尾有合计行，页脚有页码。

到货清单分「Received at our warehouse」与「Partially received / Pending」两段，日期列为 Est. Ready（还没到齐的写给客户的日期或 TBC），表格后是照片区，每行 3 张，每组照片上方写序号与型号。发货清单有 Ship via、Tracking No.（还没出运时写 To be advised），逐箱表为 No. / Dimensions (cm) / Contents / G.W. (kg) / N.W. (kg) / Photo（没有箱照写 Photo not available），之后是按型号的 Item Summary（Ordered / This shipment / Shipped to date / Remaining）和整批合照。

每次导出 SHALL 留档：类型、订单、出库单、摘要（如「已到 8/12 个型号」「3 箱 · 86.50 kg」）、导出人、导出时间、当时的清单内容和 PDF、Excel 文件，在抽屉的「导出记录」里可以再次下载，订单操作日志记一条「导出到货清单」或「导出发货清单」。PDF 生成失败时提示原因，Excel 仍可导出并留档。

#### Scenario: 不出现价格
- **WHEN** 业务员导出订单 A 的到货清单
- **THEN** PDF 与 Excel 里只有型号、品牌、数量、日期和照片，没有单价、金额

#### Scenario: 再次下载
- **WHEN** 业务员在导出记录里点一周前的那份发货清单
- **THEN** 下载到的文件与一周前导出时相同，即使之后箱照有增减

#### Scenario: 带公司抬头导出
- **WHEN** 租户已把带公司抬头的发货清单 V2 设为默认，业务员导出发货清单
- **THEN** 文件顶部是公司抬头，Ship via、Tracking No. 等页头占位符填上本次出运信息
