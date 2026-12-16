## ADDED Requirements

### Requirement: 新建品牌先查重
系统 SHALL 在新建品牌和修改品牌名称时与全部未删除品牌的名称和别名比较，品牌管理、待确认品牌、候选审核三个入口规则相同：
- 相同（只留字母、数字和汉字、忽略大小写后一致）的禁止保存，提示已有的品牌；
- 相似（互相包含且至少 4 个字符，或至少 5 个字符且拼写只差 1～2 个字母）的列出相似品牌和依据，默认使用已有品牌；填写区别说明（1～200 字）确认不是同一品牌后才能保存，说明记入操作日志。

修改品牌但名称没变时不检查。

#### Scenario: 只差符号的禁止新建
- **WHEN** 品牌库有 LS Electric，用户新建品牌「LS-Electric」
- **THEN** 系统拒绝，提示品牌库已有「LS Electric」；填了区别说明也拒绝

#### Scenario: 相似品牌未确认
- **WHEN** 品牌库有 Baumer，用户新建品牌「Bauer」，没有填区别说明
- **THEN** 系统拒绝并列出 Baumer（拼写接近）

#### Scenario: 确认不是同一品牌
- **WHEN** 用户填写「Bauer 是减速电机厂家」后再次保存
- **THEN** 系统新建 Bauer，操作日志记下说明

#### Scenario: 候选审核时新建相似品牌
- **WHEN** 审核人在候选审核里选「新建品牌」并填「Schneider Elec」，品牌库有 Schneider Electric
- **THEN** 没有确认不是同一品牌时不能通过建档，并可以一键改为设为 Schneider Electric 的别名

#### Scenario: 编辑老品牌的其他字段
- **WHEN** 品牌库已有相似的 Baumer 和 Bauer，用户只修改 Bauer 的简介
- **THEN** 正常保存，不要求确认
