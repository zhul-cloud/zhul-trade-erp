package com.zhul.erp.modules.crm.chat.support;

import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.modules.crm.chat.constants.ChatConstants;
import lombok.Data;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipException;
import java.util.zip.ZipFile;

/**
 * 解析导出的聊天文件（design D2），按内容认格式：WhatsApp 自带导出（苹果、安卓）、WhatsApp 插件导出的 txt 与 md、
 * 阿里国际站聊天页导出的 md。压缩包只读里面的聊天文字，不解压媒体。认不出时抛 {@link ChatConstants#ERROR_FORMAT}。
 */
public final class ChatFileParser {

    static final int ZIP_ENTRIES_MAX = 20000;
    static final int ZIP_TEXTS_MAX = 20;
    static final int TEXT_MAX = 20 * 1024 * 1024;
    /** 插件导出里我方固定写作「你」 */
    private static final String YOU = "你";

    public static final int DAY_FIRST = 1;
    public static final int MONTH_FIRST = 2;

    private static final String MARK = "(上午|下午|凌晨|清晨|早上|中午|傍晚|晚上|[AaPp]\\.?\\s?[Mm]\\.?)";
    private static final String STAMP = "(\\d{1,4})[/.\\-](\\d{1,2})[/.\\-](\\d{1,4}),?\\s+" + MARK + "?\\s*(\\d{1,2})[:.](\\d{2})(?:[:.]\\d{2})?\\s*" + MARK + "?";
    private static final Pattern APPLE = Pattern.compile("^\\[" + STAMP + "\\] ?(.*)$");
    private static final Pattern ANDROID = Pattern.compile("^" + STAMP + " - (.*)$");
    private static final Pattern NAMED = Pattern.compile("^(.{1,100}?):(?: (.*))?$");

    private static final Pattern MD_DAY = Pattern.compile("^## (\\d{4})年(\\d{1,2})月(\\d{1,2})日\\s*$");
    private static final Pattern MD_LINE = Pattern.compile("^\\[(\\d{1,2}):(\\d{2})\\] (?:\\*\\*(.+?):\\*\\* ?(.*)|__.*)$");
    private static final Pattern DAY_LINE = Pattern.compile("\\n---\\s*$");
    private static final Pattern QUOTE_NAME = Pattern.compile("^[^:]{1,100}: ");

    private static final Pattern ALI_HEAD = Pattern.compile("^(.{0,60}?)(\\d{4})-(\\d{2})-(\\d{2}) (\\d{2}:\\d{2})\\s*(!?\\[.*)?$");
    private static final Pattern MD_IMAGE = Pattern.compile("!\\[[^\\]]*]\\([^)]*\\)");
    private static final Pattern MD_LINK = Pattern.compile("(?s)\\[([^\\[\\]]*)]\\((https?://[^)]*)\\)");
    private static final Pattern HTML_TAG = Pattern.compile("(?i)</?(?:br|img|video|a|p|div|span|source)\\b[^>]*>");
    private static final Pattern MD_ESCAPE = Pattern.compile("\\\\([\\[\\]_*#.\\-`>!()+~|])");
    private static final Pattern FILE_SIZE = Pattern.compile("(?m)^[\\d.]+ [KMG]B?$");
    private static final List<String> ALI_RECALLED = List.of("You've recalled a message.", "User recalled a message.");
    /** 平台自己插的提示，不是双方说的话；清单外的保留，由业务员在核对页删除 */
    private static final List<String> ALI_NOTICES = List.of("Since you have intervened in the session,",
            "You have intervened in the session,", "The current session auto-reception has been stopped",
            "Translation Tip: Your reply language", "For your protection and the buyer's protection, please keep communication",
            "The buyer has been informed of available payments methods", "You have a visitor. Follow up with them",
            "Show more messages", "系统自动发送");

