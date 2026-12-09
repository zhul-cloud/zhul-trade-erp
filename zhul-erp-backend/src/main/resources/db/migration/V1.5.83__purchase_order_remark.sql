-- 采购订单表头备注（audit BUS-120）：单据都要有备注，原来采购订单只有型号备注。新增列，可回退（删列即可）。
ALTER TABLE `purchase_order`
    ADD COLUMN `remark` varchar(500) NOT NULL DEFAULT '' COMMENT '备注' AFTER `contract_amount`;
