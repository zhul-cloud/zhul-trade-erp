package com.zhul.erp.modules.listing.support;

import com.zhul.erp.modules.quotation.support.QuotationPricing;

import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

/**
 * 发品价（spec product/listing-sheet「价格」），取第一个有值的：
 * 手工价 → 系统售价 → 成本价 ÷（1 − 毛利率）→ 平台参考价 → 空。
 * 精度：中间过程保持完整精度（34 位有效数字），单价、毛利率只在输出时 HALF_UP 保留 2 位；不大于 0 的金额视为没有值。
 */
public final class ListingPrice {

    public static final String MANUAL = "manual";
    public static final String SALE = "sale";
    public static final String COST = "cost";
    public static final String REFERENCE = "reference";

    private static final MathContext MC = MathContext.DECIMAL128;
    private static final BigDecimal HUNDRED = new BigDecimal("100");

    private ListingPrice() {
    }

    /** 一个外币金额；rate 为这个币种对人民币的系统汇率，人民币为 1，没有设置时为空 */
    public record Money(BigDecimal amount, String currency, BigDecimal rate) {
    }

    /** 售价：来自销售订单或已发出的报价单 */
    public record Sale(Money price, String docType, String docNo, LocalDate date) {
    }

    /** 成本价：不含税人民币单价 */
    public record Cost(BigDecimal unitCny, String kind, LocalDate date) {
    }

    public record Reference(Money price, String source, LocalDate date) {
    }

    /** 美元汇率 */
    public record Usd(BigDecimal rate, LocalDateTime rateTime) {
    }

    /** 基准价与依据；amount 为空表示报缺 */
    public record Base(BigDecimal amount, String source, BigDecimal original, String currency, BigDecimal rate, BigDecimal usdRate,
                       LocalDateTime usdRateTime, BigDecimal costCny, BigDecimal marginRate, String docType, String docNo, LocalDate date) {
        static final Base NONE = new Base(null, null, null, null, null, null, null, null, null, null, null, null);
    }

    public record Rule(int minQty, BigDecimal discount) {
    }

    /** 一档；marginRate 为空表示没有成本价算不出 */
    public record Tier(int minQty, BigDecimal discount, BigDecimal price, BigDecimal marginRate, boolean belowFloor) {
    }

    public static Base base(BigDecimal manual, Sale sale, Cost cost, QuotationPricing.Suggestion margin, Reference reference, Usd usd) {
        BigDecimal usdRate = usd == null || !positive(usd.rate()) ? null : usd.rate();
        LocalDateTime rateTime = usdRate == null ? null : usd.rateTime();
        BigDecimal costCny = cost == null || !positive(cost.unitCny()) ? null : cost.unitCny();
        if (positive(money(manual))) {
            return new Base(money(manual), MANUAL, money(manual), "USD", null, usdRate, rateTime, costCny, null, null, null, null);
        }
        if (sale != null) {
            BigDecimal amount = toUsd(sale.price(), usdRate);
            if (positive(amount)) {
                return new Base(amount, SALE, sale.price().amount(), sale.price().currency(), sale.price().rate(), usdRate, rateTime,
                        costCny, null, sale.docType(), sale.docNo(), sale.date());
            }
        }
        if (costCny != null && usdRate != null && margin != null && margin.marginRate() != null
                && margin.marginRate().signum() >= 0 && margin.marginRate().compareTo(HUNDRED) < 0) {
            BigDecimal amount = money(costCny.divide(BigDecimal.ONE.subtract(margin.marginRate().divide(HUNDRED, MC)), MC).divide(usdRate, MC));
            if (positive(amount)) {
                return new Base(amount, COST, costCny, "CNY", BigDecimal.ONE, usdRate, rateTime, costCny, margin.marginRate(),
                        cost.kind(), null, cost.date());
            }
        }
        if (reference != null) {
            BigDecimal amount = toUsd(reference.price(), usdRate);
            if (positive(amount)) {
                return new Base(amount, REFERENCE, reference.price().amount(), reference.price().currency(), reference.price().rate(),
                        usdRate, rateTime, costCny, null, reference.source(), null, reference.date());
            }
        }
        return Base.NONE;
    }

    /** 美元直接用；其他币种按系统汇率换成人民币再折美元，缺汇率时没有值 */
    private static BigDecimal toUsd(Money m, BigDecimal usdRate) {
        if (m == null || !positive(m.amount())) {
            return null;
        }
        if ("USD".equals(m.currency())) {
            return money(m.amount());
        }
        return usdRate == null || !positive(m.rate()) ? null : money(m.amount().multiply(m.rate(), MC).divide(usdRate, MC));
    }

    /** 阶梯价：每档 = 基准价 ×（1 − 优惠）；没有设置时只有 1 件一档 */
    public static List<Tier> tiers(Base base, List<Rule> rules, int max, BigDecimal floorRate) {
        if (base.amount() == null) {
            return List.of();
        }
        List<Rule> use = rules == null || rules.isEmpty() ? List.of(new Rule(1, BigDecimal.ZERO)) : rules;
        List<Tier> out = new ArrayList<>();
        for (Rule r : use.subList(0, Math.min(max, use.size()))) {
            BigDecimal discount = r.discount() == null ? BigDecimal.ZERO : r.discount();
            BigDecimal price = money(base.amount().multiply(BigDecimal.ONE.subtract(discount.divide(HUNDRED, MC)), MC));
            BigDecimal margin = base.costCny() == null || base.usdRate() == null || !positive(price) ? null
                    : BigDecimal.ONE.subtract(base.costCny().divide(price.multiply(base.usdRate(), MC), MC)).multiply(HUNDRED)
                            .setScale(2, RoundingMode.HALF_UP);
            out.add(new Tier(r.minQty(), discount, price, margin, QuotationPricing.belowFloor(margin, floorRate)));
        }
        return out;
    }

    /** 阶梯规则的错误；没有问题时为 null。数量递增、优惠不减少，保证单价不随数量升高 */
    public static String check(List<Rule> rules, int max) {
        if (rules.size() > max) {
            return "最多 " + max + " 档";
        }
        Rule before = null;
        for (Rule r : rules) {
            if (r.minQty() < 1 || r.discount() == null || r.discount().signum() < 0 || r.discount().compareTo(HUNDRED) >= 0
                    || r.discount().stripTrailingZeros().scale() > 2) {
                return "起始数量要大于 0，优惠在 0–100% 之间（不含 100%），最多 2 位小数";
            }
            if (before != null && (r.minQty() <= before.minQty() || r.discount().compareTo(before.discount()) < 0)) {
                return "起始数量要逐档增加，优惠不能比上一档少";
            }
            before = r;
        }
        return null;
    }

    private static BigDecimal money(BigDecimal v) {
        return v == null ? null : v.setScale(2, RoundingMode.HALF_UP);
    }

    private static boolean positive(BigDecimal v) {
        return v != null && v.signum() > 0;
    }
}
