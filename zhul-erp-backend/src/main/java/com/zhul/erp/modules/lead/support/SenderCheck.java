package com.zhul.erp.modules.lead.support;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 发件人验证：只看收信服务器写在最前面的 Authentication-Results。
 * DMARC 通过，或 DKIM 通过且签名域名与发件域名一致，才算验证通过；自动转发会让 SPF 失效，所以不看 SPF。
 */
public final class SenderCheck {

    private static final Pattern DKIM_DOMAIN = Pattern.compile("header\\.(?:d|i)=\"?@?([a-z0-9.-]+)");

    private SenderCheck() {
    }

    public static boolean verified(String[] authenticationResults, String senderAddress) {
        String domain = domainOf(senderAddress);
        if (authenticationResults == null || authenticationResults.length == 0 || domain.isEmpty()) {
            return false;
        }
        for (String part : authenticationResults[0].toLowerCase(Locale.ROOT).split(";")) {
            String p = part.strip();
            if (p.startsWith("dmarc=pass")) {
                return true;
            }
            if (p.startsWith("dkim=pass")) {
                Matcher m = DKIM_DOMAIN.matcher(p);
                while (m.find()) {
                    if (sameOrSub(domain, m.group(1)) || sameOrSub(m.group(1), domain)) {
                        return true;
                    }
                }
            }
        }
        return false;
    }

    public static String domainOf(String address) {
        int at = address == null ? -1 : address.lastIndexOf('@');
        return at < 0 ? "" : address.substring(at + 1).toLowerCase(Locale.ROOT).strip();
    }

    /** domain 等于 parent 或是它的子域名 */
    public static boolean sameOrSub(String domain, String parent) {
        return parent.indexOf('.') > 0 && (domain.equals(parent) || domain.endsWith("." + parent));
    }
}
