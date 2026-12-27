-- 业务员的一天（openspec change salesperson-day）
-- 1. chat_review             聊完马上给出的点评、英文回复，每次上传一行
-- 2. daily_review_member     加「今天重点」开关与打开时间、最近一次生成今天重点的日期
-- 3. daily_review_setting    加「点评给谁看」
-- 4. daily_review_plan       加来源、凭据、挑选依据、「今天不联系」的原因
-- 5. customer_followup       加客户原话；方式增加「当面」
-- 6. sys_config              小额报价提醒天数
-- 新列都有默认值，开关默认关闭，旧版本可以照常运行，回退应用不用动数据库。要彻底清除时：
-- DROP TABLE `chat_review`;
-- ALTER TABLE `daily_review_member` DROP COLUMN `focus_on`, DROP COLUMN `focus_since`, DROP COLUMN `focus_date`;
-- ALTER TABLE `daily_review_setting` DROP COLUMN `chat_review_to`;
-- ALTER TABLE `daily_review_plan` DROP COLUMN `source`, DROP COLUMN `evidence_type`, DROP COLUMN `evidence_id`, DROP COLUMN `detail`,
--   DROP COLUMN `skip_reason`, DROP COLUMN `skip_note`, DROP COLUMN `skip_until`;
-- ALTER TABLE `customer_followup` DROP COLUMN `customer_words`;
-- DELETE FROM `sys_config` WHERE `config_key` = 'sales.followup.quote.small-days';

CREATE TABLE IF NOT EXISTS `chat_review` (
    `id`              bigint       NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id`       int          NOT NULL DEFAULT 0 COMMENT '租户ID',
    `upload_id`       bigint       NOT NULL COMMENT '聊天上传，关联customer_chat_upload.id',
    `customer_id`     bigint       NOT NULL COMMENT '客户，关联customer.id',
    `uploader_id`     bigint       NOT NULL COMMENT '上传人，关联user_basic.id',
    `status`          tinyint(2)   NOT NULL DEFAULT 1 COMMENT '状态（1-进行中、2-已完成、3-没有完成）',
    `ai_task_id`      bigint       NOT NULL DEFAULT 0 COMMENT '点评的AI任务，关联ai_task.id',
    `extract_task_id` bigint       NOT NULL DEFAULT 0 COMMENT '跟进整理的AI任务，关联ai_task.id，0 为没有提交成功',
    `visible`         tinyint(2)   NOT NULL DEFAULT 0 COMMENT '业务员能不能看点评（0-不能、1-能），保存聊天时按设置定下',
    `checks`          json         NULL COMMENT '4 项检查，JSON数组：key、name、result、quotes',
    `good`            json         NULL COMMENT '做得好的地方：key、text、quotes',
    `fix`             json         NULL COMMENT '最该改的地方：key、text、better、quotes',
    `reply`           text         NULL COMMENT '可以直接发给客户的英文，没有依据的内容用方括号留空',
    `reply_cn`        text         NULL COMMENT '英文回复的中文意思',
    `objection`       varchar(200) NOT NULL DEFAULT '' COMMENT '业务员认为说得不对的原因',
    `objection_at`    datetime     NULL COMMENT '业务员提出的时间',
    `deleted_at`      datetime     NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time`     datetime     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by`       varchar(32)  NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time`     datetime     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by`       varchar(32)  NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_chat_review_upload` (`tenant_id`, `upload_id`),
    KEY `idx_chat_review_customer` (`customer_id`),
    KEY `idx_chat_review_uploader` (`uploader_id`, `create_time`),
    KEY `idx_chat_review_task` (`ai_task_id`),
    KEY `idx_chat_review_status` (`status`),
    KEY `idx_chat_review_create` (`create_time`),
    KEY `idx_chat_review_deleted` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='聊天点评与英文回复，每次上传一行';

ALTER TABLE `daily_review_member`
    ADD COLUMN `focus_on`    tinyint(2) NOT NULL DEFAULT 0 COMMENT '今天重点（0-关闭、1-打开）' AFTER `joined_at`,
    ADD COLUMN `focus_since` datetime   NULL COMMENT '最近一次打开今天重点的时间，之前的跟进按原规则算' AFTER `focus_on`,
    ADD COLUMN `focus_date`  date       NULL COMMENT '最近一次生成今天重点的日期，一天只生成一次' AFTER `focus_since`;

ALTER TABLE `daily_review_setting`
    ADD COLUMN `chat_review_to` tinyint(2) NOT NULL DEFAULT 1 COMMENT '点评给谁看（1-只给负责人、2-也给业务员）' AFTER `observe_days`;

ALTER TABLE `daily_review_plan`
    MODIFY COLUMN `kind` tinyint(2) NOT NULL DEFAULT 1 COMMENT '类别（1-业务员的明日计划、2-负责人介入、3-系统挑选、4-业务员提的明天想跟）',
    ADD COLUMN `source`        tinyint(2)   NOT NULL DEFAULT 1 COMMENT '谁定的（1-负责人、2-系统、3-业务员本人）' AFTER `kind`,
    ADD COLUMN `evidence_type` tinyint(2)   NOT NULL DEFAULT 0 COMMENT '做了的凭据（0-没有、1-有聊天、2-有单据、3-电话）' AFTER `basis`,
    ADD COLUMN `evidence_id`   bigint       NOT NULL DEFAULT 0 COMMENT '凭据：聊天为上传ID，电话为跟进记录ID，单据为单据ID' AFTER `evidence_type`,
    ADD COLUMN `detail`        json         NULL COMMENT '系统挑选时的依据：原因、单据、阶段' AFTER `evidence_id`,
    ADD COLUMN `skip_reason`   tinyint(2)   NOT NULL DEFAULT 0 COMMENT '今天不联系（0-没选、1-客户约了别的时间、2-客户已回绝、3-今天来不及、4-其他）' AFTER `detail`,
    ADD COLUMN `skip_note`     varchar(200) NOT NULL DEFAULT '' COMMENT '今天不联系的说明' AFTER `skip_reason`,
    ADD COLUMN `skip_until`    date         NULL COMMENT '客户约的日期，之前系统不再挑这位客户' AFTER `skip_note`;

ALTER TABLE `customer_followup`
    MODIFY COLUMN `channel` tinyint(2) NOT NULL DEFAULT 0 COMMENT '方式（0-无、1-WhatsApp、2-邮件、3-电话、4-其他、5-LinkedIn、6-当面）',
    ADD COLUMN `customer_words` varchar(500) NOT NULL DEFAULT '' COMMENT '客户原话，电话或当面沟通时填写' AFTER `channel`;

INSERT INTO `sys_config` (`tenant_id`, `config_key`, `config_name`, `config_value`, `config_type`, `is_builtin`, `config_group`, `remark`, `create_by`, `update_by`)
SELECT 0, 'sales.followup.quote.small-days', '客户跟进：小额报价提醒天数', '3,14', 'STRING', 1, 'sales',
       '打开「今天重点」的业务员，达不到每日复盘报价金额门槛的报价单，发送后第几天提醒，逗号分隔、从小到大', 'sys', 'sys'
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM `sys_config` c WHERE c.`tenant_id` = 0 AND c.`config_key` = 'sales.followup.quote.small-days');
