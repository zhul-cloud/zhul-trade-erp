-- 回退 V1.5.108（openspec listing-sheet）。执行前须把「待核实」（status = 7）的任务核实或退回。
DELETE FROM `role_resource` WHERE `resource_id` IN (100143, 110277, 110278);
UPDATE `tenant_package` SET `menu_ids` = (SELECT JSON_ARRAYAGG(j.v) FROM JSON_TABLE(`menu_ids`, '$[*]' COLUMNS (v INT PATH '$')) j WHERE j.v <> 100143)
WHERE `menu_ids` IS NOT NULL AND JSON_VALID(`menu_ids`) AND JSON_CONTAINS(`menu_ids`, '100143');
UPDATE `tenant_package` SET `menu_ids` = (SELECT JSON_ARRAYAGG(j.v) FROM JSON_TABLE(`menu_ids`, '$[*]' COLUMNS (v INT PATH '$')) j WHERE j.v <> 110277)
WHERE `menu_ids` IS NOT NULL AND JSON_VALID(`menu_ids`) AND JSON_CONTAINS(`menu_ids`, '110277');
UPDATE `tenant_package` SET `menu_ids` = (SELECT JSON_ARRAYAGG(j.v) FROM JSON_TABLE(`menu_ids`, '$[*]' COLUMNS (v INT PATH '$')) j WHERE j.v <> 110278)
WHERE `menu_ids` IS NOT NULL AND JSON_VALID(`menu_ids`) AND JSON_CONTAINS(`menu_ids`, '110278');
DELETE FROM `resource` WHERE `id` IN (100143, 110277, 110278);
ALTER TABLE `listing_task`
    DROP COLUMN `submitted_by`,
    DROP COLUMN `submitted_user_id`,
    DROP COLUMN `submitted_at`,
    DROP COLUMN `verified_by`,
    DROP COLUMN `verified_at`,
    DROP COLUMN `store_existing`,
    DROP COLUMN `platform_status`,
    DROP COLUMN `package_estimate`,
    DROP COLUMN `package_updated_at`,
    MODIFY COLUMN `status` tinyint(2) NOT NULL DEFAULT 1 COMMENT '状态（1-待发布、2-已发布、3-已取消、4-发布中、5-已上线待确认、6-资料待补）';
DROP TABLE IF EXISTS `listing_sheet`;
DROP TABLE IF EXISTS `listing_package_default`;
DROP TABLE IF EXISTS `listing_store_template`;
DROP TABLE IF EXISTS `listing_category_map`;
DROP TABLE IF EXISTS `listing_platform_attribute`;
DROP TABLE IF EXISTS `listing_platform_category`;
DELETE FROM `flyway_schema_history` WHERE `version` = '1.5.108';
