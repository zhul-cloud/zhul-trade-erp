package com.zhul.erp.modules.finance.support;

import java.math.BigDecimal;
import java.math.RoundingMode;

/** 人民币大写金额（《支付结算办法》写法）；HALF_UP 到分，只用于显示 */
public final class RmbUpper {

    private static final String DIGITS = "零壹贰叁肆伍陆柒捌玖";
    private static final String[] UNITS = {"", "拾", "佰", "仟"};
    private static final String[] GROUPS = {"", "万", "亿", "万亿"};

    private RmbUpper() {
    }

    public static String of(BigDecimal amount) {
        BigDecimal v = amount.setScale(2, RoundingMode.HALF_UP);
        long cents = v.abs().movePointRight(2).longValueExact();
        if (cents == 0) {
            return "零元整";
        }
        String s = yuan(cents / 100);
        int jiao = (int) (cents / 10 % 10);
        int fen = (int) (cents % 10);
        if (jiao == 0 && fen == 0) {
            s += "整";
        } else {
            if (jiao > 0) {
                s += DIGITS.charAt(jiao) + "角";
            } else if (!s.isEmpty()) {
                s += "零";
            }
            s += fen > 0 ? DIGITS.charAt(fen) + "分" : "整";
        }
        return (v.signum() < 0 ? "负" : "") + s;
    }

    private static String yuan(long n) {
        if (n == 0) {
            return "";
        }
        StringBuilder out = new StringBuilder();
        boolean zero = false;
        for (int g = GROUPS.length - 1; g >= 0; g--) {
            int part = (int) (n / (long) Math.pow(10000, g) % 10000);
            if (part == 0) {
                zero = !out.isEmpty();
                continue;
            }
            for (int i = 3; i >= 0; i--) {
                int d = part / (int) Math.pow(10, i) % 10;
                if (d == 0) {
                    zero = !out.isEmpty();
                    continue;
                }
                if (zero) {
                    out.append('零');
                    zero = false;
                }
                out.append(DIGITS.charAt(d)).append(UNITS[i]);
            }
            out.append(GROUPS[g]);
        }
        return out + "元";
    }
}
