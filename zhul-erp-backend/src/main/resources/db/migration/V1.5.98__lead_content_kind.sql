-- 线索：AI 先判断邮件内容，建议动作据此给（BUS-132）。只加列，回退时删列即可，不影响旧数据
ALTER TABLE `sales_lead`
    ADD COLUMN `content_kind` tinyint(2) NOT NULL DEFAULT 0 COMMENT '邮件内容（0-未判断、1-具体询价、2-只留联系方式、3-一般咨询）' AFTER `has_demand`;
