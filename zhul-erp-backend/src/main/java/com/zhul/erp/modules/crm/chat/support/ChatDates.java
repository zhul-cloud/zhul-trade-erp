package com.zhul.erp.modules.crm.chat.support;

import java.time.DateTimeException;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** 把截图里日期分隔的原文换成日期；换不出来或晚于截图日期时返回 null，由业务员选，不猜（spec「确定消息日期」） */
public final class ChatDates {

    private static final Pattern YMD = Pattern.compile("(\\d{4})\\s*[年/.\\-]\\s*(\\d{1,2})\\s*[月/.\\-]\\s*(\\d{1,2})\\s*日?");
    private static final Pattern MD_CN = Pattern.compile("(\\d{1,2})\\s*月\\s*(\\d{1,2})\\s*日");
    private static final Pattern NUMERIC = Pattern.compile("(\\d{1,2})[/.\\-](\\d{1,2})[/.\\-](\\d{4}|\\d{2})");
    private static final Pattern MONTH_FIRST = Pattern.compile("([a-z]{3,9})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?");
    private static final Pattern DAY_FIRST = Pattern.compile("(\\d{1,2})(?:st|nd|rd|th)?\\s+([a-z]{3,9})\\.?(?:,?\\s+(\\d{4}))?");
    private static final List<String> MONTHS = List.of("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec");
    private static final Map<Character, DayOfWeek> CN_WEEK = Map.of('一', DayOfWeek.MONDAY, '二', DayOfWeek.TUESDAY, '三', DayOfWeek.WEDNESDAY,
            '四', DayOfWeek.THURSDAY, '五', DayOfWeek.FRIDAY, '六', DayOfWeek.SATURDAY, '日', DayOfWeek.SUNDAY, '天', DayOfWeek.SUNDAY);
    private static final Pattern CN_WEEK_TEXT = Pattern.compile("(?:星期|周|礼拜|週)([一二三四五六日天])");

    private ChatDates() {
    }

    public static LocalDate resolve(String text, LocalDate shotDate) {
        LocalDate d = text == null ? null : parse(text.strip().toLowerCase(Locale.ROOT), shotDate);
        return d == null || d.isAfter(shotDate) ? null : d;
    }

    private static LocalDate parse(String s, LocalDate shot) {
        if (List.of("今天", "今日", "today").contains(s)) {
            return shot;
        }
        if (List.of("昨天", "昨日", "yesterday").contains(s)) {
            return shot.minusDays(1);
        }
        Matcher m = YMD.matcher(s);
        if (m.find()) {
            return date(num(m, 1), num(m, 2), num(m, 3));
        }
        m = MD_CN.matcher(s);
        if (m.find()) {
            return lastBefore(num(m, 1), num(m, 2), shot);
        }
        m = NUMERIC.matcher(s);
        if (m.find()) {
            int a = num(m, 1);
            int b = num(m, 2);
            int year = num(m, 3) < 100 ? 2000 + num(m, 3) : num(m, 3);
            if (a > 12 || a == b) {
                return date(year, b, a);
            }
            // 两段都不超过 12 时分不清日月
            return b > 12 ? date(year, a, b) : null;
        }
        m = MONTH_FIRST.matcher(s);
        if (m.find() && month(m.group(1)) > 0) {
            return english(month(m.group(1)), num(m, 2), m.group(3), shot);
        }
        m = DAY_FIRST.matcher(s);
        if (m.find() && month(m.group(2)) > 0) {
            return english(month(m.group(2)), num(m, 1), m.group(3), shot);
        }
        DayOfWeek w = weekday(s);
        if (w == null) {
            return null;
        }
        // 聊天软件只对最近一周内的日子写星期几；与截图当天同名的是 7 天前
        int back = Math.floorMod(shot.getDayOfWeek().getValue() - w.getValue(), 7);
        return shot.minusDays(back == 0 ? 7 : back);
    }

    private static DayOfWeek weekday(String s) {
        Matcher m = CN_WEEK_TEXT.matcher(s);
        if (m.matches()) {
            return CN_WEEK.get(m.group(1).charAt(0));
        }
        for (DayOfWeek d : DayOfWeek.values()) {
            String name = d.name().toLowerCase(Locale.ROOT);
            if (s.equals(name) || s.equals(name.substring(0, 3))) {
                return d;
            }
        }
        return null;
    }

    private static LocalDate english(int month, int day, String year, LocalDate shot) {
        return year == null ? lastBefore(month, day, shot) : date(Integer.parseInt(year), month, day);
    }

    /** 没写年份：取截图日期当天或之前最近的那一天（跨年时落在去年） */
    private static LocalDate lastBefore(int month, int day, LocalDate shot) {
        LocalDate d = date(shot.getYear(), month, day);
        return d != null && d.isAfter(shot) ? date(shot.getYear() - 1, month, day) : d;
    }

    static LocalDate date(int year, int month, int day) {
        try {
            return LocalDate.of(year, month, day);
        } catch (DateTimeException e) {
            return null;
        }
    }

    private static int month(String s) {
        return MONTHS.indexOf(s.substring(0, 3)) + 1;
    }

    private static int num(Matcher m, int group) {
        return Integer.parseInt(m.group(group));
    }
}
