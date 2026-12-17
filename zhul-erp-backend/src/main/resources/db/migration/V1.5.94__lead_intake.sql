-- 线索接入（openspec lead-intake）：收信邮箱、原始邮件、线索、平台通知地址、没收的平台邮件五张表，菜单「线索管理」与两个按钮权限。
-- 回退：删五张表；删菜单与按钮（resource 100140、110267、110268 及 role_resource、tenant_package 中的引用），
-- 「销售管理」下排在线索管理之后的菜单 sort 减 1。已由线索建立的客户、商机、询盘不受影响。

CREATE TABLE IF NOT EXISTS `lead_mailbox` (
    `id`              bigint       NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id`       int          NOT NULL DEFAULT 0 COMMENT '租户ID',
    `address`         varchar(128) NOT NULL COMMENT '邮箱地址（也是登录名，小写）',
    `host`            varchar(128) NOT NULL COMMENT 'IMAP 服务器，固定 993 加密端口',
    `password_enc`    varchar(512) NOT NULL DEFAULT '' COMMENT '专用密码或授权码（AES-256-GCM 密文）',
    `receive_scope`   tinyint(2)   NOT NULL DEFAULT 1 COMMENT '收取范围（1-全部邮件、2-只收平台通知）',
    `uid_validity`    bigint       NULL COMMENT '收件箱的 UIDVALIDITY；NULL 表示还没定过位置',
    `last_uid`        bigint       NOT NULL DEFAULT 0 COMMENT '已收到的最后一封邮件 UID',
    `last_success_at` datetime     NULL COMMENT '最近一次收信成功时间',
    `fail_count`      int          NOT NULL DEFAULT 0 COMMENT '连续失败次数，成功后清零',
    `last_error`      varchar(200) NOT NULL DEFAULT '' COMMENT '最近一次失败原因（不含密码）',
    `status`          tinyint(2)   NOT NULL DEFAULT 1 COMMENT '状态（0-停用、1-启用）',
    `deleted_at`      datetime     NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time`     datetime     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by`       varchar(32)  NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time`     datetime     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by`       varchar(32)  NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_lead_mailbox` (`tenant_id`, `address`),
    KEY `idx_lead_mailbox_tenant` (`tenant_id`),
    KEY `idx_lead_mailbox_status` (`status`),
    KEY `idx_lead_mailbox_create` (`create_time`),
    KEY `idx_lead_mailbox_deleted` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='线索收信邮箱：只读收取，不改已读状态';

CREATE TABLE IF NOT EXISTS `lead_message` (
    `id`              bigint       NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id`       int          NOT NULL DEFAULT 0 COMMENT '租户ID',
    `mailbox_id`      bigint       NOT NULL COMMENT '首次收到它的收信邮箱（lead_mailbox.id）',
    `message_key`     char(64)     NOT NULL COMMENT '去重标识：Message-ID 的 SHA-256；没有时取发件人、时间、主题、正文的摘要',
    `sender_name`     varchar(200) NOT NULL DEFAULT '' COMMENT '发件人显示名',
    `sender_address`  varchar(200) NOT NULL DEFAULT '' COMMENT '发件人邮箱（小写）',
    `sender_verified` tinyint(2)   NOT NULL DEFAULT 0 COMMENT '收信服务器是否验证通过发件域名（0-否、1-是）',
    `recipients`      text         NOT NULL COMMENT '收件人与抄送邮箱（小写，逗号分隔；多个邮箱收到同一封时合并）',
    `subject`         varchar(500) NOT NULL DEFAULT '' COMMENT '邮件标题',
    `body_text`       mediumtext   NOT NULL COMMENT '纯文字正文（网页格式的邮件转为文字，不含脚本与图片）',
    `received_at`     datetime     NOT NULL COMMENT '收到时间（北京时间）',
    `raw_storage`     varchar(16)  NOT NULL DEFAULT '' COMMENT '原始邮件的存储位置',
    `raw_file_key`    varchar(255) NOT NULL DEFAULT '' COMMENT '原始邮件文件键',
    `attachments`     text         NULL COMMENT '附件（JSON 数组：storage、fileKey、fileName、fileSize）',
    `deleted_at`      datetime     NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time`     datetime     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by`       varchar(32)  NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time`     datetime     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by`       varchar(32)  NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_lead_message` (`tenant_id`, `message_key`),
    KEY `idx_lead_message_tenant` (`tenant_id`),
    KEY `idx_lead_message_mailbox` (`mailbox_id`),
    KEY `idx_lead_message_received` (`received_at`),
    KEY `idx_lead_message_create` (`create_time`),
    KEY `idx_lead_message_deleted` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='线索的原始邮件：收到后内容不改，只合并收件人';

CREATE TABLE IF NOT EXISTS `sales_lead` (
    `id`                  bigint        NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id`           int           NOT NULL DEFAULT 0 COMMENT '租户ID',
    `message_id`          bigint        NOT NULL COMMENT '原始邮件（lead_message.id），一封邮件一条线索',
    `status`              tinyint(2)    NOT NULL DEFAULT 1 COMMENT '状态（1-识别中、2-待处理、3-已建单、4-已提醒、5-已忽略）',
    `suggest_ignore`      tinyint(2)    NOT NULL DEFAULT 0 COMMENT '是否归在「建议忽略」（0-否、1-是；不计入待处理数量）',
    `channel`             int           NOT NULL DEFAULT 0 COMMENT '来源渠道（字典 crm_source_channel，0-未识别）',
    `lead_type`           tinyint(2)    NOT NULL DEFAULT 0 COMMENT '类型（0-未识别、1-新询盘、2-客户回复、3-平台通知、4-广告、5-其他）',
    `recognize_failed`    tinyint(2)    NOT NULL DEFAULT 0 COMMENT '识别失败（0-否、1-是；界面标「未识别」）',
    `ai_task_id`          bigint        NULL COMMENT '最近一次提取任务（ai_task.id），只认它的结果',
    `extracted`           mediumtext    NULL COMMENT '提取结果（JSON，每项含 value 与原文依据 evidence）',
    `contact_name`        varchar(100)  NOT NULL DEFAULT '' COMMENT '联系人（列表与搜索用）',
    `company_name`        varchar(200)  NOT NULL DEFAULT '' COMMENT '公司（列表与搜索用）',
    `demand_summary`      varchar(2000) NOT NULL DEFAULT '' COMMENT '需求内容',
    `has_demand`          tinyint(2)    NOT NULL DEFAULT 0 COMMENT '有没有具体需求（0-否、1-是）',
    `match_type`          tinyint(2)    NOT NULL DEFAULT 0 COMMENT '匹配结果（0-未识别、1-已有客户、2-公海客户、3-疑似重复、4-新客户）',
    `match_customer_id`   bigint        NULL COMMENT '匹配到的客户（已有客户、公海客户时有值）',
    `match_detail`        text          NULL COMMENT '匹配依据与候选客户（JSON）',
    `suggest_action`      tinyint(2)    NOT NULL DEFAULT 0 COMMENT '建议动作（0-无、1-建客户商机询盘、2-建客户商机、3-建询盘、4-只提醒、5-忽略）',
    `suggest_owner_id`    bigint        NOT NULL DEFAULT 0 COMMENT '建议负责人（0-没有）',
    `owner_id`            bigint        NOT NULL DEFAULT 0 COMMENT '负责人（0-未分配）',
    `final_action`        tinyint(2)    NOT NULL DEFAULT 0 COMMENT '最终动作（取值同建议动作，0-未处理）',
    `customer_id`         bigint        NULL COMMENT '最终的客户',
    `opportunity_id`      bigint        NULL COMMENT '建立的商机',
    `customer_inquiry_id` bigint        NULL COMMENT '建立的询盘单',
    `ignore_reason`       tinyint(2)    NOT NULL DEFAULT 0 COMMENT '忽略原因（0-无、1-广告、2-平台通知、3-重复、4-无效询盘、5-其他）',
    `ignore_note`         varchar(200)  NOT NULL DEFAULT '' COMMENT '忽略说明（选填）',
    `action_changed`      tinyint(2)    NOT NULL DEFAULT 0 COMMENT '确认时改了动作（0-否、1-是）',
    `customer_changed`    tinyint(2)    NOT NULL DEFAULT 0 COMMENT '确认时改了客户（0-否、1-是）',
    `owner_changed`       tinyint(2)    NOT NULL DEFAULT 0 COMMENT '确认时改了负责人（0-否、1-是）',
    `handled_by`          bigint        NOT NULL DEFAULT 0 COMMENT '处理人',
    `handled_at`          datetime      NULL COMMENT '处理时间',
    `received_at`         datetime      NOT NULL COMMENT '邮件收到时间',
    `deleted_at`          datetime      NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time`         datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by`           varchar(32)   NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time`         datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by`           varchar(32)   NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_sales_lead_message` (`tenant_id`, `message_id`),
    KEY `idx_sales_lead_tenant` (`tenant_id`),
    KEY `idx_sales_lead_status` (`status`, `suggest_ignore`),
    KEY `idx_sales_lead_owner` (`owner_id`),
    KEY `idx_sales_lead_match_customer` (`match_customer_id`),
    KEY `idx_sales_lead_customer` (`customer_id`),
    KEY `idx_sales_lead_opportunity` (`opportunity_id`),
    KEY `idx_sales_lead_inquiry` (`customer_inquiry_id`),
    KEY `idx_sales_lead_ai_task` (`ai_task_id`),
    KEY `idx_sales_lead_received` (`received_at`),
    KEY `idx_sales_lead_handled` (`handled_at`),
    KEY `idx_sales_lead_create` (`create_time`),
    KEY `idx_sales_lead_update` (`update_time`),
    KEY `idx_sales_lead_deleted` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='线索：识别、匹配、建议与最终处理结果';

CREATE TABLE IF NOT EXISTS `lead_platform_sender` (
    `id`          bigint        NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id`   int           NOT NULL DEFAULT 0 COMMENT '租户ID',
    `channel`     tinyint(2)    NOT NULL COMMENT '平台（来源渠道字典：1-阿里巴巴国际站、2-中国制造网）',
    `addresses`   varchar(2000) NOT NULL COMMENT '通知地址（小写，逗号分隔）；没有记录的平台用代码里的默认地址',
    `deleted_at`  datetime      NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time` datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by`   varchar(32)   NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time` datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by`   varchar(32)   NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_lead_platform_sender` (`tenant_id`, `channel`),
    KEY `idx_lead_platform_sender_tenant` (`tenant_id`),
    KEY `idx_lead_platform_sender_create` (`create_time`),
    KEY `idx_lead_platform_sender_deleted` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='线索的平台通知地址：平台发来的邮件只收这些地址的';

CREATE TABLE IF NOT EXISTS `lead_skipped_sender` (
    `id`             bigint       NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id`      int          NOT NULL DEFAULT 0 COMMENT '租户ID',
    `sender_address` varchar(200) NOT NULL COMMENT '平台域名下的发件地址（小写）',
    `skip_date`      date         NOT NULL COMMENT '日期（北京时间）',
    `mail_count`     int          NOT NULL DEFAULT 0 COMMENT '当天没收的封数',
    `last_at`        datetime     NOT NULL COMMENT '最近一次时间',
    `deleted_at`     datetime     NULL COMMENT '软删除时间，NULL表示未删除',
    `create_time`    datetime     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by`      varchar(32)  NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time`    datetime     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by`      varchar(32)  NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_lead_skipped_sender` (`tenant_id`, `sender_address`, `skip_date`),
    KEY `idx_lead_skipped_sender_tenant` (`tenant_id`),
    KEY `idx_lead_skipped_sender_date` (`skip_date`),
    KEY `idx_lead_skipped_sender_create` (`create_time`),
    KEY `idx_lead_skipped_sender_deleted` (`deleted_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10000 DEFAULT CHARSET=utf8mb4 COMMENT='没收的平台邮件：只按地址和日期计数，不存内容';

-- ---------------------------------------------------------------- 菜单与按钮（销售管理 → 线索管理，排在商机管理之前）
SET @op_pid = (SELECT `pid` FROM `resource` WHERE `id` = 100053);
SET @op_sort = (SELECT `sort` FROM `resource` WHERE `id` = 100053);
SET @ld_exists = (SELECT COUNT(*) FROM `resource` WHERE `id` = 100140);
UPDATE `resource` SET `sort` = `sort` + 1, `update_time` = NOW()
WHERE `pid` = @op_pid AND `sort` >= @op_sort AND @ld_exists = 0;

INSERT INTO `resource` (`id`,`pid`,`code`,`name`,`type`,`sort`,`light_icon`,`light_selected_icon`,`dark_icon`,`dark_selected_icon`,`path`,`permission`,`status`,`micro_app`,`create_by`,`update_by`)
SELECT 100140, @op_pid, 'RS2100140', '线索管理', 2, @op_sort, 'mail', '', '', '', '/crm/leads', '', 1, '', 'sys', 'sys'
FROM DUAL WHERE @op_pid IS NOT NULL AND @ld_exists = 0;
INSERT INTO `resource` (`id`,`pid`,`code`,`name`,`type`,`sort`,`light_icon`,`light_selected_icon`,`dark_icon`,`dark_selected_icon`,`path`,`permission`,`status`,`micro_app`,`create_by`,`update_by`)
SELECT 110267, 100140, 'RS3110267', '分配线索', 3, 1, '', '', '', '', '', 'crm:lead:assign', 1, '', 'sys', 'sys'
WHERE NOT EXISTS (SELECT 1 FROM `resource` WHERE `id` = 110267);
INSERT INTO `resource` (`id`,`pid`,`code`,`name`,`type`,`sort`,`light_icon`,`light_selected_icon`,`dark_icon`,`dark_selected_icon`,`path`,`permission`,`status`,`micro_app`,`create_by`,`update_by`)
SELECT 110268, 100140, 'RS3110268', '收信设置', 3, 2, '', '', '', '', '', 'crm:lead:mailbox', 1, '', 'sys', 'sys'
WHERE NOT EXISTS (SELECT 1 FROM `resource` WHERE `id` = 110268);

-- 套餐：有商机管理菜单的套餐都加上
UPDATE `tenant_package` SET `menu_ids` = JSON_ARRAY_APPEND(`menu_ids`, '$', 100140)
WHERE `menu_ids` IS NOT NULL AND JSON_VALID(`menu_ids`) AND JSON_CONTAINS(`menu_ids`, '100053') AND NOT JSON_CONTAINS(`menu_ids`, '100140');
UPDATE `tenant_package` SET `menu_ids` = JSON_ARRAY_APPEND(`menu_ids`, '$', 110267)
WHERE `menu_ids` IS NOT NULL AND JSON_VALID(`menu_ids`) AND JSON_CONTAINS(`menu_ids`, '100053') AND NOT JSON_CONTAINS(`menu_ids`, '110267');
UPDATE `tenant_package` SET `menu_ids` = JSON_ARRAY_APPEND(`menu_ids`, '$', 110268)
WHERE `menu_ids` IS NOT NULL AND JSON_VALID(`menu_ids`) AND JSON_CONTAINS(`menu_ids`, '100053') AND NOT JSON_CONTAINS(`menu_ids`, '110268');

-- 角色：有商机管理的得到菜单；能转移客户的得到「分配线索」；能改系统参数的得到「收信设置」（后两者都须已有商机管理）
-- 分配线索能看到全部线索，数据范围为「仅本人」的角色即使能转移客户也不自动给
INSERT INTO `role_resource` (`role_code`, `resource_id`, `resource_code`)
SELECT DISTINCT rr.`role_code`, s.`id`, s.`code`
FROM `role_resource` rr
JOIN `resource` s ON s.`id` = 100140
WHERE rr.`resource_id` = 100053
  AND NOT EXISTS (SELECT 1 FROM `role_resource` y WHERE y.`role_code` = rr.`role_code` AND y.`resource_id` = s.`id`);
INSERT INTO `role_resource` (`role_code`, `resource_id`, `resource_code`)
SELECT DISTINCT rr.`role_code`, s.`id`, s.`code`
FROM `role_resource` rr
JOIN `resource` p ON p.`id` = rr.`resource_id` AND p.`permission` IN ('partner:customer:transfer', 'system:config:edit')
JOIN `resource` s ON s.`permission` = IF(p.`permission` = 'system:config:edit', 'crm:lead:mailbox', 'crm:lead:assign')
WHERE EXISTS (SELECT 1 FROM `role_resource` m WHERE m.`role_code` = rr.`role_code` AND m.`resource_id` = 100053)
  AND NOT EXISTS (SELECT 1 FROM `role` r WHERE r.`code` = rr.`role_code` AND r.`permission_scope` = 3)
  AND NOT EXISTS (SELECT 1 FROM `role_resource` y WHERE y.`role_code` = rr.`role_code` AND y.`resource_id` = s.`id`);
