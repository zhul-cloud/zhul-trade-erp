package com.zhul.erp.modules.finance.support;

import com.zhul.erp.common.exception.BizException;

import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * 季度提成计算（spec finance/sales-commission）。比例、利润点都是小数（0.01 = 1%）；提成 HALF_UP 两位，
 * 利润点用未舍入的值与门槛比较。
 */
public final class CommissionCalc {

    private static final BigDecimal WAN = BigDecimal.valueOf(10000);

    private CommissionCalc() {
    }

    /** 档位：下限含、上限不含；最后一档上限为 null */
    public record Tier(BigDecimal from, BigDecimal to, BigDecimal fullRate, BigDecimal partRate) {
    }

    /** 规则：利润点低于 threshold 时全职、兼职比例各减多少 */
    public record Rule(BigDecimal threshold, BigDecimal fullCut, BigDecimal partCut, List<Tier> tiers) {
    }

    /** 结果：档位比例、下调、采用的比例、提成 */
    public record Out(BigDecimal tierRate, BigDecimal cut, BigDecimal rate, BigDecimal commission) {
    }

    public static Out of(BigDecimal sales, BigDecimal margin, boolean partTime, Rule rule) {
        Tier tier = tierOf(sales, rule);
        BigDecimal tierRate = partTime ? tier.partRate() : tier.fullRate();
        BigDecimal cut = margin.compareTo(rule.threshold()) < 0 ? (partTime ? rule.partCut() : rule.fullCut()) : BigDecimal.ZERO;
        BigDecimal rate = tierRate.subtract(cut).max(BigDecimal.ZERO);
        return new Out(tierRate, cut, rate, commission(sales, rate));
    }

    /** 销售额所在的档位；负数按 0 */
    public static Tier tierOf(BigDecimal sales, Rule rule) {
        BigDecimal base = base(sales);
        return rule.tiers().stream()
                .filter(t -> base.compareTo(t.from()) >= 0 && (t.to() == null || base.compareTo(t.to()) < 0))
                .findFirst().orElseThrow(() -> new BizException("季度销售额没有对应的提成档位"));
    }

    /** 提成 = 季度销售额 × 比例；销售额为负按 0 */
    public static BigDecimal commission(BigDecimal sales, BigDecimal rate) {
        return base(sales).multiply(rate).setScale(2, RoundingMode.HALF_UP);
    }

    /**
     * 季度提成拆到各月：当月销售额 × 比例，HALF_UP 两位。各月销售额之和等于季度销售额时，最后一个月取余数，
     * 相加正好等于季度提成；不等（手工改过销售额）时各月按自己的算，差额由调用方单列。季度提成为 0 时各月都是 0。
     */
    public static List<BigDecimal> split(List<BigDecimal> monthSales, BigDecimal sales, BigDecimal rate, BigDecimal commission) {
        boolean whole = monthSales.stream().reduce(BigDecimal.ZERO, BigDecimal::add).compareTo(sales) == 0;
        List<BigDecimal> out = new ArrayList<>(monthSales.size());
        BigDecimal used = BigDecimal.ZERO;
        for (int i = 0; i < monthSales.size(); i++) {
            BigDecimal v = monthSales.get(i).multiply(rate).setScale(2, RoundingMode.HALF_UP);
            if (commission.signum() == 0) {
                v = BigDecimal.ZERO.setScale(2);
            } else if (whole && i == monthSales.size() - 1) {
                v = commission.subtract(used);
            }
            used = used.add(v);
            out.add(v);
        }
        return out;
    }

    /** 利润点 = 净利 ÷ 销售收入，不舍入；没有收入按 0 */
    public static BigDecimal margin(BigDecimal net, BigDecimal revenue) {
        return revenue.signum() == 0 ? BigDecimal.ZERO : net.divide(revenue, MathContext.DECIMAL128);
    }

    /** 档位从 0 开始、首尾相接、最后一档不封顶；返回按下限排好的档位 */
    public static List<Tier> checkTiers(List<Tier> tiers) {
        if (tiers == null || tiers.isEmpty()) {
            throw new BizException("请至少填写一个提成档位");
        }
        List<Tier> sorted = tiers.stream().sorted(Comparator.comparing(Tier::from)).toList();
        BigDecimal next = BigDecimal.ZERO;
        for (Tier t : sorted) {
            if (next == null || t.from().compareTo(next) < 0) {
                throw new BizException("提成档位有重叠，请检查 " + wan(t.from()) + " 这一档");
            }
            if (t.from().compareTo(next) > 0) {
                throw new BizException(wan(next) + "至 " + wan(t.from()) + "没有对应的提成比例");
            }
            if (t.to() != null && t.to().compareTo(t.from()) <= 0) {
                throw new BizException("档位的上限须大于下限");
            }
            next = t.to();
        }
        if (next != null) {
            throw new BizException(wan(next) + "及以上没有对应的提成比例");
        }
        return sorted;
    }

    private static BigDecimal base(BigDecimal sales) {
        return sales.max(BigDecimal.ZERO);
    }

    private static String wan(BigDecimal v) {
        return v.divide(WAN, MathContext.DECIMAL128).stripTrailingZeros().toPlainString() + " 万";
    }
}
