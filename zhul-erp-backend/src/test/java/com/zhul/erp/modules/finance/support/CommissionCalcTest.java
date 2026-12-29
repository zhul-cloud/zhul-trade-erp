package com.zhul.erp.modules.finance.support;

import com.zhul.erp.common.exception.BizException;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.Arrays;
import java.util.List;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

/** spec finance/sales-commission；规则与数字均为虚构示例 */
class CommissionCalcTest {

    private static final CommissionCalc.Rule RULE = new CommissionCalc.Rule(d("0.2"), d("0.004"), d("0.008"), List.of(
            tier("0", "200000", "0", "0"), tier("200000", "500000", "0.01", "0.02"), tier("500000", null, "0.02", "0.04")));

    private static BigDecimal d(String v) {
        return v == null ? null : new BigDecimal(v);
    }

    private static CommissionCalc.Tier tier(String from, String to, String full, String part) {
        return new CommissionCalc.Tier(d(from), d(to), d(full), d(part));
    }

    private static void commission(String expected, String sales, String margin, boolean partTime) {
        assertEquals(d(expected), CommissionCalc.of(d(sales), d(margin), partTime, RULE).commission());
    }

    private static void rejects(String message, CommissionCalc.Tier... tiers) {
        assertEquals(message, assertThrows(BizException.class, () -> CommissionCalc.checkTiers(Arrays.asList(tiers))).getMessage());
    }

    @Test
    void tiersIncludeLowerBound() {
        commission("0.00", "199999.99", "0.2", false);
        commission("2000.00", "200000", "0.2", false);
        commission("5000.00", "499999.99", "0.2", false);
        commission("10000.00", "500000", "0.2", false);
        commission("20000.00", "500000", "0.2", true);
    }

    @Test
    void lowMarginCutsRate() {
        CommissionCalc.Out o = CommissionCalc.of(d("300000.55"), d("0.185"), false, RULE);
        assertEquals(0, o.tierRate().compareTo(d("0.01")));
        assertEquals(0, o.cut().compareTo(d("0.004")));
        assertEquals(0, o.rate().compareTo(d("0.006")));
        assertEquals(d("1800.00"), o.commission());
        commission("3600.01", "300000.55", "0.185", true);
        // 比较时不舍入：19.9999% 仍低于 20%
        commission("1800.00", "300000", "0.199999", false);
    }

    @Test
    void neverBelowZero() {
        // 0 档再下调仍为 0；销售额为负按 0
        commission("0.00", "100000", "0.1", false);
        commission("0.00", "-500", "0.3", false);
        commission("0.00", "0", "0.3", true);
        commission("199999999999999.98", "9999999999999999", "0.2", false);
    }

    @Test
    void marginWithoutRevenueIsZero() {
        assertEquals(BigDecimal.ZERO, CommissionCalc.margin(d("-100"), d("0.00")));
        assertEquals(0, CommissionCalc.margin(d("185"), d("1000")).compareTo(d("0.185")));
        assertEquals(-1, CommissionCalc.margin(d("-1"), d("3")).signum());
    }

    @Test
    void tiersMustConnect() {
        assertEquals(d("0"), CommissionCalc.checkTiers(List.of(tier("200000", null, "0.01", "0.02"), tier("0", "200000", "0", "0"))).get(0).from());
        rejects("请至少填写一个提成档位");
        assertThrows(BizException.class, () -> CommissionCalc.checkTiers(null));
        rejects("50 万至 80 万没有对应的提成比例", tier("0", "500000", "0", "0"), tier("800000", null, "0.02", "0.04"));
        rejects("提成档位有重叠，请检查 40 万 这一档", tier("0", "500000", "0", "0"), tier("400000", null, "0.02", "0.04"));
        rejects("提成档位有重叠，请检查 50 万 这一档", tier("0", null, "0", "0"), tier("500000", null, "0.02", "0.04"));
        rejects("档位的上限须大于下限", tier("0", "0", "0", "0"));
        rejects("50 万及以上没有对应的提成比例", tier("0", "500000", "0", "0"));
    }

    @Test
    void noMatchingTier() {
        CommissionCalc.Rule broken = new CommissionCalc.Rule(d("0.2"), d("0"), d("0"), List.of(tier("0", "10", "0", "0")));
        assertThrows(BizException.class, () -> CommissionCalc.of(d("10"), d("0.3"), false, broken));
    }

    private static List<BigDecimal> split(String sales, String rate, String... months) {
        BigDecimal s = new BigDecimal(sales);
        BigDecimal r = new BigDecimal(rate);
        return CommissionCalc.split(Stream.of(months).map(BigDecimal::new).toList(), s, r, CommissionCalc.commission(s, r));
    }

    private static List<BigDecimal> decimals(String... v) {
        return Stream.of(v).map(BigDecimal::new).toList();
    }

    /** 拆到各月：相加等于季度提成，舍入差落在最后一个月 */
    @Test
    void splitByMonth() {
        assertEquals(decimals("540.00", "612.00", "648.00"), split("300000", "0.006", "90000", "102000", "108000"));
        // 每月 33.335 各进位到 33.34，最后一个月取余数
        assertEquals(decimals("33.34", "33.34", "33.33"), split("10000.50", "0.01", "3333.50", "3333.50", "3333.50"));
        // 某月退款多于收入为负
        assertEquals(decimals("-10.00", "0.00", "40.00"), split("3000", "0.01", "-1000", "0", "4000"));
        // 季度提成为 0：比例为 0、销售额为负
        assertEquals(decimals("0.00", "0.00", "0.00"), split("3000", "0", "1000", "1000", "1000"));
        assertEquals(decimals("0.00", "0.00", "0.00"), split("-500", "0.01", "-1000", "0", "500"));
        // 手工改过季度销售额：各月按自己的算，差额另列
        assertEquals(decimals("10.00", "10.00", "10.00"), split("5000", "0.01", "1000", "1000", "1000"));
    }
}