    private static final Map<String, Integer> TAGS = Map.ofEntries(Map.entry("图片", ChatConstants.IMAGE), Map.entry("album消息", ChatConstants.IMAGE),
            Map.entry("文档", ChatConstants.FILE), Map.entry("文件", ChatConstants.FILE), Map.entry("语音", ChatConstants.VOICE),
            Map.entry("音频", ChatConstants.VOICE), Map.entry("视频", ChatConstants.OTHER), Map.entry("贴图", ChatConstants.OTHER),
            Map.entry("位置", ChatConstants.OTHER), Map.entry("联系人", ChatConstants.OTHER), Map.entry("已转发", 0));
    private static final Pattern TAG = Pattern.compile("^\\[(" + String.join("|", TAGS.keySet()) + ")\\]\\s*");
    private static final Pattern OMITTED = Pattern.compile("(?i)<(图片|视频|音频|语音|文档|贴图|媒体|多媒体)[^<>]{0,6}忽略>|<album消息>|<Media omitted>"
            + "|\\b(image|video|audio|document|sticker|GIF|Contact card) omitted\\b|<(?:attached|附件)[:：] ?([^<>]+)>"
            + "|^(\\S.{0,150}\\.\\w{2,5}) \\((?:file attached|文件附件)\\)");
    private static final Pattern DELETED = Pattern.compile("(?i)^(This message was deleted|You deleted this message|此消息已删除|您已删除此消息|你已删除此消息)\\.?$");

    private ChatFileParser() {
    }

    /** 解析结果：双方分不清时 needMine，日月顺序分不清时 needOrder，由业务员选好后带着选择再解析一次 */
    @Data
    public static class Parsed {
        private int channel;
        private List<ChatLine> lines = new ArrayList<>();
        /** 名字 → 条数，按出现先后；阿里 md 与我方写作「你」的文件里只有客户 */
        private Map<String, Integer> names = new LinkedHashMap<>();
        private boolean needMine;
        private boolean needOrder;
        /** 分不清日月时文件里的一个日期原文 */
        private String orderExample;
        private String contactName = "";
    }

    /**
     * @param mineName 哪个名字是我方，不知道时为空
     * @param order    {@link #DAY_FIRST}、{@link #MONTH_FIRST}，不知道时为空
     */
    public static Parsed parse(Path file, String mineName, Integer order) {
        for (String text : texts(file)) {
            Parsed p = parseText(text, mineName, order);
            if (p != null) {
                if (p.getLines().size() > ChatConstants.MESSAGES_MAX) {
                    throw new BizException("一次最多导入 " + ChatConstants.MESSAGES_MAX + " 条，请只导出最近的聊天");
                }
                return p;
            }
        }
        throw unknown();
    }

    private static BizException unknown() {
        return BizException.of(ChatConstants.ERROR_FORMAT, "没有认出聊天格式，请改用截图");
    }

    // ---------------------------------------------------------------- 读文字

    private static List<String> texts(Path file) {
        try {
            byte[] head;
            try (InputStream in = Files.newInputStream(file)) {
                head = in.readNBytes(4);
            }
            if (head.length < 4 || head[0] != 'P' || head[1] != 'K') {
                try (InputStream in = Files.newInputStream(file)) {
                    return List.of(read(in));
                }
            }
            try (ZipFile zip = new ZipFile(file.toFile(), StandardCharsets.UTF_8)) {
                return zipTexts(zip);
            }
        } catch (ZipException | IllegalArgumentException e) {
            throw unknown();
        } catch (IOException e) {
            throw new UncheckedIOException("读取聊天文件失败", e);
        }
    }

    /** 只打开聊天文字，其余条目不解压；md 有引用和明确的日期，优先 */
    private static List<String> zipTexts(ZipFile zip) throws IOException {
        if (zip.size() > ZIP_ENTRIES_MAX) {
            throw new BizException("压缩包里的文件太多，请只导出文字");
        }
        List<? extends ZipEntry> entries = zip.stream()
                .filter(e -> !e.isDirectory() && !e.getName().startsWith("__MACOSX") && rank(e) < 3)
                .sorted(Comparator.comparingInt(ChatFileParser::rank)).limit(ZIP_TEXTS_MAX).toList();
        List<String> out = new ArrayList<>();
        long total = 0;
        for (ZipEntry e : entries) {
            try (InputStream in = zip.getInputStream(e)) {
                String text = read(in);
                total += text.length();
                if (total > TEXT_MAX) {
                    throw tooLarge();
                }
                out.add(text);
            }
        }
        return out;
    }

