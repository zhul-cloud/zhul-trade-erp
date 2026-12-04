package com.zhul.erp.modules.masterdata.service;

import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.security.PermissionChecker;
import com.zhul.erp.modules.finance.dto.PaymentQuery;
import com.zhul.erp.modules.finance.service.PayableQueryService;
import com.zhul.erp.modules.finance.service.PaymentService;
import com.zhul.erp.modules.masterdata.dto.SupplierDealingsSummaryVO;
import com.zhul.erp.modules.masterdata.entity.SupplierDO;
import com.zhul.erp.modules.masterdata.repository.SupplierMapper;
import com.zhul.erp.modules.purchase.dto.PurchaseOrderPageQuery;
import com.zhul.erp.modules.purchase.purchasereturn.dto.PurchaseReturnQuery;
import com.zhul.erp.modules.purchase.purchasereturn.service.PurchaseReturnService;
import com.zhul.erp.modules.purchase.service.PurchaseOrderService;
import com.zhul.erp.modules.warehouse.constants.WarehouseConstants;
import com.zhul.erp.modules.warehouse.dto.ReceiptPageQuery;
import com.zhul.erp.modules.warehouse.dto.ShipmentPageQuery;
import com.zhul.erp.modules.warehouse.service.ReceiptService;
import com.zhul.erp.modules.warehouse.service.ShipmentService;
import com.zhul.erp.modules.warehouse.support.ShipProgress;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

/**
 * 供应商详情的往来单据汇总（UI-139 第 4 批，原型 R46 方案 B）。
 * 每类单据只在当前用户能访问对应列表菜单时统计；数量直接调各列表服务的 count（筛选条件、数据权限与列表同一套），不放宽权限。
 * 只读，不开事务；各项分别查询。
 */
@Service
@RequiredArgsConstructor
public class SupplierDealingsService {

    static final String MENU_ORDERS = "/purchase/orders";
    static final String MENU_SHIPMENTS = "/purchase/shipments";
    static final String MENU_RECEIPTS = "/warehouse/receipts";
    static final String MENU_PAYMENTS = "/finance/payments";
    static final String MENU_RETURNS = "/purchase/returns";
    static final String MENU_PAYABLES = "/finance/payables";
    /** 采购订单列表付款筛选「有欠款」 */
    private static final String PAY_CREDIT = "CREDIT";

    private final SupplierMapper supplierMapper;
    private final PermissionChecker perm;
    private final PurchaseOrderService orders;
    private final ShipmentService shipments;
    private final ReceiptService receipts;
    private final PaymentService payments;
    private final PurchaseReturnService returns;
    private final PayableQueryService payables;

    public SupplierDealingsSummaryVO summary(Long supplierId) {
        SupplierDO supplier = supplierMapper.selectById(supplierId);
        if (supplier == null || supplier.getDeletedAt() != null) {
            throw new BizException("供应商不存在");
        }
        SupplierDealingsSummaryVO vo = new SupplierDealingsSummaryVO();
        boolean canOrders = perm.canAccessMenu(MENU_ORDERS);
        if (canOrders) {
            vo.setPurchaseOrders(orders.count(orderQuery(supplierId, null, null)));
            vo.setOpenOrders(orders.count(orderQuery(supplierId, ShipProgress.OPEN, null)));
            vo.setCreditOrders(orders.count(orderQuery(supplierId, null, PAY_CREDIT)));
        }
        if (perm.canAccessMenu(MENU_SHIPMENTS)) {
            ShipmentPageQuery q = new ShipmentPageQuery();
            q.setSupplierId(supplierId);
            vo.setShipments(shipments.count(q));
            q.setStatus(WarehouseConstants.SHIP_IN_TRANSIT);
            vo.setInTransitShipments(shipments.count(q));
        }
        if (perm.canAccessMenu(MENU_RECEIPTS)) {
            ReceiptPageQuery q = new ReceiptPageQuery();
            q.setSupplierId(supplierId);
            vo.setReceipts(receipts.count(q));
        }
        if (perm.canAccessMenu(MENU_PAYMENTS)) {
            PaymentQuery q = new PaymentQuery();
            q.setSupplierId(supplierId);
            long valid = payments.count(q);
            q.setShowVoid(true);
            vo.setPayments(valid);
            vo.setVoidPayments(payments.count(q) - valid);
        }
        if (perm.canAccessMenu(MENU_RETURNS)) {
            PurchaseReturnQuery q = new PurchaseReturnQuery();
            q.setSupplierId(supplierId);
            vo.setPurchaseReturns(returns.count(q));
        }
        // 未付：有应付管理的算这家供应商的全部应付；只有采购订单菜单的，只算自己数据权限内采购订单的应付（同采购订单详情的付款面板）
        if (perm.canAccessMenu(MENU_PAYABLES)) {
            vo.setUnpaid(money(payables.unpaidBySupplier(supplierId, null)));
        } else if (canOrders) {
            vo.setUnpaid(money(payables.unpaidBySupplier(supplierId, orders.visibleIdsOfSupplier(supplierId))));
        }
        return vo;
    }

    private static PurchaseOrderPageQuery orderQuery(Long supplierId, String shipProgress, String payStatus) {
        PurchaseOrderPageQuery q = new PurchaseOrderPageQuery();
        q.setSupplierId(supplierId);
        q.setShipProgress(shipProgress);
        q.setPayStatus(payStatus);
        return q;
    }

    private static List<SupplierDealingsSummaryVO.Money> money(Map<String, BigDecimal> byCurrency) {
        return byCurrency.entrySet().stream().map(e -> {
            SupplierDealingsSummaryVO.Money m = new SupplierDealingsSummaryVO.Money();
            m.setCurrencyCode(e.getKey());
            m.setAmount(e.getValue());
            return m;
        }).toList();
    }
}
