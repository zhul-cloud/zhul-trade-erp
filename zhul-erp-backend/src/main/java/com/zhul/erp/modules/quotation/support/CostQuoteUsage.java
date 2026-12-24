package com.zhul.erp.modules.quotation.support;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.modules.quotation.entity.QuotationDO;
import com.zhul.erp.modules.quotation.entity.QuotationItemDO;
import com.zhul.erp.modules.quotation.repository.QuotationItemMapper;
import com.zhul.erp.modules.quotation.repository.QuotationMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/** 哪些询价记录已被报价单用作成本价（含草稿、历史版本） */
@Component
@RequiredArgsConstructor
public class CostQuoteUsage {

    private final QuotationItemMapper itemMapper;
    private final QuotationMapper quotationMapper;

    /** 询价记录 ID → 引用它的报价单编号（取一张）；没被引用的不返回 */
    public Map<Long, String> quotationNos(Collection<Long> quoteIds) {
        if (quoteIds.isEmpty()) {
            return Map.of();
        }
        List<QuotationItemDO> rows = itemMapper.selectList(new LambdaQueryWrapper<QuotationItemDO>()
                .select(QuotationItemDO::getCostQuoteId, QuotationItemDO::getQuotationId)
                .in(QuotationItemDO::getCostQuoteId, quoteIds)
                .isNull(QuotationItemDO::getDeletedAt)
                .orderByAsc(QuotationItemDO::getId));
        if (rows.isEmpty()) {
            return Map.of();
        }
        Map<Long, String> nos = quotationMapper.selectList(new LambdaQueryWrapper<QuotationDO>()
                        .select(QuotationDO::getId, QuotationDO::getQuotationNo)
                        .in(QuotationDO::getId, rows.stream().map(QuotationItemDO::getQuotationId).collect(Collectors.toSet()))
                        .isNull(QuotationDO::getDeletedAt))
                .stream().collect(Collectors.toMap(QuotationDO::getId, QuotationDO::getQuotationNo));
        Map<Long, String> out = new HashMap<>();
        for (QuotationItemDO r : rows) {
            String no = nos.get(r.getQuotationId());
            if (no != null) {
                out.putIfAbsent(r.getCostQuoteId(), no);
            }
        }
        return out;
    }
}
