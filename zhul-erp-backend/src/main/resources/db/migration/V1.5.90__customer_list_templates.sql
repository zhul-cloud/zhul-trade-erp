-- 交付跟进的两份客户清单进入「单据模板」：到货清单（6）、发货清单（7）
-- 平台租户（0）内置 V1 并设为默认；V1 就是原来的页头版式（不带公司抬头），租户上传本公司版本后可加抬头与 Logo
INSERT INTO `document_template_version` (`tenant_id`, `doc_type`, `version_no`, `note`, `file_key`, `file_name`, `content`, `builtin`, `create_by`, `update_by`)
SELECT 0, v.t, 1, v.note, v.fk, v.fn, NULL, 1, 'sys', 'sys' FROM (
    SELECT 6 AS t, '系统示例（不带公司抬头）' AS note, 'classpath:document-template/arrival-list-v1.xlsx' AS fk, 'arrival-list-v1.xlsx' AS fn
    UNION ALL SELECT 7, '系统示例（不带公司抬头）', 'classpath:document-template/shipping-list-v1.xlsx', 'shipping-list-v1.xlsx'
) v
WHERE NOT EXISTS (SELECT 1 FROM `document_template_version` x WHERE x.tenant_id = 0 AND x.doc_type = v.t AND x.version_no = 1);

INSERT INTO `document_template` (`tenant_id`, `doc_type`, `default_version_id`, `create_by`, `update_by`)
SELECT 0, v.doc_type, v.id, 'sys', 'sys' FROM `document_template_version` v
WHERE v.tenant_id = 0 AND v.version_no = 1 AND v.doc_type IN (6, 7)
  AND NOT EXISTS (SELECT 1 FROM `document_template` x WHERE x.tenant_id = 0 AND x.doc_type = v.doc_type);

ALTER TABLE `document_template`
    MODIFY COLUMN `doc_type` tinyint(2) NOT NULL DEFAULT 1 COMMENT '单据类型（1-报价单、2-形式发票PI、3-商业发票CI、4-装箱单PL、5-文字报价、6-到货清单、7-发货清单）';
