# document/document-template Specification

## Purpose
单据模板管理让报价单、PI、CI、PL 与文字报价这几类对外单据统一维护：每类单据按版本保存模版、指定一个默认版本，所有业务员导出时用的都是同一套格式，改版也有记录可追溯。

## Requirements

### Requirement: 单据模板类型与版本
系统 SHALL 内置七类单据模板：报价单（Quotation）、形式发票（PI）、商业发票（CI）、装箱单（PL）、文字报价、到货清单（Order Status Report）、发货清单（Packing Details）。除文字报价外都上传 xlsx 文件（不超过 5 MB，按文件头校验类型），文字报价直接编辑文本（不超过 2000 字）。每类可以有多个版本，每个版本记录版本号（同类内自增，从 V1 开始）、版本说明（必填，不超过 200 字）、上传人与上传时间、状态（启用 / 停用）。版本内容保存后不能修改，需要调整时上传新版本。需要「单据模板」管理权限。

#### Scenario: 上传新版本
- **WHEN** 管理员为「报价单」上传新的 xlsx 并填写说明「更换公司新地址」
- **THEN** 生成报价单 V2，状态启用，原 V1 不变

#### Scenario: 文件类型不对
- **WHEN** 上传的文件扩展名是 xlsx 但实际是 PDF
- **THEN** 系统拒绝并提示「模版文件需要是 Excel（xlsx）」

### Requirement: 占位符约定与校验
系统 SHALL 约定 xlsx 模版用 `${字段}` 占位符：表头类字段（如 `${quotation.no}`、`${quotation.date}`、`${customer.name}`、`${quotation.currency}`、`${quotation.total}`）可放在任意单元格；明细行用 `${item.字段}`（如 `${item.no}`、`${item.model}`、`${item.brand}`、`${item.condition}`、`${item.leadTime}`、`${item.warranty}`、`${item.qty}`、`${item.unitPrice}`、`${item.amount}`），所在行即明细模版行，导出时按实际行数复制，引用明细区域的合计公式随之扩展；费用行用 `${fee.no}`（接着型号行的序号）、`${fee.name}`、`${fee.amount}`（PI 另有 `${fee.remark}`，整单折扣作为一行负数费用输出）。整格只有一个数字类占位符时写成数字单元格，不残留占位符原文。PI 模版另有：买方 `${buyer.name}`、`${buyer.address}`、`${buyer.taxId}`、`${buyer.contact}`、`${buyer.phone}`、`${buyer.email}`；收货人 `${consignee.name}`、`${consignee.address}`、`${consignee.contact}`、`${consignee.phone}`；PI 信息 `${pi.no}`、`${pi.date}`、`${pi.deliveryTime}`、`${pi.paymentTerm}`、`${pi.incoterm}`、`${pi.portOfShipment}`、`${pi.remark}`、`${pi.currency}`、`${pi.total}`、`${pi.discount}`；卖方 `${seller.name}`、`${seller.email}`；收款账户 `${bank.name}`、`${bank.accountName}`、`${bank.accountNo}`、`${bank.swift}`、`${bank.country}`、`${bank.address}`、`${bank.bankCode}`、`${bank.branchCode}`；明细行另有 `${item.hsCode}`、`${item.origin}`、`${item.remark}`。文字报价模版用同样的占位符，明细用 `{{#items}} … {{/items}}` 包围的块逐行重复。上传时系统 SHALL 校验：不认识的占位符、报价单模版缺少明细行占位符，都拒绝保存并列出问题所在的单元格或行号；PI 模版同样校验（缺少明细行同样拒绝），CI、PL 模版按「CI 与 PL 模版占位符」校验（缺少明细行同样拒绝）。系统提供每类单据的「占位符说明」与可下载的示例模版。

#### Scenario: 未知占位符
- **WHEN** 上传的报价单模版 C4 单元格写了 `${quotation.numbr}`
- **THEN** 系统拒绝保存并提示「C4：不认识的占位符 ${quotation.numbr}」

#### Scenario: 缺少明细行
- **WHEN** 上传的报价单模版中没有任何 `${item.…}` 占位符
- **THEN** 系统提示「没有找到明细行：请在型号行写上 ${item.model} 等占位符」，不保存

#### Scenario: PI 模版占位符
- **WHEN** 管理员上传的 PI 模版买方单元格写了 `${buyer.name}`、银行单元格写了 `${bank.accountNo}`、型号行写了 `${item.hsCode}`
- **THEN** 校验通过，导出 PI 时这些单元格分别填入买方名称、所选收款账户账号与 HS 编码

### Requirement: 默认版本
每类单据 SHALL 有且仅有一个默认版本，所有业务员导出该类单据时一律使用默认版本，不能自选其他版本。管理员可以把任一启用的版本设为默认（二次确认，写操作日志）；默认版本不能停用，要先把别的版本设为默认。某类单据还没有任何版本时，导出提示「还没有可用的报价单模版，请联系管理员上传」。可以用指定版本对一张示例数据「预览导出」，便于设为默认前检查效果。

#### Scenario: 切换默认版本
- **WHEN** 管理员把报价单 V2 设为默认并确认
- **THEN** 之后所有业务员导出的报价单都使用 V2，操作日志记录由 V1 改为 V2

