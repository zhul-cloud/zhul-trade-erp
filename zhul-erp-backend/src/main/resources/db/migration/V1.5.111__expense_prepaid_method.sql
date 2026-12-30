-- 费用单付款方式增加「之前已付」（openspec monthly-expense）：只改注释，不动数据。
-- 回退：可直接回退应用版本，付款方式为 5 的费用单仍计入成本。

ALTER TABLE `fin_expense`
    MODIFY COLUMN `method` tinyint(2) NOT NULL DEFAULT 1 COMMENT '付款方式（1-公司对公、2-员工垫付、3-私对私、4-账户扣款、5-之前已付：只计成本，不生成应付与付款）';
