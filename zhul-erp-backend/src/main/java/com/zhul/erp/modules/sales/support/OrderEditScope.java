package com.zhul.erp.modules.sales.support;

import com.zhul.erp.modules.logistics.support.LogisticsQty;
import com.zhul.erp.modules.purchase.support.RequirementQty;
import com.zhul.erp.modules.sales.entity.SalesOrderItemDO;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 修改订单时每个型号能改什么（openspec sales-order-edit-before-payment D4）：已出库（交货代、出运、出库中）的不能改，
 * 已向供应商下单的只能改单价，其余价格、数量、删除都可以。订单详情、PI 新版本编辑页、发送同步共用这一个口径。
 */
@Component
@RequiredArgsConstructor
public class OrderEditScope {

    /** 不能改 */
    public static final int NONE = 0;
    /** 只能改单价 */
    public static final int PRICE = 1;
    /** 价格、数量、删除都可以 */
    public static final int ALL = 2;

    private final RequirementQty requirementQty;
    private final LogisticsQty logisticsQty;

    public Map<Long, Integer> of(Collection<Long> soItemIds) {
        List<Long> ids = soItemIds.stream().distinct().toList();
        Map<Long, RequirementQty.Qty> placed = requirementQty.bySoItem(ids);
        Map<Long, LogisticsQty.Qty> out = logisticsQty.bySoItem(ids);
        Map<Long, Integer> scope = new HashMap<>(ids.size() * 2 + 1);
        for (Long id : ids) {
            if (out.getOrDefault(id, LogisticsQty.Qty.ZERO).occupied() > 0) {
                scope.put(id, NONE);
            } else if (placed.getOrDefault(id, RequirementQty.Qty.ZERO).ordered() > 0) {
                scope.put(id, PRICE);
            } else {
                scope.put(id, ALL);
            }
        }
        return scope;
    }

    /** 型号行对应关系：按询盘型号（报价单出过新版本也能对上），没有询盘型号的按报价行 */
    public static String lineKey(Long inquiryItemId, Long quotationItemId) {
        return inquiryItemId != null ? "i" + inquiryItemId : "q" + quotationItemId;
    }

    public static String lineKey(SalesOrderItemDO i) {
        return lineKey(i.getInquiryItemId(), i.getQuotationItemId());
    }
}
