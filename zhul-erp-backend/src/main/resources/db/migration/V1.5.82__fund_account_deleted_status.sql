-- 资金账户可以删除（audit BUS-122）：没被单据、流水、期初用过的账户删除时标为 2-已删除，不物理删除。
-- 只改注释，不改数据；回退时把 2 的账户改回 0 即可。
ALTER TABLE `tenant_bank_account`
    MODIFY COLUMN `status` tinyint(2) NOT NULL DEFAULT 1 COMMENT '状态（0-停用、1-启用、2-已删除）';
