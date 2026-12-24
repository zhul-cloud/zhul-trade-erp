package com.zhul.erp.modules.quotation.support;

import com.zhul.erp.modules.quotation.constants.QuotationConstants;
import com.zhul.erp.modules.quotation.entity.QuotationDO;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * 型号报给客户之后、开 PI 之前，采购能不能补充新渠道价、改选成本价（spec inquiry/sourcing-quote「报价后补充新渠道价」）。
 * 型号在至少一张「已发送」或「未成交」、且没有生效中 PI 的报价单当前有效版本里就可以。
 * 询盘取消、历史迁移由调用方按询盘判断。
 */
@Component
@RequiredArgsConstructor
public class PostQuoteGate {

    private static final List<Integer> OPEN_STATUSES = List.of(QuotationConstants.STATUS_SENT, QuotationConstants.STATUS_LOST);

    private final QuotationLocks locks;
    private final QuotationPis pis;

    /** 已报给客户的型号能否补充：reason 只在不可以时有值 */
    public record State(boolean allowed, String reason) {
    }

    /** 只返回已报给客户的型号；没报出的不在结果里 */
    public Map<Long, State> of(Collection<Long> inquiryItemIds) {
        Map<Long, List<QuotationDO>> quoted = locks.quotationsByItem(inquiryItemIds, QuotationConstants.ITEM_LOCKING_STATUSES);
        if (quoted.isEmpty()) {
            return Map.of();
        }
        Map<Long, QuotationPis.Brief> active = pis.activeOf(quoted.values().stream().flatMap(List::stream)
                .map(QuotationDO::getId).distinct().toList());
        Map<Long, State> out = new HashMap<>(quoted.size() * 2);
        quoted.forEach((itemId, list) -> out.put(itemId, state(list, active)));
        return out;
    }

    private static State state(List<QuotationDO> quotations, Map<Long, QuotationPis.Brief> active) {
        if (quotations.stream().anyMatch(q -> OPEN_STATUSES.contains(q.getStatus()) && !active.containsKey(q.getId()))) {
            return new State(true, "");
        }
        return quotations.stream().map(q -> active.get(q.getId())).filter(Objects::nonNull).findFirst()
                .map(pi -> new State(false, "已开 PI " + pi.piNo() + "，新谈的价格请在采购订单上修改"))
                .orElseGet(() -> new State(false, "报价单已成交，新谈的价格请在采购订单上修改"));
    }
}
