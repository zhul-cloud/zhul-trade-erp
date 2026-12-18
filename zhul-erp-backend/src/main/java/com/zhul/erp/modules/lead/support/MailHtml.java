package com.zhul.erp.modules.lead.support;

import jakarta.mail.MessagingException;
import jakarta.mail.Multipart;
import jakarta.mail.Part;
import jakarta.mail.internet.MimeMessage;
import jakarta.mail.internet.MimePart;
import lombok.extern.slf4j.Slf4j;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.jsoup.nodes.Element;
import org.jsoup.safety.Cleaner;
import org.jsoup.safety.Safelist;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 原邮件按原格式显示前的清理（openspec lead-intake-rules「按原格式显示邮件」，design 决策 8）。
 * 白名单只留排版标签与属性；去掉脚本、样式块、表单、内嵌框架、事件和非 http(s)/mailto 链接。
 * 邮件自带的图片（cid:）换成 data: 图片；外部图片的地址移到 data-src，页面点「显示图片」才加载。
 */
@Slf4j
public final class MailHtml {

    /** 网页正文超过这个大小按文字显示 */
    public static final int HTML_MAX = 2 * 1024 * 1024;
    private static final int INLINE_IMAGE_MAX = 1024 * 1024;
    private static final int INLINE_TOTAL_MAX = 5 * 1024 * 1024;
    private static final int MAX_DEPTH = 10;
    private static final Set<String> INLINE_TYPES = Set.of("image/png", "image/jpeg", "image/gif", "image/webp");
    private static final Set<String> CSS_PROPS = Set.of("color", "background-color", "background", "font", "font-family",
            "font-size", "font-style", "font-weight", "text-align", "text-decoration", "text-indent", "text-transform",
            "line-height", "letter-spacing", "word-spacing", "white-space", "word-break", "word-wrap", "overflow-wrap",
            "vertical-align", "direction", "margin", "margin-top", "margin-right", "margin-bottom", "margin-left",
            "padding", "padding-top", "padding-right", "padding-bottom", "padding-left", "border", "border-top",
            "border-right", "border-bottom", "border-left", "border-color", "border-style", "border-width",
            "border-collapse", "border-spacing", "border-radius", "width", "max-width", "min-width", "height",
            "max-height", "min-height", "list-style", "list-style-type", "table-layout", "display");
    private static final Set<String> DISPLAY_VALUES = Set.of("block", "inline", "inline-block", "none", "table",
            "table-row", "table-cell", "list-item");
    private static final Pattern CSS_DANGER = Pattern.compile("url\\s*\\(|expression|javascript:|@import|behavior|\\\\",
            Pattern.CASE_INSENSITIVE);
    /** 样式值里的函数只认颜色和计算：image-set()、cross-fade() 等不用 url() 也能取外部图片 */
    private static final Pattern CSS_FUNCTION = Pattern.compile("([a-z-]*)\\s*\\(", Pattern.CASE_INSENSITIVE);
    private static final Set<String> CSS_FUNCTIONS = Set.of("rgb", "rgba", "hsl", "hsla", "calc");
    private static final Safelist SAFE = Safelist.relaxed()
            .addTags("font", "center", "hr", "span", "div", "small", "big", "s", "strike", "sup", "sub")
            .addAttributes(":all", "style", "align", "valign", "dir", "title", "width", "height", "bgcolor")
            .addAttributes("font", "color", "face", "size")
            .addAttributes("table", "border", "cellpadding", "cellspacing")
            .addAttributes("td", "colspan", "rowspan", "nowrap")
            .addAttributes("th", "colspan", "rowspan", "nowrap")
            .addAttributes("img", "data-src")
            .addProtocols("img", "src", "cid", "http", "https", "data")
            .addProtocols("a", "href", "http", "https", "mailto")
            .removeProtocols("a", "href", "ftp");

    /**
     * @param html           清理后的网页正文；邮件只有纯文字时为 null
     * @param externalImages 隐藏的外部图片数
     * @param reason         不能按原格式显示的原因（解析失败、过大），此时 html 为 null
     */
    public record Result(String html, int externalImages, String reason) {
    }

    private MailHtml() {
    }

    /** 从原始邮件取网页正文并清理 */
    public static Result of(byte[] raw) {
        Source src = new Source();
        try {
            collect(new MimeMessage(null, new ByteArrayInputStream(raw)), src, 0);
        } catch (MessagingException e) {
            log.warn("原始邮件解析失败：{}", e.getClass().getSimpleName());
            return new Result(null, 0, "原邮件无法解析，按文字显示");
        }
        if (src.html.isEmpty()) {
            return new Result(null, 0, src.failed ? "原邮件无法解析，按文字显示" : null);
        }
        if (src.html.length() > HTML_MAX) {
            return new Result(null, 0, "原邮件超过 2 MB，按文字显示");
        }
        return clean(src.html.toString(), src.inline);
    }

