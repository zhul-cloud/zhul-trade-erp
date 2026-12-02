-- 每日下单（openspec feedback-1202-insights）：老板、业务负责人两个内置模板加「每日下单」整行组件。
-- 老板放在主角卡与经营概览之后、资金之前；业务负责人放在团队业绩之后。
-- 每个组件占几栏、属于哪个高度档由前端注册表 layout.ts 决定，size 仍表示整行或半行。
-- 回退：把 widgets 改回 V1.5.63（老板）、V1.5.65（业务负责人）的内容即可，不涉及其他数据。

UPDATE `workbench_template`
SET `widgets` = '[{"key":"revenue-trend","size":"half"},{"key":"biz-overview","size":"half"},{"key":"daily-orders","size":"full"},{"key":"cash","size":"half"},{"key":"risk-alerts","size":"half"},{"key":"sales-funnel","size":"half"},{"key":"rankings","size":"half"},{"key":"sales-compare","size":"full"}]',
    `update_time` = NOW()
WHERE `code` = 'boss';

UPDATE `workbench_template`
SET `widgets` = '[{"key":"team-performance","size":"full"},{"key":"daily-orders","size":"full"},{"key":"follow-ups","size":"half"},{"key":"quote-conversion","size":"half"},{"key":"sales-compare","size":"full"},{"key":"opportunity-stats","size":"full"}]',
    `update_time` = NOW()
WHERE `code` = 'sales_lead';
