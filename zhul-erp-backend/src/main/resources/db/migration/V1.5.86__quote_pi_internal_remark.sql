-- 报价单、PI 的内部备注（openspec quote-pi-inquiry-docs，UI-139 第 8 批）：只在系统内显示，不印在单据上，
-- 整张单据一份、不随版本复制。旧数据默认空串，不需要回填。新增列，可回退（删列即可，回退脚本见 sql/build/rollback）。
ALTER TABLE `quotation`
    ADD COLUMN `internal_remark` varchar(500) NOT NULL DEFAULT '' COMMENT '内部备注（只在系统内显示，不印在报价单上，不随版本变化）' AFTER `remark`;

ALTER TABLE `proforma_invoice`
    ADD COLUMN `internal_remark` varchar(500) NOT NULL DEFAULT '' COMMENT '内部备注（只在系统内显示，不印在 PI 上，不随版本变化）' AFTER `close_note`;
