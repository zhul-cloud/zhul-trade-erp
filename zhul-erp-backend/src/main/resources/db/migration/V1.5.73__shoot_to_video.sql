-- openspec shoot-to-video：拍摄任务完成后营销实拍进入视频任务；营销实拍默认用于发品

ALTER TABLE `product_video_material`
    ADD COLUMN `source_attachment_id` bigint(20) NOT NULL DEFAULT 0 COMMENT '来源营销实拍的附件ID（biz_attachment.id，归属类型 SHOOT）；0 表示运营在视频任务上传' AFTER `attachment_id`,
    ADD KEY `idx_source_attachment_id` (`source_attachment_id`);

-- 已有的可发客户的营销实拍一起勾上「用于发品」（类别 9-营销实拍）
UPDATE `media_item`
SET `for_listing` = 1, `update_time` = NOW(), `update_by` = 'sys'
WHERE `category` = 9 AND `can_send` = 1 AND `for_listing` = 0 AND `deleted_at` IS NULL;
