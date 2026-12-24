package com.zhul.erp.modules.quotation.support;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.modules.sales.constants.SalesConstants;
import com.zhul.erp.modules.sales.entity.PiItemDO;
import com.zhul.erp.modules.sales.entity.ProformaInvoiceDO;
import com.zhul.erp.modules.sales.repository.PiItemMapper;
import com.zhul.erp.modules.sales.repository.ProformaInvoiceMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/** 由报价单开出的 PI：报价单已开出未作废的 PI 时不能出新版本（在 PI 上修改） */
@Component
@RequiredArgsConstructor
public class QuotationPis {

    private final PiItemMapper piItemMapper;
    private final ProformaInvoiceMapper piMapper;

    public record Brief(Long id, String piNo) {
    }

    /** 引用该报价单、未作废也未关闭的 PI（取编号最早的一张），没有时为空 */
    public Brief activeOf(Long quotationId) {
        return activeOf(List.of(quotationId)).get(quotationId);
    }

    /** 报价单 ID → 引用它、未作废也未关闭的 PI（取编号最早的一张）；没有的不返回 */
    public Map<Long, Brief> activeOf(Collection<Long> quotationIds) {
        if (quotationIds.isEmpty()) {
            return Map.of();
        }
        List<PiItemDO> rows = piItemMapper.selectList(new LambdaQueryWrapper<PiItemDO>()
                .select(PiItemDO::getPiId, PiItemDO::getQuotationId)
                .in(PiItemDO::getQuotationId, quotationIds)
                .isNull(PiItemDO::getDeletedAt));
        if (rows.isEmpty()) {
            return Map.of();
        }
        Map<Long, Brief> pis = piMapper.selectList(new LambdaQueryWrapper<ProformaInvoiceDO>()
                        .select(ProformaInvoiceDO::getId, ProformaInvoiceDO::getPiNo)
                        .in(ProformaInvoiceDO::getId, rows.stream().map(PiItemDO::getPiId).collect(Collectors.toSet()))
                        .notIn(ProformaInvoiceDO::getStatus, SalesConstants.PI_VOID, SalesConstants.PI_CLOSED)
                        .isNull(ProformaInvoiceDO::getDeletedAt))
                .stream().collect(Collectors.toMap(ProformaInvoiceDO::getId, p -> new Brief(p.getId(), p.getPiNo())));
        Map<Long, Brief> out = new HashMap<>();
        for (PiItemDO r : rows) {
            Brief pi = pis.get(r.getPiId());
            if (pi != null) {
                out.merge(r.getQuotationId(), pi, (a, b) -> a.id() <= b.id() ? a : b);
            }
        }
        return out;
    }
}
