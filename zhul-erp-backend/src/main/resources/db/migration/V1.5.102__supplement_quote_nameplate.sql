-- 报价后补充新渠道价、AI 识别铭牌图片（openspec feedback-1224）
-- 1. sourcing_quote               是否为报价后补充的记录
-- 2. customer_inquiry_attachment  解析编号、类别来源
-- 只加列，都可空或有默认值，不回填；旧版本代码不受影响，可以回退

ALTER TABLE `sourcing_quote`
    ADD COLUMN `supplement` tinyint(2) NOT NULL DEFAULT 0 COMMENT '是否为报价后补充：型号已报给客户、开 PI 前新增的记录（0-否、1-是）' AFTER `quote_round`;

ALTER TABLE `customer_inquiry_attachment`
    ADD COLUMN `parse_no` int(11) NULL COMMENT 'AI 解析编号：提交解析时给铭牌图片和待判断图片统一编号，从 1 开始；0 表示没有编号或之后改过归类，NULL 表示没有参加解析或上线前提交' AFTER `inquiry_item_id`,
    ADD COLUMN `kind_source` tinyint(2) NOT NULL DEFAULT 0 COMMENT '类别来源（0-上传时选择、1-AI 识别、2-人工调整）' AFTER `parse_no`;
