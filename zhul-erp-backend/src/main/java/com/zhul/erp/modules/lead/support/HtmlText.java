package com.zhul.erp.modules.lead.support;

import org.springframework.web.util.HtmlUtils;

import java.util.Locale;
import java.util.Set;

/** 网页格式的邮件转成纯文字：去掉脚本、样式、图片和全部标签，只留文字与换行 */
public final class HtmlText {

    private static final Set<String> BREAKS = Set.of("br", "p", "div", "tr", "table", "li", "ul", "ol", "h1", "h2", "h3",
            "h4", "h5", "h6", "hr", "blockquote");
    private static final Set<String> SKIPPED = Set.of("script", "style", "head", "title");

    private HtmlText() {
    }

    public static String of(String html) {
        StringBuilder out = new StringBuilder(html.length() / 2);
        String lower = html.toLowerCase(Locale.ROOT);
        int i = 0;
        while (i < html.length()) {
            char c = html.charAt(i);
            if (c != '<') {
                out.append(c == '\r' || c == '\n' || c == '\t' ? ' ' : c);
                i++;
                continue;
            }
            if (lower.startsWith("<!--", i)) {
                int end = lower.indexOf("-->", i + 4);
                i = end < 0 ? html.length() : end + 3;
                continue;
            }
            String tag = tagName(lower, i + 1);
            if (tag.isEmpty()) {
                // 不是标签的小于号，原样保留
                out.append(c);
                i++;
                continue;
            }
            if (SKIPPED.contains(tag)) {
                int end = lower.indexOf("</" + tag, i);
                i = end < 0 ? html.length() : end;
            }
            int close = html.indexOf('>', i);
            if (BREAKS.contains(tag)) {
                out.append('\n');
            } else if ("td".equals(tag) || "th".equals(tag)) {
                out.append(' ');
            }
            i = close < 0 ? html.length() : close + 1;
        }
        return tidy(HtmlUtils.htmlUnescape(out.toString()));
    }

    /** 统一换行，去掉行尾空白，连续空行只留一行 */
    public static String tidy(String text) {
        StringBuilder out = new StringBuilder(text.length());
        int blank = 0;
        for (String line : text.replace("\r\n", "\n").replace('\r', '\n').replace('\u00A0', ' ').split("\n", -1)) {
            String t = line.replaceAll("[ \\t]+", " ").strip();
            blank = t.isEmpty() ? blank + 1 : 0;
            if (blank < 2) {
                out.append(t).append('\n');
            }
        }
        // 数据库不接受的空字符一并去掉
        return out.toString().replace("\u0000", "").strip();
    }

    /** 从「&lt;」之后读标签名（含结束标签）；不是标签时返回空串 */
    private static String tagName(String lower, int from) {
        int i = from < lower.length() && lower.charAt(from) == '/' ? from + 1 : from;
        int start = i;
        while (i < lower.length() && Character.isLetterOrDigit(lower.charAt(i))) {
            i++;
        }
        if (i == start) {
            return from < lower.length() && (lower.charAt(from) == '!' || lower.charAt(from) == '?') ? "!" : "";
        }
        return lower.substring(start, i);
    }
}
