package com.zhul.erp.modules.listing.support;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 商品规格与平台选项的精确匹配（spec product/listing-sheet「属性填写」）。
 * 换算单位后相等才选中；范围、多个额定值、资料冲突都不自动选，不取最接近的值。
 */
public final class ListingSpecs {

    /** 一条商品规格 */
    public record Spec(Long id, String label, String value, String unit, String evidence) {
        /** 值连同单位的原文 */
        public String text() {
            return ((value == null ? "" : value.trim()) + " " + (unit == null ? "" : unit.trim())).trim();
        }

        public String full() {
            return label + " " + text();
        }

        /** 证据「待确认」的不作依据 */
        public boolean usable() {
            return (evidence == null || !evidence.contains("待确认")) && !text().isEmpty();
        }
    }

    /**
     * 匹配结果。values 为选中的选项原文；real 为平台没有对应选项时的真实值；
     * confirm 不为空表示要人工确认；basis 为依据的规格原文
     */
    public record Match(List<String> values, String real, String confirm, String basis) {
        static final Match NONE = new Match(List.of(), null, null, null);
    }

    private static final String HAN = "[\\u4e00-\\u9fa5]";
    private static final Pattern RANGE = Pattern.compile("\\d\\s*(?:[a-zA-Z]{1,3}\\s*)?(?:[-–—~～…]|\\.{2,3}|至|到)\\s*\\d");
    /** 同一个值在不同工况下有不同额定值的标记 */
    private static final Pattern DUTY = Pattern.compile("(?<![A-Za-z])(ND|LD|HD|LO|HO|SLD|CT|VT)(?![A-Za-z])");
    private static final Pattern POWER = Pattern.compile("(\\d+(?:\\.\\d+)?)\\s*(kW|W)(?![A-Za-z])", Pattern.CASE_INSENSITIVE);
    private static final Pattern VOLTAGE = Pattern.compile("(\\d+(?:\\.\\d+)?)\\s*(kV|V)(?:\\s*(?:AC|DC)|(?![A-Za-z]))", Pattern.CASE_INSENSITIVE);
    /** 380/400 V 这类共用一个单位的写法 */
    private static final Pattern SLASHED = Pattern.compile("\\d\\s*[/／]\\s*\\d+(?:\\.\\d+)?\\s*[kK]?[VWvw]");
    private static final Pattern RESOLUTION = Pattern.compile("(\\d{3,4})\\s*[xX×*✕]\\s*(\\d{3,4})");
    private static final Pattern COUNT = Pattern.compile("^(\\d+)\\s*(?:点|路|points?)?$", Pattern.CASE_INSENSITIVE);
    private static final Pattern THREE = Pattern.compile("三相|(?<![\\d.])3\\s*(?:相|AC|~|-?phase)|three[\\s-]*phase", Pattern.CASE_INSENSITIVE);
    private static final Pattern SINGLE = Pattern.compile("单相|(?<![\\d.])1\\s*(?:相|AC|~|-?phase)|single[\\s-]*phase", Pattern.CASE_INSENSITIVE);

    private ListingSpecs() {
    }

    /** 名称对得上、可以作依据的规格 */
    public static List<Spec> pick(Collection<Spec> specs, String matchSpecs) {
        if (matchSpecs == null || matchSpecs.isBlank()) {
            return List.of();
        }
        Set<String> names = new LinkedHashSet<>();
        for (String n : matchSpecs.split("[,，]")) {
            if (!n.isBlank()) {
                names.add(key(n));
            }
        }
        return specs.stream().filter(s -> s.label() != null && names.contains(key(s.label())) && s.usable()).toList();
    }

