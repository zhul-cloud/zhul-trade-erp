package com.zhul.erp.modules.lead.support;

import com.zhul.erp.modules.lead.dto.LeadAccuracyVO;
import com.zhul.erp.modules.lead.entity.LeadDO;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.function.Predicate;
import java.util.stream.Collectors;

/** 建议准确率的计算（spec crm/lead-intake「建议准确率」）：比例按 HALF_UP 保留一位小数 */
public final class LeadAccuracy {

    private LeadAccuracy() {
    }

    /** 各渠道按数量倒序，最后一行为合计；没有数据时只有合计 */
    public static List<LeadAccuracyVO> of(List<LeadDO> handled) {
        Map<Integer, List<LeadDO>> byChannel = handled.stream().collect(Collectors.groupingBy(LeadDO::getChannel));
        List<LeadAccuracyVO> out = new ArrayList<>(byChannel.entrySet().stream()
                .map(e -> row(e.getKey(), e.getValue()))
                .sorted(Comparator.comparingInt(LeadAccuracyVO::total).reversed().thenComparingInt(LeadAccuracyVO::channel))
                .toList());
        out.add(row(LeadAccuracyVO.TOTAL, handled));
        return out;
    }

    private static LeadAccuracyVO row(int channel, List<LeadDO> rows) {
        // 系统没给负责人、由分配人指定的，不计入负责人一项
        List<LeadDO> owned = rows.stream().filter(l -> l.getSuggestOwnerId() != null && l.getSuggestOwnerId() > 0).toList();
        return new LeadAccuracyVO(channel, rows.size(),
                rate(rows, l -> l.getActionChanged() == 0), rate(rows, l -> l.getCustomerChanged() == 0),
                rate(owned, l -> l.getOwnerChanged() == 0),
                rate(rows, l -> l.getActionChanged() == 0 && l.getCustomerChanged() == 0 && l.getOwnerChanged() == 0));
    }

    private static BigDecimal rate(List<LeadDO> rows, Predicate<LeadDO> kept) {
        if (rows.isEmpty()) {
            return null;
        }
        long n = rows.stream().filter(kept).count();
        return BigDecimal.valueOf(n * 100).divide(BigDecimal.valueOf(rows.size()), 1, RoundingMode.HALF_UP);
    }
}
