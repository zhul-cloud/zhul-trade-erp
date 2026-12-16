## ADDED Requirements

### Requirement: 并入时确认品牌写法
候选的品牌没有认出（含 AI 认不出、记为 Others 的）、且有品牌原文时，系统 SHALL 要求审核人在并入已有商品前回答该原文是不是目标品牌的另一种写法，不预选答案。选「是」时把原文加为目标品牌的别名，与并入在同一事务内完成；选「不是」时只并入、不加别名。目标品牌是 Others、候选品牌已认出或没有品牌原文时不询问。

#### Scenario: 同一品牌的另一种写法
- **WHEN** 候选「LS INDUSTRIAL SYSTEMS / SV004iG5A-4」并入 LS Electric 的 SV004iG5A-4，审核人选「是」
- **THEN** 候选并入，「LS INDUSTRIAL SYSTEMS」成为 LS Electric 的别名，两种写法的素材归为一个型号

#### Scenario: 候选品牌填错
- **WHEN** 候选「SEW Eurodrive / ROD426102430B10-1A」并入 Heidenhain 的商品，审核人选「不是」
- **THEN** 候选并入，Heidenhain 不增加别名

#### Scenario: 没有回答
- **WHEN** 品牌没认出的候选提交并入，没有回答是不是同一品牌
- **THEN** 系统拒绝，候选保持待审核

#### Scenario: AI 记为 Others 的候选
- **WHEN** 候选的品牌被 AI 记为 Others、原文是「LS INDUSTRIAL SYSTEMS」，审核人把它并入 LS Electric 的商品
- **THEN** 同样要回答是不是同一品牌
