-- 12-04 反馈第 3 条（openspec feedback-1204-batch2）：采购以「型号存疑」退回的询价任务进入「已退回」，
-- 业务员核实型号、补铭牌照片后自动回到待分配；每次状态变化记一条流转记录。
-- 回退：DROP TABLE sourcing_task_log；ALTER TABLE sourcing_task DROP COLUMN awaiting_verify（回退前先核实完已退回的任务）。

ALTER TABLE `sourcing_task`
    ADD COLUMN `awaiting_verify` tinyint(2) NOT NULL DEFAULT 0
        COMMENT '待业务核实（0-否、1-是）：采购以型号存疑退回、业务员还没核实；为 1 时任务在「已退回」，不参与分配' AFTER `return_note`;

CREATE TABLE `sourcing_task_log` (
    `id`          bigint       NOT NULL AUTO_INCREMENT COMMENT '主键',
    `tenant_id`   int(11)      NOT NULL DEFAULT 0  COMMENT '租户ID',
    `task_id`     bigint       NOT NULL DEFAULT 0  COMMENT '询价任务ID，关联sourcing_task.id',
    `from_status` tinyint(2)   NOT NULL DEFAULT 0  COMMENT '变化前状态（0-无、1-待分配、2-询价中、3-已回价、4-已取消、6-待业务处理、7-已退回）',
    `to_status`   tinyint(2)   NOT NULL DEFAULT 0  COMMENT '变化后状态（同上）',
    `action`      varchar(64)  NOT NULL DEFAULT '' COMMENT '做了什么，如「按分配规则分给张海」「退回：型号存疑」',
    `note`        varchar(500) NOT NULL DEFAULT '' COMMENT '说明',
    `operator_id` bigint       NOT NULL DEFAULT 0  COMMENT '操作人ID，关联user_basic.id；0 为系统',
    `deleted_at`  datetime     NULL                COMMENT '软删除时间，NULL表示未删除',
    `create_time` datetime     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `create_by`   varchar(32)  NOT NULL DEFAULT 'sys' COMMENT '创建人',
    `update_time` datetime     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间',
    `update_by`   varchar(32)  NOT NULL DEFAULT 'sys' COMMENT '更新人',
    PRIMARY KEY (`id`),
    KEY `idx_tenant_id` (`tenant_id`),
    KEY `idx_task_id` (`task_id`),
    KEY `idx_create_time` (`create_time`),
    KEY `idx_deleted_at` (`deleted_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='询价任务流转记录';