    private static int rank(ZipEntry e) {
        String name = e.getName().toLowerCase(Locale.ROOT);
        return name.endsWith(".md") ? 0 : !name.endsWith(".txt") ? 3 : name.contains("chat") ? 1 : 2;
    }

    /** 按实际解压出的字节数限制，不信压缩包里声明的大小 */
    private static String read(InputStream in) throws IOException {
        byte[] bytes = in.readNBytes(TEXT_MAX + 1);
        if (bytes.length > TEXT_MAX) {
            throw tooLarge();
        }
        return new String(bytes, StandardCharsets.UTF_8).replaceAll("[\\uFEFF\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069]", "")
                .replace('\u202F', ' ').replace('\u00A0', ' ').replace("\r\n", "\n");
    }

    private static BizException tooLarge() {
        return new BizException("聊天文字超过 20MB，请只导出最近的聊天");
    }

    private static Parsed parseText(String text, String mineName, Integer order) {
        List<String> lines = text.lines().toList();
        if (lines.stream().anyMatch(l -> MD_DAY.matcher(l).matches())) {
            Parsed p = whatsappMd(lines, mineName);
            if (p != null) {
                return p;
            }
        }
        Parsed p = whatsappTxt(lines, mineName, order);
        return p != null ? p : alibaba(lines);
    }

    // ---------------------------------------------------------------- WhatsApp

    /** 还没分双方的一条 */
    private static final class Raw {
        private String name;
        private int[] date;
        private String time;
        private String quote;
        private final StringBuilder body = new StringBuilder();
    }

    private static Parsed whatsappMd(List<String> lines, String mineName) {
        List<Raw> raws = new ArrayList<>();
        int[] day = null;
        Raw cur = null;
        boolean inQuote = false;
        for (String l : lines) {
            Matcher d = MD_DAY.matcher(l);
            Matcher m = MD_LINE.matcher(l);
            if (d.matches()) {
                dropDayLine(raws);
                day = new int[]{num(d, 1), num(d, 2), num(d, 3)};
                cur = null;
                inQuote = false;
            } else if (day != null && m.matches()) {
                inQuote = false;
                cur = null;
                if (m.group(3) != null) {
                    cur = new Raw();
                    cur.name = m.group(3).strip();
                    cur.date = day;
                    cur.time = time(num(m, 1), num(m, 2), null);
                    cur.body.append(m.group(4));
                    raws.add(cur);
                }
            } else if (cur != null) {
                // 引用紧跟在空的消息头后面，可能跨多行，到行尾的下划线为止
                if (!inQuote && cur.quote == null && cur.body.toString().isBlank() && l.startsWith("> _")) {
                    cur.quote = l.substring(3);
                    inQuote = !endQuote(cur);
                } else if (inQuote) {
                    cur.quote += "\n" + l;
                    inQuote = !endQuote(cur);
                } else {
                    cur.body.append('\n').append(l);
                }
            }
        }
        dropDayLine(raws);
        return raws.isEmpty() ? null : whatsapp(raws, mineName, null);
    }

    /** 每天末尾的「---」是文件排版，不是聊天内容 */
    private static void dropDayLine(List<Raw> raws) {
        if (!raws.isEmpty()) {
            StringBuilder body = raws.get(raws.size() - 1).body;
            String text = DAY_LINE.matcher(body).replaceFirst("");
            body.setLength(0);
            body.append(text);
        }
    }

    private static boolean endQuote(Raw r) {
        if (!r.quote.endsWith("_")) {
            return false;
        }
        r.quote = QUOTE_NAME.matcher(r.quote.substring(0, r.quote.length() - 1)).replaceFirst("").strip();
        return true;
    }

