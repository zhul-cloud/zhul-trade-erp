package com.zhul.erp.modules.finance;

import com.zhul.erp.modules.finance.support.OrderFxCalc;
import com.zhul.erp.modules.finance.support.OrderFxCalc.Difference;
import com.zhul.erp.modules.finance.support.OrderFxCalc.Receipt;
import com.zhul.erp.modules.finance.support.OrderFxCalc.Refund;
import com.zhul.erp.modules.finance.support.OrderFxCalc.Result;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** spec finance/order-profit「结汇后利润」「最终与暂估」 */
class OrderFxCalcTest {

    private static Receipt usd(String net, String settled) {
        return new Receipt("USD", new BigDecimal(net), new BigDecimal(settled));
    }

    private static Refund refund(String currency, String amount) {
        return new Refund(currency, new BigDecimal(amount));
    }

    private static Difference diff(String no, int status, String cny) {
        return new Difference(no, status, new BigDecimal(cny));
    }

    private static Result compute(List<Receipt> receipts, List<Refund> refunds, List<Difference> diffs) {
        return OrderFxCalc.compute(false, List.of(), receipts, refunds, diffs);
    }

    @Test
    void 没有外币收款_成本已确定_最终() {
        Result r = compute(List.of(), List.of(), List.of());
        assertTrue(r.finished());
        assertEquals(new BigDecimal("0.00"), r.diffCny());
    }

    @Test
    void 全部结汇且差异单已确认_最终_正负相加() {
        Result r = compute(List.of(usd("100", "100"), usd("50", "50")), List.of(),
                List.of(diff("HD1", 2, "12.34"), diff("HD2", 2, "-20.00")));
        assertTrue(r.finished());
        assertEquals(new BigDecimal("-7.66"), r.diffCny());
    }

    @Test
    void 部分结汇_差异只算已结汇的_列出未结汇金额() {
        Result r = compute(List.of(usd("1000", "400")), List.of(), List.of(diff("HD1", 2, "30.00")));
        assertFalse(r.finished());
        assertEquals(new BigDecimal("30.00"), r.diffCny());
        assertEquals(List.of("USD 600.00 还没结汇"), r.pending());
    }

    @Test
    void 差异单待确认_计入差额但仍是暂估_单号去重() {
        Result r = compute(List.of(usd("100", "100")), List.of(), List.of(diff("HD1", 1, "5.00"), diff("HD1", 1, "1.00")));
        assertFalse(r.finished());
        assertEquals(new BigDecimal("6.00"), r.diffCny());
        assertEquals(List.of("汇兑差异单 HD1 还没确认"), r.pending());
    }

    @Test
    void 直接退给客户的外币不用结汇_退超不为负_别的币种不影响() {
        assertTrue(compute(List.of(usd("100", "60")), List.of(refund("USD", "40")), List.of()).finished());
        assertTrue(compute(List.of(usd("100", "80")), List.of(refund("USD", "40")), List.of()).finished());
        Result r = compute(List.of(usd("100", "60")), List.of(refund("EUR", "40")), List.of());
        assertEquals(Map.of("USD", new BigDecimal("40")), r.unsettled());
    }

    @Test
    void 多币种分别列出() {
        Result r = compute(List.of(usd("100", "0"), new Receipt("EUR", new BigDecimal("9999999999.99"), BigDecimal.ZERO)), List.of(), List.of());
        assertEquals(List.of("EUR 9,999,999,999.99 还没结汇", "USD 100.00 还没结汇"), r.pending());
    }

    @Test
    void 成本没确定_已结汇也是暂估() {
        Result r = OrderFxCalc.compute(false, List.of("国际运费还没对账"), List.of(usd("100", "100")), List.of(), List.of());
        assertEquals(List.of("国际运费还没对账"), r.pending());
    }

    @Test
    void 迁移订单一律最终() {
        Result r = OrderFxCalc.compute(true, List.of("没有历史核算快照"), List.of(usd("100", "0")), List.of(), List.of());
        assertTrue(r.finished());
        assertTrue(r.unsettled().isEmpty());
    }
}
