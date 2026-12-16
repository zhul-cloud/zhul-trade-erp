package com.zhul.erp.modules.product.support;

import com.zhul.erp.modules.masterdata.support.BrandSuggest;

import java.util.Locale;

/**
 * 新建品牌、品类时的查重规则（spec product/brand「新建品牌先查重」、product/category「新建品类先查重」）：
 * 相同的禁止新建，相似的由用户确认。相似的口径与待确认品牌的建议（{@link BrandSuggest}）一致。
 */
public final class NameDedupe {

    public static final String SPELLING = "拼写接近";
    public static final String CONTAINS = "名称包含";

    /** 拼写接近：两个名称都至少 5 个字符、只差 1～2 个字母 */
    private static final int SPELLING_MIN = 5;
    private static final int SPELLING_DISTANCE = 2;
    /** 互相包含：较短的至少 4 个字符；中文品类名至少 3 个字 */
    private static final int CONTAINS_MIN = 4;
    private static final int CONTAINS_MIN_ZH = 3;

    private NameDedupe() {
    }

    /** 比较键：只留字母、数字和汉字，忽略大小写；全是符号时用原文 */
    public static String key(String text) {
        String lower = text == null ? "" : text.trim().toLowerCase(Locale.ROOT);
        String alnum = BrandSuggest.alnum(lower);
        return alnum.isEmpty() ? lower : alnum;
    }

    /** 写法相同（空名称不算） */
    public static boolean same(String a, String b) {
        String key = key(a);
        return !key.isEmpty() && key.equals(key(b));
    }

    /** 相似的依据；不相似返回 null */
    public static String similar(String a, String b) {
        String x = key(a);
        String y = key(b);
        if (Math.min(x.length(), y.length()) >= SPELLING_MIN && BrandSuggest.distance(x, y) <= SPELLING_DISTANCE) {
            return SPELLING;
        }
        return contains(x, y, CONTAINS_MIN) ? CONTAINS : null;
    }

    /** 中文品类名：只看互相包含，两三个字的差别（伺服电机、步进电机）不算拼写接近 */
    public static String similarZh(String a, String b) {
        return contains(key(a), key(b), CONTAINS_MIN_ZH) ? CONTAINS : null;
    }

    private static boolean contains(String x, String y, int min) {
        return Math.min(x.length(), y.length()) >= min && (x.contains(y) || y.contains(x));
    }
}
