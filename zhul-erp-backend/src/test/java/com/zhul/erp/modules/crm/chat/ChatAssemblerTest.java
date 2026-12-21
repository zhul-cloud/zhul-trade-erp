package com.zhul.erp.modules.crm.chat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.zhul.erp.modules.crm.chat.support.ChatAssembler;
import com.zhul.erp.modules.crm.chat.support.ChatDates;
import com.zhul.erp.modules.crm.chat.support.ChatKeys;
import com.zhul.erp.modules.crm.chat.support.ChatLine;
import com.zhul.erp.modules.crm.chat.support.ChatResult;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 日期换算、重叠合并与去重键（spec「确定消息日期」「合并重叠截图」「重复上传不重复保存」） */
class ChatAssemblerTest {

    private static final LocalDate SHOT = LocalDate.of(2026, 12, 21);
    private static final ObjectMapper JSON = new ObjectMapper();

    private final ArrayNode parts = JSON.createArrayNode();

    /** 每项「昨天」形式为日期分隔；「客 09:00 内容」「我 09:00 内容」为消息，末尾「…」表示没截全，时间写「-」表示看不到 */
    private ChatAssemblerTest part(int image, String floating, String... items) {
        ObjectNode p = parts.addObject().put("image", image).put("floatingDate", floating);
        ArrayNode arr = p.putArray("items");
        for (String s : items) {
            if (!s.startsWith("客 ") && !s.startsWith("我 ")) {
                arr.addObject().put("kind", "date").put("text", s);
                continue;
            }
            String[] x = s.split(" ", 3);
            boolean cut = x[2].endsWith("…");
            arr.addObject().put("kind", "message").put("from", "客".equals(x[0]) ? "customer" : "me")
                    .put("time", "-".equals(x[1]) ? "" : x[1]).put("type", "text")
                    .put("text", cut ? x[2].substring(0, x[2].length() - 1) : x[2]).put("truncated", cut);
        }
        return this;
    }

    private List<String> lines() {
        return assemble().getMessages().stream().map(ChatAssemblerTest::text).toList();
    }

    private ChatResult assemble() {
        return ChatAssembler.assemble(parts, SHOT);
    }

    private static String text(ChatLine l) {
        return (l.getDate() == null ? "?" + l.getGroup() : l.getDate().toString().substring(5)) + " " + l.getTime() + " " + l.getContent();
    }

    @ParameterizedTest
    @CsvSource({"今天,2026-12-21", "昨天,2026-12-20", "Yesterday,2026-12-20", "星期五,2026-12-18", "周一,2026-12-14", "Sunday,2026-12-20",
            "2026年12月11日,2026-12-11", "12月11日,2026-12-11", "25/11/2026,2026-11-25", "11/25/26,2026-11-25", "'December 3, 2026',2026-12-03",
            "3 Dec,2026-12-03", "2026-12-01,2026-12-01"})
    void separators(String text, LocalDate expected) {
        assertEquals(expected, ChatDates.resolve(text, SHOT));
    }

    @Test
    void separators_crossYearAndUnsure() {
        assertEquals(LocalDate.of(2026, 12, 30), ChatDates.resolve("12月30日", LocalDate.of(2027, 1, 2)));
        assertEquals(LocalDate.of(2026, 12, 31), ChatDates.resolve("昨天", LocalDate.of(2027, 1, 1)));
        assertNull(ChatDates.resolve("03/04/2026", SHOT), "分不清日月");
        assertNull(ChatDates.resolve("2026年12月25日", SHOT), "晚于截图日期");
        assertNull(ChatDates.resolve("2026年2月30日", SHOT));
        assertNull(ChatDates.resolve("未读消息", SHOT));
        assertNull(ChatDates.resolve(null, SHOT));
    }

    @Test
    void yesterday_appliesToFollowing() {
        part(1, "", "昨天", "客 09:00 a", "我 09:05 b");
        assertEquals(List.of("12-20 09:00 a", "12-20 09:05 b"), lines());
        assertTrue(assemble().getGroups().isEmpty());
    }

    @Test
    void floatingDate_notUsed_crossDaySplit() {
        part(1, "2026年12月11日", "我 22:42 welcome", "客 00:46 need quote", "客 00:51 photo", "昨天", "我 10:48 price");
        ChatResult r = assemble();
        assertEquals(List.of("?1 22:42 welcome", "?2 00:46 need quote", "?2 00:51 photo", "12-20 10:48 price"),
                r.getMessages().stream().map(ChatAssemblerTest::text).toList());
        ChatResult.DateGroup second = r.getGroups().get(1);
        assertEquals("CROSS", second.getReason());
        assertEquals("22:42", second.getPrevTime());
        assertEquals(2, second.getCount());
        assertEquals(LocalDate.of(2026, 12, 11), r.getGroups().get(0).getHint(), "只作参考");
    }

