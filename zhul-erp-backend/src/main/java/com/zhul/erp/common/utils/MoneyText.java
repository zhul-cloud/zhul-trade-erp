package com.zhul.erp.common.utils;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Locale;

/**
 * 日志、提示文字里的金额统一写法：币种代码 + 空格 + 千分位两位小数，如「CNY 3,346.20」「USD -1,000.00」，
 * 与前端 formatAmount 一致（不用 ¥ 等符号：人民币和日元同符号，看不出币种）。
 * 精度：四舍五入（HALF_UP）到 2 位，只用于显示，不参与计算。
 */
public final class MoneyText {

    private MoneyText() {
    }

    /** 「CNY 3,346.20」；币种为空时只写数字，金额为空时写 0.00 */
    public static String of(String currency, BigDecimal amount) {
        String n = number(amount);
        return currency == null || currency.isBlank() ? n : currency.trim() + " " + n;
    }

    /** 「3,346.20」：千分位，两位小数（HALF_UP） */
    public static String number(BigDecimal amount) {
        BigDecimal v = amount == null ? BigDecimal.ZERO : amount.setScale(2, RoundingMode.HALF_UP);
        return String.format(Locale.ROOT, "%,.2f", v);
    }
}
