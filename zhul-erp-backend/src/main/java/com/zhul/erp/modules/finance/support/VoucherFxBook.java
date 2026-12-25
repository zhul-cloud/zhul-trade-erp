package com.zhul.erp.modules.finance.support;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.YearMonth;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 一笔外币到账在业务凭证里的人民币（spec finance/business-voucher「收款凭证」「结汇凭证」），纯计算不读库，只用于凭证，不影响订单收入。
 * 到账月末前已结汇的部分取分摊人民币（含手续费部分），其余按下单汇率入账；以后月份结汇按入账的人民币转出，
 * 最后一笔取剩余账面，所以收款凭证借方 = 各结汇凭证贷方之和，外币账户不留尾差。
 * 精度：逐笔 HALF_UP 2 位，凭证汇率 6 位。
 */
public final class VoucherFxBook {

    private VoucherFxBook() {
    }

    /** 一笔有效的结汇分摊：结汇月份、外币、按结汇汇率折的人民币（含手续费部分） */
    public record Part(long allocationId, YearMonth settleMonth, BigDecimal amount, BigDecimal grossCny) {
    }

    /** bankCny = 收款凭证公司账户的人民币；rate = 凭证汇率（折手续费用）；values = 分摊ID → 结汇凭证转出的账面价值 */
    public record Book(BigDecimal bankCny, BigDecimal rate, Map<Long, BigDecimal> values) {
    }

    /**
     * @param rate        未结汇部分的汇率
     * @param atSettleRate 到账月份的凭证是否按新口径（已结汇部分用结汇汇率）；旧口径整笔按 rate
     * @param parts       按登记先后排列
     */
    public static Book of(BigDecimal net, BigDecimal rate, YearMonth receiptMonth, boolean atSettleRate, List<Part> parts) {
        Map<Long, BigDecimal> values = new HashMap<>();
        BigDecimal settledCny = BigDecimal.ZERO.setScale(2);
        BigDecimal rest = net;
        for (Part p : parts) {
            if (atSettleRate && !p.settleMonth().isAfter(receiptMonth)) {
                values.put(p.allocationId(), p.grossCny());
                settledCny = settledCny.add(p.grossCny());
                rest = rest.subtract(p.amount());
            }
        }
        BigDecimal restCny = cny(rest, rate);
        BigDecimal bankCny = settledCny.add(restCny);
        BigDecimal voucherRate = values.isEmpty() || net.signum() == 0 ? rate : bankCny.divide(net, 6, RoundingMode.HALF_UP);
        for (Part p : parts) {
            if (values.containsKey(p.allocationId())) {
                continue;
            }
            rest = rest.subtract(p.amount());
            BigDecimal value = rest.signum() == 0 ? restCny : cny(p.amount(), rate);
            restCny = restCny.subtract(value);
            values.put(p.allocationId(), value);
        }
        return new Book(bankCny, voucherRate, values);
    }

    private static BigDecimal cny(BigDecimal amount, BigDecimal rate) {
        return amount.multiply(rate).setScale(2, RoundingMode.HALF_UP);
    }
}
