package com.zhul.erp.modules.website.support;

import com.zhul.erp.modules.website.constants.IndexConstants;

import java.net.URI;
import java.net.URISyntaxException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Locale;

/**
 * 收录链接的规范写法（design「风险」一节）：主机名小写、去掉查询参数和锚点、路径原样保留（站点的结尾斜杠有意义）。
 * 站点地图、上线链接、追踪表里的同一个页面写法可能不同，比较和存储前都先规范化。
 */
public final class IndexUrls {

    private IndexUrls() {
    }

    /** 规范化；不是 http(s) 绝对地址时返回 null */
    public static String normalize(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        try {
            URI u = new URI(raw.trim());
            String scheme = u.getScheme() == null ? "" : u.getScheme().toLowerCase(Locale.ROOT);
            if (!("https".equals(scheme) || "http".equals(scheme)) || u.getHost() == null) {
                return null;
            }
            String port = u.getPort() < 0 ? "" : ":" + u.getPort();
            String path = u.getRawPath() == null || u.getRawPath().isEmpty() ? "/" : u.getRawPath();
            return scheme + "://" + u.getHost().toLowerCase(Locale.ROOT) + port + path;
        } catch (URISyntaxException e) {
            return null;
        }
    }

    /** 链接是否属于站点网址（站点网址为 https://host，不带路径） */
    public static boolean belongsTo(String normalizedUrl, String siteUrl) {
        String base = normalize(siteUrl);
        if (normalizedUrl == null || base == null) {
            return false;
        }
        String root = base.endsWith("/") ? base : base + "/";
        return normalizedUrl.equals(root) || normalizedUrl.startsWith(root);
    }

    public static String hash(String normalizedUrl) {
        try {
            byte[] d = MessageDigest.getInstance("SHA-256").digest(normalizedUrl.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(d);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 不可用", e);
        }
    }

    /** 站点仓库给出的页面类型；不认识的归为其他 */
    public static String pageType(String type) {
        String t = type == null ? "" : type.trim().toLowerCase(Locale.ROOT);
        return IndexConstants.PAGE_TYPES.contains(t) ? t : IndexConstants.TYPE_OTHER;
    }

    /** llm-wiki 追踪表的「类型」列：型号页、品牌Hub、品类Hub、核心页面 */
    public static String trackerType(String type) {
        String t = type == null ? "" : type.replace(" ", "");
        if (t.contains("型号")) {
            return IndexConstants.TYPE_PRODUCT;
        }
        if (t.contains("品牌")) {
            return IndexConstants.TYPE_BRAND;
        }
        if (t.contains("品类")) {
            return IndexConstants.TYPE_CATEGORY;
        }
        return IndexConstants.TYPE_OTHER;
    }

    /** 没有类型时按链接判断语言：路径以 /ru/ 开头为俄文，否则为默认语言 */
    public static String langOf(String normalizedUrl, String defaultLang) {
        try {
            String path = new URI(normalizedUrl).getRawPath();
            return path != null && (path.startsWith("/ru/") || "/ru".equals(path)) ? "ru" : defaultLang;
        } catch (URISyntaxException e) {
            return defaultLang;
        }
    }
}
