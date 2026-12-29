package com.zhul.erp.modules.finance.support;

import com.zhul.erp.common.exception.BizException;

import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;

/**
 * 工资计算（spec finance/payroll「工资计算」）。金额人民币；每日工资不舍入，缺勤扣款与各合计 HALF_UP 两位。
 */
public final class PayrollCalc {

    private static final MathContext MC = MathContext.DECIMAL128;
    private static final BigDecimal TWO = BigDecimal.valueOf(2);

    private PayrollCalc() {
    }

    /**
     * 一行的输入。
     *
     * @param wage            工资合计（按职级为各项之和，固定总额为该总额）
     * @param absenceOverride 手工填的缺勤扣款；null 按出勤计算
     */
    public record In(BigDecimal wage, BigDecimal commission, BigDecimal otherPay, BigDecimal dueDays, BigDecimal actualDays,
                     BigDecimal absenceOverride, BigDecimal otherDeduct, BigDecimal social, BigDecimal fund, BigDecimal tax) {
    }

    /**
     * 一行的结果。
     *
     * @param withheld 三项代扣合计（公司替员工缴，计入费用单）
     */
    public record Out(BigDecimal wage, BigDecimal commission, BigDecimal gross, BigDecimal absence, BigDecimal withheld,
                      BigDecimal deduct, BigDecimal net) {
    }

    public static Out line(In in) {
        BigDecimal wage = money(in.wage());
        BigDecimal commission = money(in.commission());
        BigDecimal gross = wage.add(commission).add(money(in.otherPay()));
        BigDecimal absence = in.absenceOverride() != null ? money(in.absenceOverride())
                : absence(wage, in.dueDays(), in.actualDays());
        BigDecimal withheld = money(in.social()).add(money(in.fund())).add(money(in.tax()));
        BigDecimal deduct = absence.add(money(in.otherDeduct())).add(withheld);
        return new Out(wage, commission, gross, absence, withheld, deduct, gross.subtract(deduct));
    }

    /** 缺勤扣款 = 工资合计 ÷ 应到天数 ×（应到 − 实际出勤），只在最后舍入一次 */
    public static BigDecimal absence(BigDecimal wage, BigDecimal due, BigDecimal actual) {
        checkDays(due, actual);
        return money(wage.multiply(due.subtract(actual), MC).divide(due, MC));
    }

    /** 天数：应到大于 0、出勤不为负且不超过应到、最小 0.5 天 */
    public static void checkDays(BigDecimal due, BigDecimal actual) {
        if (due == null || due.signum() <= 0) {
            throw new BizException("应到天数须大于 0");
        }
        if (actual == null || actual.signum() < 0) {
            throw new BizException("实际出勤不能小于 0");
        }
        if (actual.compareTo(due) > 0) {
            throw new BizException("实际出勤不能大于应到天数");
        }
        if (!halfStep(due) || !halfStep(actual)) {
            throw new BizException("天数最小单位为 0.5 天");
        }
    }

    /**
     * 绩效是否达标：当月业绩 ÷ 目标 ≥ 达标线，用未舍入的值比较。没有目标或没有业绩数据（没有系统账号）默认达标。
     */
    public static boolean performanceMet(BigDecimal sales, BigDecimal target, BigDecimal line) {
        return target == null || sales == null || sales.compareTo(target.multiply(line)) >= 0;
    }

    private static boolean halfStep(BigDecimal days) {
        return days.multiply(TWO).stripTrailingZeros().scale() <= 0;
    }

    /** 空值按 0；HALF_UP 两位 */
    public static BigDecimal money(BigDecimal v) {
        return (v == null ? BigDecimal.ZERO : v).setScale(2, RoundingMode.HALF_UP);
    }
}
