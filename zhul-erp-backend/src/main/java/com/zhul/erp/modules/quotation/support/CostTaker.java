package com.zhul.erp.modules.quotation.support;

import com.zhul.erp.modules.inquiry.customerinquiry.entity.CustomerInquiryDO;
import com.zhul.erp.modules.inquiry.customerinquiry.repository.CustomerInquiryMapper;
import com.zhul.erp.modules.inquiry.item.entity.InquiryItemDO;
import com.zhul.erp.modules.inquiry.item.repository.InquiryItemMapper;
import com.zhul.erp.modules.inquiry.sourcing.entity.SourcingQuoteDO;
import com.zhul.erp.modules.inquiry.sourcing.repository.SourcingQuoteMapper;
import com.zhul.erp.modules.inquiry.support.PriceKeys;
import com.zhul.erp.modules.quotation.constants.QuotationConstants;
import com.zhul.erp.modules.quotation.entity.QuotationItemDO;
import com.zhul.erp.modules.system.service.DictItemService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 报价单取用型号当前的采购成本价（spec quotation/quotation「取用新成本价」）。
 * 只改传入的型号行对象：引用的回价、成本价、货况、货期、有货标记、建议毛利率与定价提示；售价由调用方按定价方式重算。
 */
@Component
@RequiredArgsConstructor
public class CostTaker {

    private final InquiryItemMapper itemMapper;
    private final CustomerInquiryMapper inquiryMapper;
    private final SourcingQuoteMapper quoteMapper;
    private final PricingSettings pricingSettings;
    private final PriceKeys priceKeys;
    private final DictItemService dictItemService;

    /** 一行可以取用的新成本价，连同重算建议毛利率要用的来源资料 */
    public record NewCost(SourcingQuoteDO quote, Integer lifecycle, boolean urgent) {
    }

    /** 报价行 ID → 新成本价；行引用的回价就是当前采购成本价，或当前没有成本价的不返回 */
    public Map<Long, NewCost> changed(Collection<QuotationItemDO> lines) {
        Set<Long> itemIds = lines.stream().map(QuotationItemDO::getInquiryItemId).filter(Objects::nonNull).collect(Collectors.toSet());
        if (itemIds.isEmpty()) {
            return Map.of();
        }
        Map<Long, InquiryItemDO> items = itemMapper.selectBatchIds(itemIds).stream()
                .filter(i -> i.getDeletedAt() == null && i.getSelectedQuoteId() != null)
                .collect(Collectors.toMap(InquiryItemDO::getId, i -> i));
        List<QuotationItemDO> stale = lines.stream().filter(l -> {
            InquiryItemDO i = items.get(l.getInquiryItemId());
            return i != null && !Objects.equals(i.getSelectedQuoteId(), l.getCostQuoteId());
        }).toList();
        if (stale.isEmpty()) {
            return Map.of();
        }
        Map<Long, SourcingQuoteDO> quotes = quoteMapper.selectBatchIds(stale.stream()
                        .map(l -> items.get(l.getInquiryItemId()).getSelectedQuoteId()).collect(Collectors.toSet())).stream()
                .filter(CostTaker::usable).collect(Collectors.toMap(SourcingQuoteDO::getId, q -> q));
        Map<Long, CustomerInquiryDO> inquiries = inquiryMapper.selectBatchIds(stale.stream()
                        .map(l -> items.get(l.getInquiryItemId()).getCustomerInquiryId()).collect(Collectors.toSet())).stream()
                .collect(Collectors.toMap(CustomerInquiryDO::getId, i -> i));
        Map<Long, NewCost> out = new HashMap<>();
        for (QuotationItemDO l : stale) {
            InquiryItemDO i = items.get(l.getInquiryItemId());
            SourcingQuoteDO q = quotes.get(i.getSelectedQuoteId());
            CustomerInquiryDO inquiry = inquiries.get(i.getCustomerInquiryId());
            if (q != null) {
                out.put(l.getId(), new NewCost(q, i.getLifecycle(), inquiry != null && Objects.equals(inquiry.getUrgent(), 1)));
            }
        }
        return out;
    }

    /** 保存时锁住要取用的回价：采购正在删除它时等对方结束，已删除的返回 false */
    public boolean lock(Long quoteId) {
        SourcingQuoteDO q = quoteMapper.lockById(quoteId);
        return q != null && usable(q);
    }

    /** 把新成本价套到各行上；costs 的键为报价行 ID，没有的行不动 */
    public void take(Collection<QuotationItemDO> lines, Map<Long, NewCost> costs, int tenantId) {
        if (costs.isEmpty()) {
            return;
        }
        PricingStrategy strategy = pricingSettings.load(tenantId);
        Map<Integer, String> conditionNames = dictItemService.intLabels(QuotationConstants.DICT_CONDITION);
        Set<String> premiumKeys = strategy.premiumBrands().stream().map(b -> priceKeys.brand(b).brandKey()).collect(Collectors.toSet());
        for (QuotationItemDO line : lines) {
            NewCost c = costs.get(line.getId());
            if (c == null) {
                continue;
            }
            line.setCostQuoteId(c.quote().getId());
            line.setCostPrice(c.quote().getUnitPriceCny());
            line.setItemCondition(Objects.requireNonNullElse(c.quote().getItemCondition(), 0));
            line.setLeadTime(Objects.requireNonNullElse(c.quote().getLeadTime(), 0));
            line.setNoStock(0);
            line.setNoStockReason(QuotationConstants.NO_STOCK_NONE);
            line.setNoStockNote("");
            QuotationPricing.Suggestion s = QuotationPricing.suggest(line.getItemCondition(), line.getCostPrice(), strategy, conditionNames);
            line.setSuggestedMargin(s.marginRate());
            line.setSuggestBasis(s.basis());
            line.setFloorMargin(s.floorRate());
            line.setHints(String.join(",", QuotationPricing.hints(strategy, s, c.lifecycle(), c.urgent(),
                    premiumKeys.contains(line.getBrandKey()))));
        }
    }

    private static boolean usable(SourcingQuoteDO q) {
        return q.getDeletedAt() == null && !Objects.equals(q.getNoStock(), 1) && q.getUnitPriceCny() != null;
    }
}
