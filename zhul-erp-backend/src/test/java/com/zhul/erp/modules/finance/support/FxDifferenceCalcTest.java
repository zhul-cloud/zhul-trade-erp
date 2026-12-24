package com.zhul.erp.modules.finance.support;

import com.zhul.erp.modules.finance.support.FxDifferenceCalc.Part;
import com.zhul.erp.modules.finance.support.FxDifferenceCalc.Result;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 汇兑差异的纯计算（spec finance/fx-difference「登记结汇单时生成汇兑差异单」「汇率偏离过大」） */
class FxDifferenceCalcTest {

    private static final BigDecimal LIMIT = new BigDecimal("2");

    private static BigDecimal d(String v) {
        return new BigDecimal(v);
    }

    private static Part part(String amount, String bookRate, String gross, String fee) {
        return new Part(1L, d(amount), d(bookRate), d(gross), d(fee), false);
    }

    @Test
    void 正常结汇_两笔收款() {
        Result r = FxDifferenceCalc.compute(d("6.698000"), List.of(part("6000.00", "6.667300", "40188.00", "0.00"),
                part("4000.00", "6.667300", "26792.00", "0.00")));
        assertEquals(d("66673.00"), r.bookCny());
        assertEquals(d("66980.00"), r.actualCny());
        assertEquals(d("307.00"), r.gainCny());
        assertEquals(d("0.46"), r.deviation());
        assertEquals(d("6.667300"), r.bookRate());
        assertEquals(d("184.20"), r.lines().get(0).diffCny());
        assertEquals(d("122.80"), r.lines().get(1).diffCny());
        assertFalse(r.over(LIMIT));
        assertFalse(r.none());
    }

    @Test
    void 手续费单列_汇率差额减手续费等于损益() {
        Result r = FxDifferenceCalc.compute(d("7.200000"), List.of(part("1000.00", "7.150000", "7200.00", "72.00")));
        assertEquals(d("50.00"), r.rateDiffCny());
        assertEquals(d("72.00"), r.feeCny());
        assertEquals(d("-22.00"), r.gainCny());
        assertEquals(d("7128.00"), r.actualCny());
        assertEquals(d("0.70"), r.deviation());
    }

    @Test
    void 没有差额与手续费不生成_只有手续费要生成() {
        assertTrue(FxDifferenceCalc.compute(d("7.150000"), List.of(part("1000.00", "7.150000", "7150.00", "0.00"))).none());
        assertFalse(FxDifferenceCalc.compute(d("7.150000"), List.of(part("1000.00", "7.150000", "7150.00", "7.15"))).none());
        // 汇率收益正好等于手续费：损益为 0，仍要留一张单说明手续费
        Result r = FxDifferenceCalc.compute(d("7.200000"), List.of(part("1000.00", "7.150000", "7200.00", "50.00")));
        assertEquals(0, r.gainCny().signum());
        assertFalse(r.none());
    }

    @Test
    void 录错金额_偏离过大() {
        Result r = FxDifferenceCalc.compute(d("5.134299"), List.of(part("2178.79", "6.667300", "11186.56", "0.00")));
        assertEquals(d("-22.99"), r.deviation());
        assertEquals(d("-3340.09"), r.gainCny());
        assertTrue(r.over(LIMIT));
    }

    @Test
    void 正好达到上限算过大_差一点不算() {
        assertTrue(FxDifferenceCalc.compute(d("7.140000"), List.of(part("100.00", "7.000000", "714.00", "0.00"))).over(LIMIT));
        Result under = FxDifferenceCalc.compute(d("6.860700"), List.of(part("1000.00", "7.000000", "6860.70", "0.00")));
        assertEquals(d("-1.99"), under.deviation());
        assertFalse(under.over(LIMIT));
    }

    @Test
    void 逐笔舍入后相加() {
        // 0.05 × 7.1 = 0.355 → 0.36，两笔 0.72；合起来算是 0.71
        Result r = FxDifferenceCalc.compute(d("7.100000"), List.of(part("0.05", "7.100000", "0.36", "0.00"), part("0.05", "7.100000", "0.35", "0.00")));
        assertEquals(d("0.72"), r.bookCny());
        assertEquals(d("-0.01"), r.gainCny());
    }

    @Test
    void 旧口径按实际人民币计账面_只剩手续费() {
        Result r = FxDifferenceCalc.compute(d("6.800000"), List.of(new Part(9L, d("1000.00"), d("6.550000"), d("6800.00"), d("20.00"), true)));
        assertEquals(d("6800.00"), r.bookCny());
        assertEquals(d("-20.00"), r.gainCny());
        assertEquals(0, r.rateDiffCny().signum());
        assertEquals(d("6.800000"), r.lines().get(0).bookRate());
        assertTrue(r.lines().get(0).legacy());
        assertTrue(FxDifferenceCalc.compute(d("6.8"), List.of(new Part(9L, d("1000.00"), d("6.55"), d("6800.00"), d("0.00"), true))).none());
    }

    @Test
    void 超大金额_日元这类小汇率_空与零() {
        Result big = FxDifferenceCalc.compute(d("7.000001"), List.of(part("9999999999999.99", "7.000000", "70000009999999.93", "0.00")));
        assertEquals(d("69999999999999.93"), big.bookCny());
        assertEquals(d("10000000.00"), big.gainCny());
        Result jpy = FxDifferenceCalc.compute(d("0.047100"), List.of(part("1000000.00", "0.047000", "47100.00", "0.00")));
        assertEquals(d("100.00"), jpy.gainCny());
        assertEquals(d("0.21"), jpy.deviation());
        Result none = FxDifferenceCalc.compute(d("7"), List.of());
        assertTrue(none.none());
        assertEquals(0, none.deviation().signum());
        assertEquals(0, none.bookRate().signum());
    }

    @Test
    void 上限设置_大于零最多两位小数() {
        for (String bad : new String[]{null, "", "0", "0.00", "-1", "abc", "1.234", "1e2"}) {
            assertEquals("结汇汇率偏离上限要填大于 0 的数，最多两位小数", ConfirmLimits.check(ConfirmLimits.FX_DEVIATION, bad), "值：" + bad);
        }
        assertNull(ConfirmLimits.check(ConfirmLimits.FX_DEVIATION, "1.5"));
        assertNull(ConfirmLimits.check(ConfirmLimits.COST_AMOUNT, " 500 "));
        assertNull(ConfirmLimits.check("finance.other", "0"));
    }
}