    private static Parsed whatsappTxt(List<String> lines, String mineName, Integer order) {
        List<Raw> raws = new ArrayList<>();
        Raw cur = null;
        for (String l : lines) {
            Matcher m = APPLE.matcher(l);
            if (!m.matches()) {
                m = ANDROID.matcher(l);
            }
            if (!m.matches()) {
                if (cur != null) {
                    cur.body.append('\n').append(l);
                }
                continue;
            }
            cur = null;
            Matcher named = NAMED.matcher(m.group(8));
            if (named.matches()) {
                cur = new Raw();
                cur.name = named.group(1).strip();
                cur.date = new int[]{num(m, 1), num(m, 2), num(m, 3)};
                cur.time = time(num(m, 5), num(m, 6), m.group(4) != null ? m.group(4) : m.group(7));
                cur.body.append(named.group(2) == null ? "" : named.group(2));
                raws.add(cur);
            }
        }
        return raws.isEmpty() ? null : whatsapp(raws, mineName, order);
    }

    private static Parsed whatsapp(List<Raw> raws, String mineName, Integer order) {
        Parsed p = new Parsed();
        p.setChannel(ChatConstants.CHANNEL_WHATSAPP);
        boolean you = raws.stream().anyMatch(r -> YOU.equals(r.name));
        String mine = you ? YOU : mineName;
        // 插件导出的 txt 固定为月/日/年
        Integer dateOrder = you ? Integer.valueOf(MONTH_FIRST) : order;
        boolean dayFirst = raws.stream().anyMatch(r -> r.date[0] <= 31 && r.date[0] > 12);
        boolean monthFirst = raws.stream().anyMatch(r -> r.date[0] <= 31 && r.date[1] > 12);
        if (dayFirst && monthFirst) {
            return null;
        }
        if (dayFirst || monthFirst) {
            dateOrder = dayFirst ? DAY_FIRST : MONTH_FIRST;
        }
        for (Raw r : raws) {
            ChatLine line = new ChatLine();
            LocalDate date = date(r.date, dateOrder);
            if (date == null && dateOrder == null && r.date[0] <= 12 && r.date[1] <= 12) {
                p.setNeedOrder(true);
                if (p.getOrderExample() == null) {
                    p.setOrderExample("%02d/%02d/%d".formatted(r.date[0], r.date[1], year(r.date[2])));
                }
            } else if (date == null || r.time == null) {
                return null;
            }
            if (!classify(line, r.body.toString().strip())) {
                continue;
            }
            line.setDate(date);
            line.setTime(r.time);
            line.setQuote(r.quote == null || r.quote.isBlank() ? null : cut(r.quote, ChatConstants.QUOTE_MAX));
            boolean isMine = r.name.equals(mine);
            line.setDirection(isMine ? ChatConstants.MINE : ChatConstants.CUSTOMER);
            add(p, line);
            if (!(you && isMine)) {
                p.getNames().merge(r.name, 1, Integer::sum);
            }
        }
        if (p.getLines().isEmpty()) {
            return null;
        }
        p.setNeedMine(!you && (mine == null || mine.isEmpty() || !p.getNames().containsKey(mine)));
        if (p.isNeedMine()) {
            p.getLines().forEach(l -> l.setDirection(ChatConstants.UNKNOWN));
        } else {
            p.setContactName(mostFrequent(p.getNames(), mine));
        }
        return p;
    }

    private static LocalDate date(int[] d, Integer order) {
        if (d[0] > 31) {
            return ChatDates.date(d[0], d[1], d[2]);
        }
        if (d[0] == d[1] || order != null && order == MONTH_FIRST) {
            return ChatDates.date(year(d[2]), d[0], d[1]);
        }
        return order == null ? null : ChatDates.date(year(d[2]), d[1], d[0]);
    }

    private static int year(int y) {
        return y < 100 ? 2000 + y : y;
    }

