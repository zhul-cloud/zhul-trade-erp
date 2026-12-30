## ADDED Requirements

### Requirement: 今日待办显示主联系人
今日待办的每张客户卡片 SHALL 在国家后面显示客户的主联系人：「姓名（职位）」，没有职位时只显示姓名；客户没有填主联系人姓名时不显示这一项。主联系人取客户档案的主联系人，档案里换了主联系人后，刷新今日待办即显示新的。「我的」和团队视图都显示。

#### Scenario: 有姓名和职位
- **WHEN** 客户 ADORA 的主联系人为 Maria Lopez、职位 Purchasing Manager，今天有到期单据
- **THEN** 今日待办 ADORA 的卡片显示「西班牙 · Maria Lopez（Purchasing Manager）」

#### Scenario: 只有姓名
- **WHEN** 客户的主联系人只填了姓名 John
- **THEN** 卡片显示「John」，不带括号

#### Scenario: 没有主联系人
- **WHEN** 客户档案没有填主联系人姓名
- **THEN** 卡片不显示联系人这一项，其余内容不变
