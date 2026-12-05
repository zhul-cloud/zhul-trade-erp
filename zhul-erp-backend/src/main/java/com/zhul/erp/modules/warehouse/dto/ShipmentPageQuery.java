package com.zhul.erp.modules.warehouse.dto;

import lombok.Data;
import java.time.LocalDate;

/** 供应商发货列表 / 采购入库待收货的查询 */
@Data
public class ShipmentPageQuery {
    private Integer page;
    private Integer pageSize;
    /** 发货单号、采购订单号、快递单号、型号、采购对象 */
    private String keyword;
    private Integer status;
    private LocalDate shipFrom;
    private LocalDate shipTo;
    /** 供应商：发货单没有供应商字段，按所属采购订单的供应商筛（供应商详情的往来单据、带 supplierId 打开列表） */
    private Long supplierId;
}