    /** 转成 24 小时制 HH:mm；数字不合法时返回 null */
    private static String time(int hour, int minute, String mark) {
        int h = hour;
        if (mark != null) {
            String m = mark.toLowerCase(Locale.ROOT);
            boolean pm = m.startsWith("p") || List.of("下午", "傍晚", "晚上").contains(m) || "中午".equals(m) && hour < 11;
            h = pm && hour < 12 ? hour + 12 : !pm && hour == 12 && !"中午".equals(m) ? 0 : hour;
        }
        return h > 23 || minute > 59 ? null : "%02d:%02d".formatted(h, minute);
    }

    /** 占位文字换成内容类型，说明文字保留；已删除的消息、没有内容的返回 false */
    private static boolean classify(ChatLine line, String body) {
        if (DELETED.matcher(body).matches()) {
            return false;
        }
        String text = body;
        String word = "";
        for (Matcher m = TAG.matcher(text); m.find(); m = TAG.matcher(text)) {
            int type = TAGS.get(m.group(1));
            if (type != 0 && line.getType() == ChatConstants.TEXT) {
                line.setType(type);
                word = type == ChatConstants.OTHER ? m.group(1) : "";
            }
            text = text.substring(m.end());
        }
        Matcher m = OMITTED.matcher(text);
        if (m.find()) {
            String name = m.group(3) != null ? m.group(3) : m.group(4);
            if (line.getType() == ChatConstants.TEXT) {
                line.setType(name != null ? typeOfFile(name) : typeOfWord(m.group()));
                word = line.getType() == ChatConstants.OTHER ? otherWord(m.group()) : "";
            }
            text = m.replaceFirst(Matcher.quoteReplacement(name != null && line.getType() == ChatConstants.FILE ? name : ""));
        }
        text = (word + " " + text.strip()).strip();
        line.setContent(cut(text, ChatConstants.CONTENT_MAX));
        return line.getType() != ChatConstants.TEXT || !text.isEmpty();
    }

    private static int typeOfWord(String s) {
        String w = s.toLowerCase(Locale.ROOT);
        if (w.contains("图片") || w.contains("image") || w.contains("album")) {
            return ChatConstants.IMAGE;
        }
        if (w.contains("音") || w.contains("audio")) {
            return ChatConstants.VOICE;
        }
        return w.contains("文档") || w.contains("document") ? ChatConstants.FILE : ChatConstants.OTHER;
    }

    private static String otherWord(String s) {
        String w = s.toLowerCase(Locale.ROOT);
        return w.contains("贴图") || w.contains("sticker") ? "贴图" : w.contains("视频") || w.contains("video") ? "视频" : "媒体";
    }