    /** 按选项类型匹配；single 表示平台只能选一个 */
    public static Match match(Collection<Spec> specs, String matchSpecs, List<String> options, boolean single) {
        List<Spec> hits = pick(specs, matchSpecs);
        if (hits.isEmpty() || options.isEmpty()) {
            return Match.NONE;
        }
        String basis = String.join("；", hits.stream().map(Spec::full).toList());
        if (has(options, "three phase") && has(options, "single phase")) {
            return phase(hits, options, basis);
        }
        if (options.stream().anyMatch(o -> RESOLUTION.matcher(o).matches())) {
            return measured(hits, options, basis, ListingSpecs::resolution);
        }
        if (options.stream().filter(o -> !other(o)).allMatch(o -> POWER.matcher(o).matches())) {
            return measured(hits, options, basis, t -> quantities(t, POWER));
        }
        if (options.stream().filter(o -> !other(o)).allMatch(o -> VOLTAGE.matcher(o).matches())) {
            return measured(hits, options, basis, t -> quantities(t, VOLTAGE));
        }
        if (options.stream().filter(o -> !other(o)).allMatch(o -> COUNT.matcher(o).matches())) {
            return measured(hits, options, basis, ListingSpecs::count);
        }
        return words(hits, options, basis, single);
    }

    /** 一条资料里的量：canonical 相同即相等；ambiguous 表示范围或多个工况 */
    private record Quantity(Set<String> canonical, boolean range, boolean many) {
    }

    private interface Reader {
        Quantity read(String text);
    }

    private static Match measured(List<Spec> hits, List<String> options, String basis, Reader reader) {
        Set<String> values = new LinkedHashSet<>();
        Set<String> reals = new LinkedHashSet<>();
        boolean range = false;
        boolean many = false;
        for (Spec s : hits) {
            Quantity q = reader.read(s.text());
            if (q == null) {
                continue;
            }
            range |= q.range();
            many |= q.many();
            values.addAll(q.canonical());
            reals.add(s.text());
        }
        if (reals.isEmpty()) {
            return new Match(List.of(), null, "资料为「" + basis + "」，没有自动匹配，请人工选择", basis);
        }
        if (range && !many && (reals.size() == 1 || values.size() <= 2)) {
            return unlisted(options, reals.iterator().next(), "范围值，平台只有单一值", basis);
        }
        if (range || many || values.size() > 1) {
            return new Match(List.of(), null, "资料有多个值，请人工选择", basis);
        }
        String only = values.iterator().next();
        for (String o : options) {
            Quantity q = other(o) ? null : reader.read(o);
            if (q != null && q.canonical().contains(only)) {
                return new Match(List.of(o), null, null, basis);
            }
        }
        return unlisted(options, reals.iterator().next(), "平台没有对应选项", basis);
    }

    /** 真实值已知、平台没有这个选项：填 other，附上真实值，要人工确认 */
    private static Match unlisted(List<String> options, String real, String why, String basis) {
        String other = options.stream().filter(ListingSpecs::other).findFirst().orElse(null);
        return new Match(other == null ? List.of() : List.of(other), english(real), "资料为 " + real + "，" + why, basis);
    }

    private static Quantity quantities(String text, Pattern unit) {
        String t = text.replace("／", "/");
        Set<String> out = new LinkedHashSet<>();
        Matcher m = unit.matcher(t);
        while (m.find()) {
            BigDecimal n = new BigDecimal(m.group(1));
            if (m.group(2).toLowerCase(Locale.ROOT).startsWith("k")) {
                n = n.movePointRight(3);
            }
            out.add(n.stripTrailingZeros().toPlainString());
        }
        if (out.isEmpty()) {
            return null;
        }
        return new Quantity(out, RANGE.matcher(t).find(), DUTY.matcher(t).find() || SLASHED.matcher(t).find());
    }

    private static Quantity resolution(String text) {
        Set<String> out = new LinkedHashSet<>();
        Matcher m = RESOLUTION.matcher(text);
        while (m.find()) {
            out.add(m.group(1) + "*" + m.group(2));
        }
        return out.isEmpty() ? null : new Quantity(out, false, false);
    }

    private static Quantity count(String text) {
        Matcher m = COUNT.matcher(text.trim());
        return m.matches() ? new Quantity(Set.of(new BigDecimal(m.group(1)).toPlainString()), false, false) : null;
    }

