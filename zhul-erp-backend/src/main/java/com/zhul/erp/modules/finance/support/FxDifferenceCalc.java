package com.zhul.erp.modules.finance.support;

import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;

/**
 * 汇兑差异的纯计算（spec finance/fx-difference），不读库。
 * 精度：账面逐笔 HALF_UP 2 位后相加（与结汇凭证相同，见 CashVoucherBuilder），汇率 6 位，偏离 2 位，中间过程保持完整精度。
 */
public final class FxDifferenceCalc {

    private static final MathContext MC = MathContext.DECIMAL128;
    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);

    private FxDifferenceCalc() {
    }

    /** 一笔分摊：外币、收款单记账汇率、按结汇汇率折的人民币（含手续费部分）、分到的手续费人民币、是否旧口径 */
    public record Part(long receiptId, BigDecimal amount, BigDecimal bookRate, BigDecimal grossCny, BigDecimal feeCny, boolean legacy) {
    }

    /** 一笔的结果：实际人民币已扣手续费；差额 = 实际 − 账面 */
    public record Line(long receiptId, BigDecimal amount, BigDecimal bookRate, BigDecimal bookCny, BigDecimal actualCny,
                       BigDecimal feeCny, BigDecimal diffCny, boolean legacy) {
    }

    /** gain = 计入汇兑损益 = rateDiff（汇率差额）− fee（手续费） */
    public record Result(BigDecimal amount, BigDecimal bookRate, BigDecimal settleRate, BigDecimal bookCny, BigDecimal actualCny,
                         BigDecimal feeCny, BigDecimal rateDiffCny, BigDecimal gainCny, BigDecimal deviation, List<Line> lines) {

        /** 损益与手续费都为 0 时没有差异，不生成差异单 */
        public boolean none() {
            return gainCny.signum() == 0 && feeCny.signum() == 0;
        }

        /** 偏离的绝对值达到上限（%） */
        public boolean over(BigDecimal limitPercent) {
            return deviation.abs().compareTo(limitPercent) >= 0;
        }
    }

    /** 旧口径收款单按实际人民币（含手续费部分）计账面，汇率不产生差额，只剩手续费 */
    public static Result compute(BigDecimal settleRate, List<Part> parts) {
        BigDecimal amount = BigDecimal.ZERO.setScale(2);
        BigDecimal book = BigDecimal.ZERO.setScale(2);
        BigDecimal actual = BigDecimal.ZERO.setScale(2);
        BigDecimal fee = BigDecimal.ZERO.setScale(2);
        List<Line> lines = new ArrayList<>(parts.size());
        for (Part p : parts) {
            BigDecimal lineBook = p.legacy() ? p.grossCny().setScale(2, RoundingMode.HALF_UP)
                    : p.amount().multiply(p.bookRate()).setScale(2, RoundingMode.HALF_UP);
            BigDecimal lineActual = p.grossCny().subtract(p.feeCny()).setScale(2, RoundingMode.HALF_UP);
            lines.add(new Line(p.receiptId(), p.amount(), p.legacy() ? settleRate : p.bookRate(), lineBook, lineActual, p.feeCny(),
                    lineActual.subtract(lineBook), p.legacy()));
            amount = amount.add(p.amount());
            book = book.add(lineBook);
            actual = actual.add(lineActual);
            fee = fee.add(p.feeCny());
        }
        BigDecimal gain = actual.subtract(book);
        BigDecimal bookRate = amount.signum() == 0 ? BigDecimal.ZERO.setScale(6) : book.divide(amount, 6, RoundingMode.HALF_UP);
        BigDecimal deviation = book.signum() == 0 ? BigDecimal.ZERO.setScale(2)
                : settleRate.multiply(amount, MC).divide(book, MC).subtract(BigDecimal.ONE).multiply(HUNDRED, MC)
                        .setScale(2, RoundingMode.HALF_UP);
        return new Result(amount, bookRate, settleRate, book, actual, fee, gain.add(fee), gain, deviation, lines);
    }
}