    /** 清理网页正文；inline 为 Content-ID（不带尖括号）到 data: 地址 */
    public static Result clean(String html, Map<String, String> inline) {
        Document dirty = Jsoup.parse(html);
        Document doc = new Cleaner(SAFE).clean(dirty);
        for (Element e : doc.select("[style]")) {
            String css = css(e.attr("style"));
            if (css.isEmpty()) {
                e.removeAttr("style");
            } else {
                e.attr("style", css);
            }
        }
        int external = 0;
        for (Element img : doc.select("img")) {
            String src = img.attr("src").strip();
            String lower = src.toLowerCase(Locale.ROOT);
            img.removeAttr("data-src");
            if (lower.startsWith("cid:")) {
                String data = inline.get(src.substring(4));
                if (data == null) {
                    img.removeAttr("src");
                } else {
                    img.attr("src", data);
                }
            } else if (lower.startsWith("http://") || lower.startsWith("https://")) {
                img.attr("data-src", src);
                img.removeAttr("src");
                external++;
            } else if (!INLINE_TYPES.stream().anyMatch(t -> lower.startsWith("data:" + t + ";"))) {
                img.removeAttr("src");
            }
        }
        for (Element a : doc.select("a[href]")) {
            a.attr("rel", "noopener noreferrer");
            a.attr("target", "_blank");
        }
        doc.outputSettings().prettyPrint(false);
        return new Result(doc.body().html(), external, null);
    }

    /** 行内样式只留排版类属性，去掉 url()、expression 等 */
    static String css(String style) {
        StringBuilder out = new StringBuilder();
        for (String decl : style.split(";")) {
            int colon = decl.indexOf(':');
            if (colon <= 0) {
                continue;
            }
            String prop = decl.substring(0, colon).strip().toLowerCase(Locale.ROOT);
            String value = decl.substring(colon + 1).strip();
            if (!CSS_PROPS.contains(prop) || value.isEmpty() || CSS_DANGER.matcher(value).find()
                    || !functionsAllowed(value)) {
                continue;
            }
            if (prop.equals("display") && !DISPLAY_VALUES.contains(value.toLowerCase(Locale.ROOT))) {
                continue;
            }
            out.append(prop).append(": ").append(value).append("; ");
        }
        return out.toString().strip();
    }

    private static boolean functionsAllowed(String value) {
        Matcher m = CSS_FUNCTION.matcher(value);
        while (m.find()) {
            if (!CSS_FUNCTIONS.contains(m.group(1).toLowerCase(Locale.ROOT))) {
                return false;
            }
        }
        return true;
    }

    private static final class Source {
        private final StringBuilder html = new StringBuilder();
        private final Map<String, String> inline = new HashMap<>();
        private int inlineBytes;
        private boolean failed;
    }

    private static void collect(Part part, Source out, int depth) {
        try {
            if (part.isMimeType("multipart/*") && depth < MAX_DEPTH) {
                Multipart mp = (Multipart) part.getContent();
                for (int i = 0; i < mp.getCount(); i++) {
                    collect(mp.getBodyPart(i), out, depth + 1);
                }
                return;
            }
            boolean attached = Part.ATTACHMENT.equalsIgnoreCase(part.getDisposition());
            if (!attached && part.isMimeType("text/html")) {
                // 已经过大时不再读，避免占内存
                if (out.html.length() <= HTML_MAX) {
                    out.html.append(String.valueOf(part.getContent())).append('\n');
                }
                return;
            }
            String cid = part instanceof MimePart mp ? mp.getContentID() : null;
            String type = part.getContentType() == null ? "" : part.getContentType().toLowerCase(Locale.ROOT).split(";")[0].strip();
            if (cid != null && INLINE_TYPES.contains(type) && out.inlineBytes < INLINE_TOTAL_MAX) {
                byte[] bytes;
                try (InputStream in = part.getInputStream()) {
                    bytes = in.readNBytes(INLINE_IMAGE_MAX + 1);
                }
                if (bytes.length <= INLINE_IMAGE_MAX) {
                    out.inlineBytes += bytes.length;
                    out.inline.put(cid.replaceAll("^<|>$", "").strip(),
                            "data:" + type + ";base64," + new String(Base64.getEncoder().encode(bytes), StandardCharsets.US_ASCII));
                }
            }
        } catch (MessagingException | IOException | ClassCastException e) {
            out.failed = true;
            log.warn("原始邮件的一部分读不出来，已跳过：{}", e.getClass().getSimpleName());
        }
    }
}
