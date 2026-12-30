package com.zhul.erp.modules.finance.support;

import com.zhul.erp.common.utils.MoneyText;
import com.zhul.erp.modules.finance.constants.FinanceConstants;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Collectors;

/**
 * 订单汇兑差异与最终 / 暂估（spec finance/order-profit）。纯计算：差额取差异单明细（入库时已 HALF_UP 两位），这里只相加不再舍入。
 */
public final class OrderFxCalc {

    private OrderFxCalc() {
    }

    /** 一笔要结汇的外币到账：实收净额与已结汇（原币） */
    public record Receipt(String currency, BigDecimal net, BigDecimal settled) {
    }

    /** 从外币账户直接退给客户的金额（原币），这部分不会再结汇 */
    public record Refund(String currency, BigDecimal amount) {
    }

    /** 收款在一张未作废差异单里的差额 */
    public record Difference(String no, Integer status, BigDecimal diffCny) {
    }

    /** 未结汇按币种（只含大于 0 的）；pending 为空就是「最终」 */
    public record Result(BigDecimal diffCny, Map<String, BigDecimal> unsettled, List<String> pending) {
        public boolean finished() {
            return pending.isEmpty();
        }
    }

    /**
     * @param migrated    历史迁移订单：旧系统已完结，一律「最终」
     * @param costPending 订单成本还差的项（已结算时传空）
     */
    public static Result compute(boolean migrated, List<String> costPending, List<Receipt> receipts, List<Refund> refunds,
                                 List<Difference> differences) {
        BigDecimal diff = differences.stream().map(Difference::diffCny).reduce(BigDecimal.ZERO.setScale(2), BigDecimal::add);
        if (migrated) {
            return new Result(diff, Map.of(), List.of());
        }
        Map<String, BigDecimal> left = new TreeMap<>();
        receipts.forEach(r -> left.merge(r.currency(), r.net().subtract(r.settled()), BigDecimal::add));
        refunds.forEach(r -> left.computeIfPresent(r.currency(), (k, v) -> v.subtract(r.amount())));
        left.values().removeIf(v -> v.signum() <= 0);

        List<String> pending = new ArrayList<>(costPending);
        left.forEach((c, v) -> pending.add(MoneyText.of(c, v) + " 还没结汇"));
        String waiting = differences.stream().filter(d -> d.status() == FinanceConstants.DIFF_PENDING).map(Difference::no)
                .distinct().collect(Collectors.joining("、"));
        if (!waiting.isEmpty()) {
            pending.add("汇兑差异单 " + waiting + " 还没确认");
        }
        return new Result(diff, left, pending);
    }
}
