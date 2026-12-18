-- 线索第二期（openspec lead-intake-rules）：收件规则表（平台通知地址并入），「不收」规则的按天计数，
-- 收信时命中的规则、中文译文、AI 中文总结；收取范围 2 改为「只收规则里的发件人」。
-- 回退：代码回到上一版即可。旧表 lead_platform_sender 没有改动，旧代码照常读它；新表、新列留着不影响旧代码。
--       上线后新增的平台通知地址须在旧表手工补上。

CREATE TABLE IF NOT EXISTS `lead_receive_rule` (
    `id`               bigint       NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id`        int          NOT NULL DEFAULT 0 COMMENT '租户ID',
    `match_type`       tinyint(2)   NOT NULL COMMENT '匹配方式（1-发件地址、2-发件域名，含子域名）',
    `match_value`      varchar(200) NOT NULL COMMENT '发件地址或域名（小写）',
    `action`           tinyint(2)   NOT NULL COMMENT '动作（1-固定询盘来源、2-不收、3-平台通知）',
    `platform_channel` tinyint(2)   NOT NULL DEFAULT 0 COMMENT '平台（仅平台通知：1-阿里巴巴国际站、2-中国制造网；其他为 0）',
    `customer_id`      bigint       NOT NULL DEFAULT 0 COMMENT '预设客户（仅固定询盘来源；0-不预设）',
    `owner_id`         bigint       NOT NULL DEFAULT 0 COMMENT '预设负责人（仅固定询盘来源；0-不预设）',
    `channel`          int          NOT NULL DEFAULT 0 COMMENT '预设来源渠道（字典 crm_source_channel，仅固定询盘来源；0-不预设）',
    `remark`           varchar(200) NOT NULL DEFAULT '' COMMENT '备注',
    `source_lead_id`   bigint       NOT NULL DEFAULT 0 COMMENT '从哪条线索添加的（0-在收信设置里添加）',
    `status`           tinyint(2)   NOT NULL DEFAULT 1 COMMENT '状态（0-停用、1-启用）',
    `deleted_at`       datetime     NULL COMMENT '软删除时间，NULL表示未删除（规则只停用，不删除）',
    `create_time`      datetime     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by`        varchar(32)  NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time`      datetime     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by`        varchar(32)  NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_lead_receive_rule` (`tenant_id`, `match_type`, `match_value`),
    KEY `idx_lead_receive_rule_tenant` (`tenant_id`),
    KEY `idx_lead_receive_rule_status` (`status`),
    KEY `idx_lead_receive_rule_customer` (`customer_id`),
    KEY `idx_lead_receive_rule_owner` (`owner_id`),
    KEY `idx_lead_receive_rule_create` (`create_time`),
    KEY `idx_lead_receive_rule_deleted` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='线索收件规则：按发件地址或域名决定收不收、怎么收';

CREATE TABLE IF NOT EXISTS `lead_receive_rule_hit` (
    `id`          bigint      NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id`   int         NOT NULL DEFAULT 0 COMMENT '租户ID',
    `rule_id`     bigint      NOT NULL COMMENT '「不收」规则（lead_receive_rule.id）',
    `hit_date`    date        NOT NULL COMMENT '日期（北京时间）',
    `mail_count`  int         NOT NULL DEFAULT 0 COMMENT '当天挡掉的封数',
    `deleted_at`  datetime    NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time` datetime    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by`   varchar(32) NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time` datetime    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by`   varchar(32) NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_lead_receive_rule_hit` (`tenant_id`, `rule_id`, `hit_date`),
    KEY `idx_lead_receive_rule_hit_tenant` (`tenant_id`),
    KEY `idx_lead_receive_rule_hit_rule` (`rule_id`),
    KEY `idx_lead_receive_rule_hit_date` (`hit_date`),
    KEY `idx_lead_receive_rule_hit_create` (`create_time`),
    KEY `idx_lead_receive_rule_hit_deleted` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='「不收」规则每天挡掉的封数：不记录发件人和内容';

-- 旧表里保存过的平台通知地址拆成平台通知规则（每平台最多 10 个地址）；没保存过的平台由代码在首次读取规则时写入默认地址
INSERT INTO `lead_receive_rule` (`tenant_id`, `match_type`, `match_value`, `action`, `platform_channel`)
SELECT a.`tenant_id`, 1, a.`addr`, 3, a.`channel`
FROM (
    SELECT p.`tenant_id`, p.`channel`,
           TRIM(SUBSTRING_INDEX(SUBSTRING_INDEX(p.`addresses`, ',', n.`i`), ',', -1)) AS `addr`,
           n.`i`, (LENGTH(p.`addresses`) - LENGTH(REPLACE(p.`addresses`, ',', '')) + 1) AS `total`
    FROM `lead_platform_sender` p
    JOIN (SELECT 1 AS `i` UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL SELECT 5
          UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9 UNION ALL SELECT 10) n
    WHERE p.`deleted_at` IS NULL
) a
WHERE a.`i` <= a.`total` AND a.`addr` <> ''
  AND NOT EXISTS (SELECT 1 FROM `lead_receive_rule` r
                  WHERE r.`tenant_id` = a.`tenant_id` AND r.`match_type` = 1 AND r.`match_value` = a.`addr`);

ALTER TABLE `lead_message`
    ADD COLUMN `rule_id`           bigint        NOT NULL DEFAULT 0 COMMENT '收信时命中的收件规则（lead_receive_rule.id；0-没有命中）' AFTER `attachments`,
    ADD COLUMN `translate_task_id` bigint        NULL COMMENT '最近一次翻译的 AI 任务（ai_task.id）；NULL 表示没翻译过' AFTER `rule_id`,
    ADD COLUMN `subject_zh`        varchar(1000) NOT NULL DEFAULT '' COMMENT '标题的中文译文（点「中文」后由 AI 翻译）' AFTER `translate_task_id`,
    ADD COLUMN `body_zh`           mediumtext    NULL COMMENT '正文的中文译文；NULL 表示还没有译文' AFTER `subject_zh`,
    ADD KEY `idx_lead_message_rule` (`rule_id`),
    ADD KEY `idx_lead_message_translate_task` (`translate_task_id`);

ALTER TABLE `sales_lead`
    ADD COLUMN `summary` varchar(600) NOT NULL DEFAULT '' COMMENT 'AI 中文总结（是什么邮件、对方要什么、要我们做什么；以原文为准）' AFTER `demand_summary`;

ALTER TABLE `lead_mailbox`
    MODIFY COLUMN `receive_scope` tinyint(2) NOT NULL DEFAULT 1 COMMENT '收取范围（1-全部邮件、2-只收规则里的发件人：平台通知与固定询盘来源）';