    private static Match phase(List<Spec> hits, List<String> options, String basis) {
        boolean three = hits.stream().anyMatch(s -> THREE.matcher(s.text()).find());
        boolean one = hits.stream().anyMatch(s -> SINGLE.matcher(s.text()).find());
        if (three == one) {
            return three ? new Match(List.of(), null, "资料有单相也有三相，请人工选择", basis) : Match.NONE;
        }
        String want = three ? "three phase" : "single phase";
        return new Match(options.stream().filter(o -> key(o).equals(key(want))).toList(), null, null, basis);
    }

    /** 文字选项：按分隔符拆开后逐个比较，忽略大小写、空格和连字符 */
    private static Match words(List<Spec> hits, List<String> options, String basis, boolean single) {
        Set<String> found = new LinkedHashSet<>();
        List<String> rest = new ArrayList<>();
        for (Spec s : hits) {
            for (String token : s.text().split("[、,，;；/／\\n]|\\s+(?:and|及|和)\\s+")) {
                if (token.isBlank()) {
                    continue;
                }
                String option = options.stream().filter(o -> !other(o) && key(o).equals(key(token))).findFirst().orElse(null);
                if (option == null) {
                    rest.add(token.trim());
                } else {
                    found.add(option);
                }
            }
        }
        if (found.isEmpty()) {
            return new Match(List.of(), null, "资料为「" + basis + "」，没有自动匹配，请人工选择或用 AI 填写", basis);
        }
        if (single && found.size() > 1) {
            return new Match(List.of(), null, "资料有多个值，请人工选择", basis);
        }
        return new Match(List.copyOf(found), null, rest.isEmpty() ? null : "资料里还有 " + String.join("、", rest) + "，请核对", basis);
    }

    /** 文本属性：转成可以对外的英文写法；还有中文时返回 null */
    public static String english(String text) {
        if (text == null) {
            return null;
        }
        String t = text.replaceAll("约\\s*", "").replaceAll("(\\d)\\s*(?:点|路)$", "$1")
                .replaceAll("[×✕]", " x ").replace("～", "-").replace("–", "-").replace("—", "-").replace("−", "-")
                .replace("，", ", ").replace("；", "; ").replace("（", " (").replace("）", ")")
                .replaceAll("三相", "3-phase ").replaceAll("单相", "1-phase ").replaceAll("像素|\\s*级$", "")
                .replaceAll("宽\\s*", "W ").replaceAll("高\\s*", "H ").replaceAll("深\\s*", "D ").replaceAll("长\\s*", "L ")
                .replaceAll("\\s+", " ").trim();
        return t.isEmpty() || Pattern.compile(HAN).matcher(t).find() ? null : t;
    }

    public static boolean other(String option) {
        return "other".equalsIgnoreCase(option.trim()) || "others".equalsIgnoreCase(option.trim());
    }

    private static boolean has(List<String> options, String name) {
        return options.stream().anyMatch(o -> key(o).equals(key(name)));
    }

    private static String key(String s) {
        return s.toLowerCase(Locale.ROOT).replaceAll("[\\s\\-‐‑–_]", "").replace("（", "(").replace("）", ")");
    }

    /** ISO 二字码 → 平台下拉里的写法，只列和标准英文名不同的 */
    private static final Map<String, String> ORIGIN = Map.of("TW", "Taiwan, China", "HK", "Hong Kong S.A.R.", "MO", "Macao S.A.R.",
            "KR", "South Korea", "RU", "Russian Federation", "CZ", "Czech Republic", "SK", "Slovakia (Slovak Republic)",
            "TR", "Turkey", "MK", "Macedonia", "HR", "Croatia (local name: Hrvatska)");

    /** 原产地英文名；代码无效时为 null */
    public static String origin(String iso) {
        if (iso == null || !iso.matches("[A-Za-z]{2}")) {
            return null;
        }
        String code = iso.toUpperCase(Locale.ROOT);
        if (!Set.of(Locale.getISOCountries()).contains(code)) {
            return null;
        }
        return ORIGIN.getOrDefault(code, new Locale.Builder().setRegion(code).build().getDisplayCountry(Locale.ENGLISH));
    }
}