#### Scenario: 停用默认版本
- **WHEN** 管理员尝试停用当前默认的 V2
- **THEN** 系统提示「这是当前默认版本，请先把其他版本设为默认」，状态不变

### Requirement: 按租户维护与初始模版
单据模板 SHALL 按租户隔离：每个租户维护自己的模版与默认版本，互不可见。新租户开通时，七类单据各自带一个通用的 V1 示例模版并设为默认（报价单、PI、CI、PL、文字报价的示例不含任何公司抬头、Logo，抬头处是「YOUR COMPANY NAME」之类的普通文字；到货清单、发货清单的示例就是不带公司抬头的标准版式，没有占位文字），租户管理员可以随时上传本公司版本替换。公司抬头、Logo、地址、公章与签名图片直接写在本公司上传的模版里，不由系统字段填充；收款银行信息由系统「收款账户」通过 `${bank.…}` 填充。七类单据都已实现生成与导出（CI、PL 在出运单上生成，到货清单、发货清单在交付跟进里生成）。

#### Scenario: 新租户的初始模版
- **WHEN** 新租户的管理员第一次打开「单据模板」
- **THEN** 看到七类单据各有一个默认的 V1 示例模版，CI、PL 的示例模版含出运所需的占位符

#### Scenario: 租户隔离
- **WHEN** 租户甲把报价单 V3 设为默认
- **THEN** 租户乙的报价单默认版本不受影响，也看不到租户甲的模版

### Requirement: 客户型号占位符

报价单、文字报价与 PI 模版的明细行 SHALL 支持占位符 `${item.customerModel}`：该行型号与客户型号（询盘确认的型号）忽略大小写、空格与符号后不同时输出客户型号，相同或没有来源询盘时输出空。CI、PL 模版不支持该占位符，上传时按未知占位符拒绝。初始模版不变，需要显示客户型号的租户自行在模版里加上。

#### Scenario: 型号已更正

- **GIVEN** 报价单模版明细行 B 列为 `${item.model}`，C 列（表头「Your Ref.」）为 `${item.customerModel}`
- **WHEN** 导出型号 LC2D18B7C、客户型号 LC2D18B7 的报价单
- **THEN** 该行 B 列输出 LC2D18B7C，C 列输出 LC2D18B7

#### Scenario: 型号没有更正

- **WHEN** 导出型号与客户型号都是 6ES7214-1AG40-0XB0 的行
- **THEN** `${item.customerModel}` 输出为空

#### Scenario: CI 模版不支持

- **WHEN** 上传的 CI 模版 B12 写了 `${item.customerModel}`
- **THEN** 系统拒绝保存并提示「B12：不认识的占位符 ${item.customerModel}」

### Requirement: 客户清单模版
到货清单、发货清单的模版 SHALL 只定义页头：第一个工作表里有且只有一个 `${list.body}`，放在 A 列；它上面的行是页头，由租户自由排版（公司抬头、Logo 等图片、合并单元格、标题文字），可用占位符 `${doc.ref}`（到货清单为订单号，发货清单为出库单号）、`${doc.date}`、`${customer.name}`、`${pi.no}`、`${seller.name}`、`${seller.email}`、`${seller.phone}`；发货清单另有 `${ship.via}`、`${ship.trackingNo}`、`${ship.date}`（还没出运时为 To be advised）。导出时系统填好页头占位符，删掉 `${list.body}` 所在行及以下的内容，从这一行开始写清单正文（汇总行、表格、照片、脚注）。正文用 A–H 八列，列宽与打印设置（A4 纵向、适合页宽、页脚页码）由系统设定，模版里设的这几列列宽会被覆盖。上传时 SHALL 校验：没有 `${list.body}`、有多个、不在 A 列、不认识的占位符（到货清单用 `${ship.…}` 也算），都拒绝保存并列出单元格。

#### Scenario: 加上公司抬头
- **WHEN** 管理员在到货清单示例模版的标题上方插入三行，放上 Logo 和公司名、地址，上传为 V2 并设为默认
- **THEN** 业务员之后导出的到货清单顶部是公司抬头，下面的表格、照片与原来一致

#### Scenario: 缺少正文位置
- **WHEN** 上传的发货清单模版里没有 `${list.body}`
- **THEN** 系统拒绝并提示「缺少 ${list.body}：在 A 列标出正文从哪一行开始」

#### Scenario: 到货清单不能用出运字段
- **WHEN** 上传的到货清单模版里有 `${ship.trackingNo}`
- **THEN** 系统按不认识的占位符拒绝，并列出所在单元格

### Requirement: 行备注占位符
报价单、文字报价、PI、CI 模版的明细行 SHALL 都可以使用 `${item.remark}`，输出该行给客户看的备注（报价单、PI 取行备注，CI 取订单行的客户备注）。上传校验认这个占位符；各类单据的「占位符说明」与示例模版写明它的含义。已有模版不受影响，要显示行备注需在模版里加上这一列。

#### Scenario: 报价单模版加行备注
- **WHEN** 管理员上传的报价单模版型号行写了 `${item.remark}`
- **THEN** 校验通过，导出报价单时这一列填入各行备注
