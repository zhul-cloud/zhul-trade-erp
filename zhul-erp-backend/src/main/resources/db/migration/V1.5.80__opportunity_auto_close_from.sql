-- 12-04 反馈第 6 条：重新打开的商机从重新打开当天起算 20 天，不再按首次接触日当晚又被自动结束
-- 回退：ALTER TABLE `opportunity` DROP COLUMN `auto_close_from`;
ALTER TABLE `opportunity`
    ADD COLUMN `auto_close_from` date NULL COMMENT '超期自动结束的起算日：空表示从首次接触日起算；重新打开时记为当天' AFTER `closed_at`;
