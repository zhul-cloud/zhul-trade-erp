package com.zhul.erp.modules.inquiry.sourcing.support;

import com.zhul.erp.modules.inquiry.customerinquiry.repository.CustomerInquiryMapper;
import com.zhul.erp.modules.inquiry.item.entity.InquiryItemDO;
import com.zhul.erp.modules.inquiry.item.repository.InquiryItemMapper;
import com.zhul.erp.modules.inquiry.sourcing.entity.SourcingQuoteDO;
import com.zhul.erp.modules.inquiry.sourcing.repository.SourcingQuoteMapper;
import com.zhul.erp.modules.quotation.support.QuotationLocks;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 已报给客户的型号，采购成本价变化后通知询盘负责人（spec system/notification「型号有新成本价」）。
 * 用法：改动前 {@link #before} 记下成本价，重算之后调用 {@link #notifyChanged}；金额没变、没报给客户的不通知。
 */
@Component
@RequiredArgsConstructor
public class CostChanges {

    private final InquiryItemMapper itemMapper;
    private final SourcingQuoteMapper quoteMapper;
    private final CustomerInquiryMapper inquiryMapper;
    private final QuotationLocks quotationLocks;
    private final SourcingNotices notices;

    /** 型号 → 当前采购成本价（人民币不含税），没有成本价时值为 null */
    public Map<Long, BigDecimal> before(Collection<Long> itemIds) {
        return costs(itemMapper.selectBatchIds(itemIds));
    }

    /** itemIds 须属于同一张询盘 */
    public void notifyChanged(Long inquiryId, Map<Long, BigDecimal> before) {
        if (before.isEmpty()) {
            return;
        }
        List<InquiryItemDO> items = itemMapper.selectBatchIds(before.keySet());
        Map<Long, BigDecimal> after = costs(items);
        List<InquiryItemDO> changed = items.stream().filter(i -> !same(before.get(i.getId()), after.get(i.getId()))).toList();
        if (changed.isEmpty()) {
            return;
        }
        Set<Long> quoted = quotationLocks.lockedItemIds(changed.stream().map(InquiryItemDO::getId).toList());
        List<Long> ids = new ArrayList<>();
        List<String> texts = new ArrayList<>();
        for (InquiryItemDO i : changed) {
            if (quoted.contains(i.getId())) {
                ids.add(i.getId());
                texts.add(i.getConfirmedModel() + " " + money(before.get(i.getId())) + " → " + money(after.get(i.getId())));
            }
        }
        if (!ids.isEmpty()) {
            notices.costChanged(inquiryMapper.selectById(inquiryId), ids, String.join("、", texts));
        }
    }

    private Map<Long, BigDecimal> costs(Collection<InquiryItemDO> items) {
        List<Long> quoteIds = items.stream().map(InquiryItemDO::getSelectedQuoteId).filter(Objects::nonNull).toList();
        Map<Long, BigDecimal> prices = quoteIds.isEmpty() ? Map.of() : quoteMapper.selectBatchIds(quoteIds).stream()
                .filter(q -> q.getUnitPriceCny() != null)
                .collect(Collectors.toMap(SourcingQuoteDO::getId, SourcingQuoteDO::getUnitPriceCny));
        Map<Long, BigDecimal> out = new HashMap<>(items.size() * 2);
        items.forEach(i -> out.put(i.getId(), i.getSelectedQuoteId() == null ? null : prices.get(i.getSelectedQuoteId())));
        return out;
    }

    private static boolean same(BigDecimal a, BigDecimal b) {
        return a == null || b == null ? a == b : a.compareTo(b) == 0;
    }

    private static String money(BigDecimal v) {
        return v == null ? "无" : "¥" + v.setScale(2, java.math.RoundingMode.HALF_UP).toPlainString();
    }
}
