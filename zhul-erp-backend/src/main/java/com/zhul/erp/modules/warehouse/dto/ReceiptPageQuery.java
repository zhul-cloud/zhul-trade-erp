package com.zhul.erp.modules.warehouse.dto;

import lombok.Data;
import java.time.LocalDate;

/** 已入库列表的查询 */
@Data
public class ReceiptPageQuery {
    private Integer page;
    private Integer pageSize;
    /** 采购入库单号、发货单号、采购订单号、快递单号、型号、采购对象 */
    private String keyword;
    private Integer status;
    private LocalDate receivedFrom;
    private LocalDate receivedTo;
    /** 供应商：入库单按所属采购订单的供应商筛（供应商详情的往来单据、带 supplierId 打开列表） */
    private Long supplierId;
}