    @Test
    void timeBackwardsUnderSeparator_restLeftBlank() {
        part(1, "", "昨天", "客 22:00 a", "客 00:10 b", "客 00:20 c");
        assertEquals(List.of("12-20 22:00 a", "?1 00:10 b", "?1 00:20 c"), lines());
    }

    @Test
    void overlap_mergedOnce_dateCarried() {
        part(1, "", "昨天", "客 09:00 a", "我 09:01 b", "客 09:02 c", "我 09:03 d");
        part(2, "", "我 09:01 b", "客 09:02 c", "我 09:03 d", "客 09:10 e");
        assertEquals(List.of("12-20 09:00 a", "12-20 09:01 b", "12-20 09:02 c", "12-20 09:03 d", "12-20 09:10 e"), lines());
    }

    @Test
    void noOverlap_dateNotCarried() {
        part(1, "", "昨天", "客 09:00 a");
        part(2, "", "客 11:00 x", "我 11:05 y");
        assertEquals(List.of("12-20 09:00 a", "?1 11:00 x", "?1 11:05 y"), lines());
        assertEquals("GAP", assemble().getGroups().get(0).getReason());
    }

    @Test
    void truncated_replacedByFull() {
        part(1, "", "昨天", "客 09:00 a", "客 09:02 We can accept 30%…");
        part(2, "", "客 09:02 We can accept 30% deposit", "我 09:05 ok");
        ChatResult r = assemble();
        assertEquals(List.of("12-20 09:00 a", "12-20 09:02 We can accept 30% deposit", "12-20 09:05 ok"),
                r.getMessages().stream().map(ChatAssemblerTest::text).toList());
        assertEquals(false, r.getMessages().get(1).isTruncated());
        assertEquals(2, r.getMessages().get(1).getImage(), "看原图时打开有全文的那张");
    }

    @Test
    void truncated_keptWhenNoFull() {
        part(1, "", "昨天", "客 09:02 We can accept…");
        assertTrue(assemble().getMessages().get(0).isTruncated());
    }

    @Test
    void repeatedOk_outsideOverlapKept() {
        part(1, "", "昨天", "客 09:00 ok", "我 09:01 b", "客 09:02 ok");
        part(2, "", "客 - ok", "我 09:30 d");
        assertEquals(List.of("ok", "b", "ok", "ok", "d"), assemble().getMessages().stream().map(ChatLine::getContent).toList(),
                "没有时间的一条短内容不能当作重叠");
    }

    @Test
    void unreadableSeparator_startsNewGroup() {
        part(1, "", "昨天", "客 09:00 a", "03/04/2026", "客 10:00 b");
        assertEquals(List.of("12-20 09:00 a", "?1 10:00 b"), lines());
    }

    @Test
    void emptyParts() {
        assertTrue(assemble().getMessages().isEmpty());
        part(1, "");
        assertTrue(assemble().getMessages().isEmpty());
    }

    @Test
    void dedupKeys() {
        Map<String, Integer> seen = new HashMap<>();
        String ok = ChatKeys.contentKey(1, "Ok, thanks");
        assertEquals(ok, ChatKeys.contentKey(1, " ok，thanks\n"), "空白、大小写、全半角不影响");
        String first = ChatKeys.dedupKey(1, 1, SHOT, "09:00", ok, seen);
        assertNotEquals(first, ChatKeys.dedupKey(1, 1, SHOT, "09:00", ok, seen), "同一分钟说了两次，都要保留");
        assertEquals(first, ChatKeys.dedupKey(1, 1, SHOT, "09:00", ok, new HashMap<>()), "再次上传时对得上");
        assertNotEquals(first, ChatKeys.dedupKey(1, 2, SHOT, "09:00", ok, new HashMap<>()));
        assertNotEquals(first, ChatKeys.dedupKey(2, 1, SHOT, "09:00", ok, new HashMap<>()));
        assertNull(ChatKeys.dedupKey(1, 1, SHOT, "", ok, seen));
        assertNull(ChatKeys.dedupKey(1, 1, null, "09:00", ok, seen));
        assertNotEquals(ChatKeys.contentKey(2, ""), ChatKeys.contentKey(3, ""));
    }
}
