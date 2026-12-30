package com.zhul.erp.modules.finance.support;

import com.zhul.erp.common.exception.BizException;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** spec finance/payroll「工资计算」；数字均为虚构 */
class PayrollCalcTest {

    private static BigDecimal d(String v) {
        return v == null ? null : new BigDecimal(v);
    }

    private static PayrollCalc.Out line(String wage, String commission, String otherPay, String due, String actual, String absence,
                                        String otherDeduct, String social, String fund, String tax) {
        return PayrollCalc.line(new PayrollCalc.In(d(wage), d(commission), d(otherPay), d(due), d(actual), d(absence),
                d(otherDeduct), d(social), d(fund), d(tax)));
    }

    private static void rejects(String message, String due, String actual) {
        assertEquals(message, assertThrows(BizException.class, () -> PayrollCalc.checkDays(d(due), d(actual))).getMessage());
    }

    @Test
    void absenceIsRoundedOnce() {
        PayrollCalc.Out o = line("5000", null, null, "22", "19", null, null, null, null, null);
        assertEquals(d("681.82"), o.absence());
        assertEquals(d("4318.18"), o.net());
        // 半天
        assertEquals(d("113.64"), PayrollCalc.absence(d("5000"), d("22"), d("21.5")));
    }

    @Test
    void commissionAndOtherPayAddUp() {
        PayrollCalc.Out o = line("5000", "1800", "200.005", "22", "22", null, null, null, null, null);
        assertEquals(d("7000.01"), o.gross());
        assertEquals(d("0.00"), o.deduct());
        assertEquals(d("7000.01"), o.net());
    }

    @Test
    void withheldIsPartOfDeduct() {
        PayrollCalc.Out o = line("5000", "0", "0", "22", "22", "100", "50", "300", "200", "10.5");
        assertEquals(d("100.00"), o.absence());
        assertEquals(d("510.50"), o.withheld());
        assertEquals(d("660.50"), o.deduct());
        assertEquals(d("4339.50"), o.net());
    }

    @Test
    void boundaries() {
        assertEquals(d("0.00"), line("0", "0", "0", "22", "0", null, "0", "0", "0", "0").net());
        // 整月没来，工资扣完
        assertEquals(d("0.00"), line("5000", "0", "0", "22", "0", null, "0", "0", "0", "0").net());
        // 实发可以算出负数，由确认工资拦截
        assertEquals(d("-50.00"), line("0", "0", "0", "22", "22", null, "50", "0", "0", "0").net());
        assertEquals(d("9999999999999999.99"), line("9999999999999999.99", "0", "0", "22", "22", null, "0", "0", "0", "0").net());
    }

    @Test
    void invalidDays() {
        rejects("应到天数须大于 0", null, "1");
        rejects("应到天数须大于 0", "0", "0");
        rejects("实际出勤不能小于 0", "22", null);
        rejects("实际出勤不能小于 0", "22", "-1");
        rejects("实际出勤不能大于应到天数", "22", "22.5");
        rejects("天数最小单位为 0.5 天", "22.3", "20");
        rejects("天数最小单位为 0.5 天", "22", "20.2");
    }

    /** 达标：当月业绩 ÷ 目标 ≥ 达标线，用未舍入的值；没有目标、没有系统账号默认达标 */
    @Test
    void performanceMet() {
        BigDecimal target = new BigDecimal("120000");
        BigDecimal line = new BigDecimal("0.75");
        assertTrue(PayrollCalc.performanceMet(new BigDecimal("90000.00"), target, line));
        assertFalse(PayrollCalc.performanceMet(new BigDecimal("89999.99"), target, line));
        assertFalse(PayrollCalc.performanceMet(BigDecimal.ZERO, target, line));
        assertFalse(PayrollCalc.performanceMet(new BigDecimal("-1"), target, line));
        assertTrue(PayrollCalc.performanceMet(new BigDecimal("9999999999999999.99"), target, line));
        assertTrue(PayrollCalc.performanceMet(BigDecimal.ZERO, null, line));
        assertTrue(PayrollCalc.performanceMet(null, target, line));
    }
}
