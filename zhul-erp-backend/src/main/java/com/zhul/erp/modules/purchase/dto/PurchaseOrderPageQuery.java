package com.zhul.erp.modules.purchase.dto;

import lombok.Data;

import java.time.LocalDate;

/** 采购订单列表查询 */
@Data
public class PurchaseOrderPageQuery {
    private Integer page;
    private Integer pageSize;
    /** 采购订单编号、供应商、型号、订单编号 */
    private String keyword;
    /** 1-草稿、2-已下单、3-已取消 */
    private Integer status;
    /** 发货进度：UNSHIPPED、PARTIAL、SHIPPED、RECEIVED、OVERDUE（逾期未发）、OPEN（未完成：已下单、货还没全部入库） */
    private String shipProgress;
    private Long supplierId;
    private Long purchaserId;
    /** 1-现货、2-期货 */
    private Integer stockType;
    /** 下单日期范围（草稿没有下单日期，有范围时不列出） */
    /** 付款状态筛选：UNPAID 未付、PARTIAL 部分付款、PAID 已付清、CREDIT 有欠款 */
    private String payStatus;
    /** 开票状态：NONE 不开票、PENDING 待开票、DONE 已开票、OVERDUE 开票逾期 */
    private String invoiceStatus;
    private LocalDate orderFrom;
    private LocalDate orderTo;
    /** itemCount / totalQuantity / totalAmount / bargainAmount / expectedShipDate */
    private String sortField;
    /** ascend / descend */
    private String sortOrder;
}