    private static int typeOfFile(String name) {
        String ext = name.substring(name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
        if (List.of("jpg", "jpeg", "png", "webp", "gif", "heic").contains(ext)) {
            return ChatConstants.IMAGE;
        }
        if (List.of("opus", "ogg", "m4a", "mp3", "aac", "amr").contains(ext)) {
            return ChatConstants.VOICE;
        }
        return List.of("mp4", "mov", "3gp").contains(ext) ? ChatConstants.OTHER : ChatConstants.FILE;
    }

    // ---------------------------------------------------------------- 阿里国际站

    private static Parsed alibaba(List<String> lines) {
        Parsed p = new Parsed();
        p.setChannel(ChatConstants.CHANNEL_ALIBABA);
        List<ChatLine> out = new ArrayList<>();
        Matcher head = null;
        List<String> body = new ArrayList<>();
        for (String l : lines) {
            Matcher m = ALI_HEAD.matcher(l);
            if (m.matches() && !m.group(1).contains("](")) {
                aliMessage(p, head, body, out);
                head = m;
                body = new ArrayList<>();
                if (m.group(6) != null) {
                    body.add(m.group(6));
                }
            } else if (head != null) {
                body.add(l);
            }
        }
        aliMessage(p, head, body, out);
        if (out.isEmpty()) {
            return null;
        }
        // 整份倒序，同一分钟里的也倒着放：整体反转后再按时间稳定排序
        Collections.reverse(out);
        out.sort(Comparator.comparing(ChatLine::getDate).thenComparing(ChatLine::getTime));
        out.forEach(l -> add(p, l));
        p.setContactName(mostFrequent(p.getNames(), null));
        return p;
    }

    private static void aliMessage(Parsed p, Matcher head, List<String> body, List<ChatLine> out) {
        LocalDate date = head == null ? null : ChatDates.date(num(head, 2), num(head, 3), num(head, 4));
        if (date == null) {
            return;
        }
        List<String> kept = new ArrayList<>();
        List<String> code = new ArrayList<>();
        boolean inCode = false;
        boolean status = false;
        for (String raw : body) {
            String l = raw.strip();
            if (l.startsWith("```")) {
                if (!inCode && l.length() > 3) {
                    code.add(l.substring(3));
                }
                inCode = !inCode;
            } else if (inCode) {
                code.add(raw);
            } else if ("Read".equals(l) || "Unread".equals(l)) {
                status = true;
            } else if (ALI_RECALLED.contains(l)) {
                return;
            } else if (ALI_NOTICES.stream().noneMatch(l::startsWith) && !l.contains("](chrome-extension://")) {
                kept.add(raw);
            }
        }
        ChatLine line = new ChatLine();
        // 原文后面的代码块是同一段内容的重复，只有没有原文时才用它
        if (!aliContent(line, String.join("\n", kept)) && !aliContent(line, aliCode(code))) {
            return;
        }
        String name = head.group(1).strip();
        line.setDirection(!name.isEmpty() ? ChatConstants.CUSTOMER : status ? ChatConstants.MINE : ChatConstants.UNKNOWN);
        line.setDate(date);
        line.setTime(head.group(5));
        if (!name.isEmpty()) {
            p.getNames().merge(name, 1, Integer::sum);
        }
        out.add(line);
    }

    private static String aliCode(List<String> code) {
        return String.join("\n", code.stream().filter(l -> ALI_NOTICES.stream().noneMatch(l.strip()::startsWith)).toList());
    }

    /** 图片、附件只记类型和文件名，不保存链接（链接带平台账号参数） */
    private static boolean aliContent(ChatLine line, String body) {
        String text = body;
        boolean image = MD_IMAGE.matcher(text).find();
        text = MD_IMAGE.matcher(text).replaceAll("");
        image |= text.toLowerCase(Locale.ROOT).contains("<img");
        boolean video = text.toLowerCase(Locale.ROOT).contains("<video");
        boolean file = false;
        Matcher m = MD_LINK.matcher(text);
        StringBuilder sb = new StringBuilder();
        while (m.find()) {
            String label = FILE_SIZE.matcher(m.group(1)).replaceAll("").strip();
            file |= m.group(2).contains("downloadFile") || m.group(2).contains("clouddisk");
            m.appendReplacement(sb, Matcher.quoteReplacement(label));
        }
        text = m.appendTail(sb).toString();
        text = HTML_TAG.matcher(text).replaceAll("\n").replaceAll("\n{3,}", "\n\n").strip();
        text = MD_ESCAPE.matcher(text).replaceAll("$1");
        line.setType(file ? ChatConstants.FILE : video ? ChatConstants.OTHER : image && text.isEmpty() ? ChatConstants.IMAGE : ChatConstants.TEXT);
        line.setContent(cut(video && text.isEmpty() ? "视频" : text, ChatConstants.CONTENT_MAX));
        return line.getType() != ChatConstants.TEXT || !text.isEmpty();
    }

    // ---------------------------------------------------------------- 共用

    private static void add(Parsed p, ChatLine line) {
        line.setSeq(p.getLines().size() + 1);
        p.getLines().add(line);
    }

    private static String mostFrequent(Map<String, Integer> names, String except) {
        return names.entrySet().stream().filter(e -> !e.getKey().equals(except)).max(Map.Entry.comparingByValue())
                .map(Map.Entry::getKey).orElse("");
    }

    private static String cut(String s, int max) {
        return s.length() > max ? s.substring(0, max) : s;
    }

    private static int num(Matcher m, int group) {
        return Integer.parseInt(m.group(group));
    }
}
