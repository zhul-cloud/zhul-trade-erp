-- 每日复盘（openspec change daily-review）
-- 1. daily_review_setting  每公司一行：截止时间、复盘日、门槛与天数
-- 2. daily_review_member   参加人员：参加复盘 / 单独看，移出为软删除
-- 3. daily_review          每人每天一份：统计时段、各步统计、一句话结论、AI 状态、完成信息
-- 4. daily_review_item     五步里的条目与负责人的决定；聊天点评也存这里
-- 5. daily_review_plan     明日计划、负责人自己的介入安排
-- 6. resource              菜单「每日复盘」与按钮「主持复盘」「复盘设置」，只给内置管理员
-- 只建表、加菜单与权限，旧版本可以照常运行，回退应用不用动数据库。要彻底清除时：
-- DROP TABLE `daily_review_plan`; DROP TABLE `daily_review_item`; DROP TABLE `daily_review`;
-- DROP TABLE `daily_review_member`; DROP TABLE `daily_review_setting`;
-- DELETE FROM `role_resource` WHERE `resource_id` IN (100141, 110272, 110273); DELETE FROM `resource` WHERE `id` IN (100141, 110272, 110273);

CREATE TABLE IF NOT EXISTS `daily_review_setting` (
    `id`               bigint        NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id`        int           NOT NULL DEFAULT 0 COMMENT '租户ID',
    `cutoff_time`      varchar(5)    NOT NULL DEFAULT '17:30' COMMENT '截止时间 HH:mm（北京时间）',
    `review_days`      varchar(20)   NOT NULL DEFAULT '1,2,3,4,5' COMMENT '复盘日，逗号分隔（1-周一 … 7-周日）',
    `quote_threshold`  decimal(18,2) NOT NULL DEFAULT 5000.00 COMMENT '报价金额门槛（原币，币种见 threshold_currency）',
    `threshold_currency` varchar(8)  NOT NULL DEFAULT 'USD' COMMENT '门槛币种，固定 USD',
    `quote_idle_days`  int           NOT NULL DEFAULT 2 COMMENT '报价没跟进天数（只数复盘日，超过才列出）',
    `pi_idle_days`     int           NOT NULL DEFAULT 2 COMMENT 'PI 没跟进天数（只数复盘日，超过才列出）',
    `observe_days`     int           NOT NULL DEFAULT 7 COMMENT '新商机观察天数（自然日）',
    `deleted_at`       datetime      NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time`      datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by`        varchar(32)   NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time`      datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by`        varchar(32)   NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_daily_review_setting` (`tenant_id`),
    KEY `idx_daily_review_setting_create` (`create_time`),
    KEY `idx_daily_review_setting_deleted` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='每日复盘设置，每公司一行';

CREATE TABLE IF NOT EXISTS `daily_review_member` (
    `id`          bigint      NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id`   int         NOT NULL DEFAULT 0 COMMENT '租户ID',
    `user_id`     bigint      NOT NULL COMMENT '人员，关联user_basic.id',
    `mode`        tinyint(2)  NOT NULL DEFAULT 1 COMMENT '方式（1-参加复盘、2-单独看）',
    `joined_at`   datetime    NOT NULL COMMENT '加入时间，从之后第一个截止时间开始生成',
    `deleted_at`  datetime    NULL COMMENT '移出时间，NULL表示仍参加',
    `create_time` datetime    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by`   varchar(32) NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time` datetime    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by`   varchar(32) NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    KEY `idx_daily_review_member_tenant` (`tenant_id`),
    KEY `idx_daily_review_member_user` (`user_id`),
    KEY `idx_daily_review_member_create` (`create_time`),
    KEY `idx_daily_review_member_deleted` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='每日复盘参加人员';

CREATE TABLE IF NOT EXISTS `daily_review` (
    `id`              bigint       NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id`       int          NOT NULL DEFAULT 0 COMMENT '租户ID',
    `owner_id`        bigint       NOT NULL COMMENT '业务员，关联user_basic.id',
    `review_date`     date         NOT NULL COMMENT '复盘日期',
    `mode`            tinyint(2)   NOT NULL DEFAULT 1 COMMENT '生成时的方式（1-参加复盘、2-单独看）',
    `period_start`    datetime     NOT NULL COMMENT '统计时段开始（不含）',
    `period_end`      datetime     NOT NULL COMMENT '统计时段结束（含）= 当天截止时间',
    `chat_until`      datetime     NOT NULL COMMENT '已读取的聊天保存时间上限，「更新」时后移；下一份从这里开始',
    `status`          tinyint(2)   NOT NULL DEFAULT 1 COMMENT '状态（1-待复盘、2-已完成）',
    `stats`           json         NULL COMMENT '各步统计，只用于展示这一份',
    `rule_conclusion` varchar(500) NOT NULL DEFAULT '' COMMENT '按规则拼出的一句话结论，AI 没完成时使用',
    `conclusion`      varchar(500) NOT NULL DEFAULT '' COMMENT 'AI 写的一句话结论，没有为空',
    `ai_task_id`      bigint       NOT NULL DEFAULT 0 COMMENT '最近一次AI任务，关联ai_task.id，0 为没有',
    `ai_status`       tinyint(2)   NOT NULL DEFAULT 0 COMMENT 'AI状态（0-未提交、1-进行中、2-已完成、3-没有完成）',
    `completed_by`    bigint       NOT NULL DEFAULT 0 COMMENT '完成人，关联user_basic.id，0 为未完成',
    `completed_at`    datetime     NULL COMMENT '完成时间',
    `version`         int          NOT NULL DEFAULT 0 COMMENT '版本号，每次更新、完成、重新打开加 1',
    `deleted_at`      datetime     NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time`     datetime     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by`       varchar(32)  NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time`     datetime     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by`       varchar(32)  NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_daily_review` (`tenant_id`, `owner_id`, `review_date`),
    KEY `idx_daily_review_owner` (`owner_id`),
    KEY `idx_daily_review_date` (`review_date`),
    KEY `idx_daily_review_status` (`status`),
    KEY `idx_daily_review_task` (`ai_task_id`),
    KEY `idx_daily_review_create` (`create_time`),
    KEY `idx_daily_review_deleted` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='每日复盘：每人每天一份';

CREATE TABLE IF NOT EXISTS `daily_review_item` (
    `id`             bigint        NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id`      int           NOT NULL DEFAULT 0 COMMENT '租户ID',
    `review_id`      bigint        NOT NULL COMMENT '所属复盘，关联daily_review.id',
    `step`           tinyint(2)    NOT NULL COMMENT '步骤（1-检查承诺、3-推进大单、4-跟进新客、5-点评聊天）；查看成果只有统计',
    `reason_code`    varchar(32)   NOT NULL COMMENT '原因编码，见 ReviewConstants.REASON_*',
    `item_key`       varchar(64)   NOT NULL COMMENT '同一份复盘里的条目标识，「更新」时据此保留决定',
    `customer_id`    bigint        NOT NULL DEFAULT 0 COMMENT '客户，关联customer.id，0 为没有',
    `opportunity_id` bigint        NOT NULL DEFAULT 0 COMMENT '商机，关联opportunity.id，0 为没有',
    `plan_id`        bigint        NOT NULL DEFAULT 0 COMMENT '检查承诺对应的计划，关联daily_review_plan.id，0 为没有',
    `doc_type`       varchar(16)   NOT NULL DEFAULT '' COMMENT '金额最大的单据类型（PI、QUOTATION、INQUIRY），没有为空',
    `doc_id`         bigint        NOT NULL DEFAULT 0 COMMENT '单据ID',
    `currency_code`  varchar(8)    NOT NULL DEFAULT '' COMMENT '单据币种',
    `amount`         decimal(18,2) NULL COMMENT '单据金额（原币）',
    `exchange_rate`  decimal(18,6) NULL COMMENT '单据汇率',
    `amount_cny`     decimal(18,2) NULL COMMENT '单据金额（本位币）',
    `evidence`       json          NULL COMMENT '依据：说明、单据、最近跟进、点评结果与原文',
    `suggest_type`   tinyint(2)    NOT NULL DEFAULT 0 COMMENT '建议的计划类型（0-无、1-报价、2-催付款、3-跟进客户、4-补聊天、5-其他）',
    `suggest_text`   varchar(200)  NOT NULL DEFAULT '' COMMENT '建议的计划内容',
    `sort_no`        int           NOT NULL DEFAULT 0 COMMENT '步骤内的顺序',
    `decision`       varchar(16)   NOT NULL DEFAULT '' COMMENT '决定，见 ReviewConstants.DECISION_*，空为没处理',
    `decision_note`  varchar(200)  NOT NULL DEFAULT '' COMMENT '决定说明',
    `decided_by`     bigint        NOT NULL DEFAULT 0 COMMENT '决定人，关联user_basic.id',
    `decided_at`     datetime      NULL COMMENT '决定时间',
    `resolved`       tinyint(2)    NOT NULL DEFAULT 0 COMMENT '更新后是否已解决（0-否、1-是）',
    `deleted_at`     datetime      NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time`    datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by`      varchar(32)   NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time`    datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by`      varchar(32)   NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    KEY `idx_daily_review_item_tenant` (`tenant_id`),
    KEY `idx_daily_review_item_review` (`review_id`),
    KEY `idx_daily_review_item_customer` (`customer_id`),
    KEY `idx_daily_review_item_create` (`create_time`),
    KEY `idx_daily_review_item_deleted` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='每日复盘条目与决定';

CREATE TABLE IF NOT EXISTS `daily_review_plan` (
    `id`             bigint       NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id`      int          NOT NULL DEFAULT 0 COMMENT '租户ID',
    `review_id`      bigint       NOT NULL COMMENT '在哪份复盘定下，关联daily_review.id',
    `kind`           tinyint(2)   NOT NULL DEFAULT 1 COMMENT '类别（1-业务员的明日计划、2-负责人介入）',
    `executor_id`    bigint       NOT NULL COMMENT '执行人，关联user_basic.id',
    `assigned_by`    bigint       NOT NULL DEFAULT 0 COMMENT '安排人，关联user_basic.id，草稿为 0',
    `type`           tinyint(2)   NOT NULL COMMENT '类型（1-报价、2-催付款、3-跟进客户、4-补聊天、5-其他）',
    `content`        varchar(200) NOT NULL COMMENT '内容',
    `customer_ids`   json         NOT NULL COMMENT '客户ID，JSON数组；补聊天可多位，其他可为空',
    `item_id`        bigint       NOT NULL DEFAULT 0 COMMENT '来源条目，关联daily_review_item.id，0 为手动加',
    `plan_date`      date         NOT NULL COMMENT '计划日期',
    `status`         tinyint(2)   NOT NULL DEFAULT 1 COMMENT '状态（1-草稿、2-进行中、3-做了、4-没做、5-已顺延、6-已取消）',
    `edited`         tinyint(2)   NOT NULL DEFAULT 0 COMMENT '是否人工改过或手动加（0-否、1-是），改过的不再被 AI 文字覆盖',
    `effective_at`   datetime     NULL COMMENT '计划确定时间，之后发生的事才算做了',
    `judged_by`      tinyint(2)   NOT NULL DEFAULT 0 COMMENT '判断方式（0-未判断、1-系统、2-人工）',
    `basis`          varchar(200) NOT NULL DEFAULT '' COMMENT '判断依据，如报价单号',
    `done_at`        datetime     NULL COMMENT '做完时间',
    `checked_review_id` bigint    NOT NULL DEFAULT 0 COMMENT '最近一次在哪份复盘里检查，关联daily_review.id',
    `postponed_from` bigint       NOT NULL DEFAULT 0 COMMENT '顺延自哪一件，关联daily_review_plan.id',
    `day_no`         int          NOT NULL DEFAULT 1 COMMENT '第几天，顺延一次加 1',
    `deleted_at`     datetime     NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time`    datetime     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by`      varchar(32)  NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time`    datetime     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by`      varchar(32)  NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    KEY `idx_daily_review_plan_tenant` (`tenant_id`),
    KEY `idx_daily_review_plan_review` (`review_id`),
    KEY `idx_daily_review_plan_executor` (`executor_id`, `status`, `plan_date`),
    KEY `idx_daily_review_plan_status` (`status`),
    KEY `idx_daily_review_plan_create` (`create_time`),
    KEY `idx_daily_review_plan_deleted` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='每日复盘定下的计划';

-- ---------------------------------------------------------------- 菜单与按钮（销售管理 → 每日复盘，排在线索管理之前）
SET @dr_pid = (SELECT `pid` FROM `resource` WHERE `id` = 100140);
SET @dr_sort = (SELECT `sort` FROM `resource` WHERE `id` = 100140);
SET @dr_exists = (SELECT COUNT(*) FROM `resource` WHERE `id` = 100141);
UPDATE `resource` SET `sort` = `sort` + 1, `update_time` = NOW()
WHERE `pid` = @dr_pid AND `sort` >= @dr_sort AND @dr_exists = 0;

INSERT INTO `resource` (`id`,`pid`,`code`,`name`,`type`,`sort`,`light_icon`,`light_selected_icon`,`dark_icon`,`dark_selected_icon`,`path`,`permission`,`status`,`micro_app`,`create_by`,`update_by`)
SELECT 100141, @dr_pid, 'RS2100141', '每日复盘', 2, @dr_sort, 'carryOut', '', '', '', '/crm/daily-review', '', 1, '', 'sys', 'sys'
FROM DUAL WHERE @dr_pid IS NOT NULL AND @dr_exists = 0;
INSERT INTO `resource` (`id`,`pid`,`code`,`name`,`type`,`sort`,`light_icon`,`light_selected_icon`,`dark_icon`,`dark_selected_icon`,`path`,`permission`,`status`,`micro_app`,`create_by`,`update_by`)
SELECT v.* FROM (
              SELECT 110272 AS id, 100141 AS pid, 'RS3110272' AS code, '主持复盘' AS name, 3 AS type, 1 AS sort, '' AS li, '' AS lsi, '' AS di, '' AS dsi, '' AS path, 'crm:daily-review:host' AS permission, 1 AS status, '' AS micro_app, 'sys' AS cb, 'sys' AS ub
    UNION ALL SELECT 110273, 100141, 'RS3110273', '复盘设置', 3, 2, '', '', '', '', '', 'crm:daily-review:setting', 1, '', 'sys', 'sys'
) v
WHERE NOT EXISTS (SELECT 1 FROM `resource` r WHERE r.`id` = v.id);

-- 套餐：有客户跟进菜单的套餐都加上
UPDATE `tenant_package` SET `menu_ids` = JSON_ARRAY_APPEND(`menu_ids`, '$', 100141)
WHERE `menu_ids` IS NOT NULL AND JSON_VALID(`menu_ids`) AND JSON_CONTAINS(`menu_ids`, '110226') AND NOT JSON_CONTAINS(`menu_ids`, '100141');
UPDATE `tenant_package` SET `menu_ids` = JSON_ARRAY_APPEND(`menu_ids`, '$', 110272)
WHERE `menu_ids` IS NOT NULL AND JSON_VALID(`menu_ids`) AND JSON_CONTAINS(`menu_ids`, '110226') AND NOT JSON_CONTAINS(`menu_ids`, '110272');
UPDATE `tenant_package` SET `menu_ids` = JSON_ARRAY_APPEND(`menu_ids`, '$', 110273)
WHERE `menu_ids` IS NOT NULL AND JSON_VALID(`menu_ids`) AND JSON_CONTAINS(`menu_ids`, '110226') AND NOT JSON_CONTAINS(`menu_ids`, '110273');

-- 角色：只给内置管理员，业务负责人和业务员由管理员在角色管理里勾选
INSERT INTO `role_resource` (`role_code`, `resource_id`, `resource_code`)
SELECT DISTINCT r.`code`, s.`id`, s.`code`
FROM `role` r
JOIN `resource` s ON s.`id` IN (100141, 110272, 110273)
WHERE r.`code` = 'ROLE_ADMIN' AND r.`is_built_in` = 1
  AND NOT EXISTS (SELECT 1 FROM `role_resource` y WHERE y.`role_code` = r.`code` AND y.`resource_id` = s.`id`);
