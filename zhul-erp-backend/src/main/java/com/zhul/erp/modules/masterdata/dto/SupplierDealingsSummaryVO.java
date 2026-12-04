package com.zhul.erp.modules.masterdata.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import lombok.Data;

import java.math.BigDecimal;
import java.util.List;

/**
 * 供应商详情的往来单据汇总（UI-139 第 4 批，原型 R46 方案 B）：页头的「未付」「在途订单」与各视图页签的数量。
 * 某类单据没有查看权限时对应字段为 null（前端不显示该页签），口径与各自列表的默认视图一致。
 * 全局配置不输出 null 字段，这里显式输出：「没有权限 = null」是接口契约，前端据此去掉页签和页头项。
 */
@Data
@JsonInclude(JsonInclude.Include.ALWAYS)
public class SupplierDealingsSummaryVO {

    /** 采购订单张数（全部状态，按数据权限）；没有采购订单菜单时为 null */
    private Long purchaseOrders;
    /** 在途订单：已下单、货还没全部入库（未发货 + 部分发货 + 已发货），同采购订单列表发货进度筛选 OPEN */
    private Long openOrders;
    /** 有欠款的采购订单（同采购订单列表付款筛选「有欠款」） */
    private Long creditOrders;
    /** 发货单张数（含已作废，同发货跟踪列表默认视图，按数据权限）；没有发货跟踪菜单时为 null */
    private Long shipments;
    /** 在途的发货单 */
    private Long inTransitShipments;
    /** 采购入库单张数；没有入库验收菜单时为 null */
    private Long receipts;
    /** 付款单张数（不含已作废，同付款列表默认视图）；没有付款管理菜单时为 null */
    private Long payments;
    /** 已作废的付款单 */
    private Long voidPayments;
    /** 采购退货单张数（全部状态，按数据权限）；没有采购退货菜单时为 null */
    private Long purchaseReturns;
    /** 未付合计，按币种（只列大于 0 的）；没有应付管理、也没有采购订单菜单时为 null */
    private List<Money> unpaid;

    @Data
    public static class Money {
        private String currencyCode;
        private BigDecimal amount;
    }
}
