package com.zhul.erp.modules.crm.chat;

import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.modules.crm.chat.support.ChatFileParser;
import com.zhul.erp.modules.crm.chat.support.ChatFileParser.Parsed;
import com.zhul.erp.modules.crm.chat.support.ChatLine;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.List;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 导出文件解析（spec crm/chat-record「上传导出文件」），内容均为虚构 */
class ChatFileParserTest {

    @TempDir
    Path dir;

    private Path file(String name, String text) throws IOException {
        return Files.writeString(dir.resolve(name), text);
    }

    private Path zip(String... nameAndText) throws IOException {
        Path p = dir.resolve("chat.zip");
        try (ZipOutputStream z = new ZipOutputStream(Files.newOutputStream(p))) {
            for (int i = 0; i < nameAndText.length; i += 2) {
                z.putNextEntry(new ZipEntry(nameAndText[i]));
                z.write(nameAndText[i + 1].getBytes(StandardCharsets.UTF_8));
            }
        }
        return p;
    }

    private Parsed parse(String text) throws IOException {
        return ChatFileParser.parse(file("c.txt", text), null, null);
    }

    private static String at(ChatLine l) {
        return l.getDate() + " " + l.getTime() + " " + l.getDirection() + " " + l.getType() + " " + l.getContent();
    }

    @Test
    void apple_multilineSystemAndMedia() throws IOException {
        String text = """
                [25/12/2026, 9:05:01 PM] Omar Nasser: Messages and calls are end-to-end encrypted.
                [25/12/2026, 9:05:30 PM] Omar Nasser: Need price:
                10 pcs ATV320

                urgent
                [25/12/2026, 9:06:00 PM] Mia: \u200Eimage omitted
                [26/12/2026, 12:01:00 AM] Mia: ok""";
        Parsed ask = parse(text);
        assertTrue(ask.isNeedMine());
        assertFalse(ask.isNeedOrder(), "有一段大于 12 就能确定顺序");
        assertEquals("{Omar Nasser=2, Mia=2}", ask.getNames().toString());
        assertEquals(0, ask.getLines().get(0).getDirection());

        Parsed p = ChatFileParser.parse(file("c.txt", text), "Mia", null);
        assertFalse(p.isNeedMine());
        assertEquals("Omar Nasser", p.getContactName());
        assertEquals("2026-12-25 21:05 1 1 Need price:\n10 pcs ATV320\n\nurgent", at(p.getLines().get(1)));
        assertEquals("2026-12-25 21:06 2 2 ", at(p.getLines().get(2)));
        assertEquals("2026-12-26 00:01 2 1 ok", at(p.getLines().get(3)));
        assertTrue(ChatFileParser.parse(file("c.txt", text), "Nobody", null).isNeedMine(), "记住的名字不在文件里时重新选");
    }

    @Test
    void android_systemLineSkippedAndMonthFirst() throws IOException {
        Parsed p = ChatFileParser.parse(file("c.txt", """
                12/25/26, 21:05 - Messages and calls are end-to-end encrypted. No one outside can read them.
                12/25/26, 21:06 - Omar: hello
                12/25/26, 21:07 - Mia: PI-001.pdf (file attached)
                12/25/26, 21:08 - Mia: <Media omitted>
                12/25/26, 21:09 - Mia: This message was deleted"""), "Mia", null);
        assertEquals(List.of("2026-12-25 21:06 1 1 hello", "2026-12-25 21:07 2 3 PI-001.pdf"),
                p.getLines().subList(0, 2).stream().map(ChatFileParserTest::at).toList());
        assertEquals(3, p.getLines().size(), "系统提示与已删除的消息不算");
        assertEquals(5, p.getLines().get(2).getType());
    }

    @Test
    void chineseLocale_yearFirst() throws IOException {
        Parsed p = ChatFileParser.parse(file("c.txt", """
                [2026/3/4 下午3:04:05] Omar: a
                [2026/3/4 中午12:30:05] Omar: b
                [2026/3/4 凌晨12:30:05] Omar: c"""), "Mia", null);
        assertTrue(p.isNeedMine());
        assertEquals(List.of("15:04", "12:30", "00:30"), p.getLines().stream().map(ChatLine::getTime).toList());
        assertEquals(LocalDate.of(2026, 3, 4), p.getLines().get(0).getDate());
    }

    @Test
    void ambiguousOrder_askedThenApplied() throws IOException {
        String text = "[03/04/2026, 10:00:00] Omar: hi\n[05/04/2026, 10:00:00] Mia: hello";
        Parsed ask = ChatFileParser.parse(file("c.txt", text), "Mia", null);
        assertTrue(ask.isNeedOrder());
        assertEquals("03/04/2026", ask.getOrderExample());
        assertNull(ask.getLines().get(0).getDate());
        assertEquals(LocalDate.of(2026, 4, 3),
                ChatFileParser.parse(file("c.txt", text), "Mia", ChatFileParser.DAY_FIRST).getLines().get(0).getDate());
        assertEquals(LocalDate.of(2026, 3, 4),
                ChatFileParser.parse(file("c.txt", text), "Mia", ChatFileParser.MONTH_FIRST).getLines().get(0).getDate());
        assertFalse(parse("[03/03/2026, 10:00:00] Omar: hi").isNeedOrder(), "日月相同不用问");
    }

    private static final String PLUGIN_MD = """
            # WhatsApp 聊天导出: Omar +968 9000 0000
            导出日期: 2026年12月21日 9:00

            ---

            ## 2026年12月10日

            [9:01] __消息和通话已进行端到端加密。__

            [9:05] **Omar +968 9000 0000:** Need price

            ---

            ## 2026年12月11日

            [0:46] **你:**
            > _Omar +968 9000 0000: Need
            price_
            USD 118.00

            [0:47] **你:** [图片]

            [0:47] **你:** [图片]

            [0:48] **Omar +968 9000 0000:** [已转发] see file

            [0:49] **Omar +968 9000 0000:** [文档] list.xlsx
            """;
    private static final String PLUGIN_TXT = """
            [12/10/26, 9:01:00 AM] 消息和通话已进行端到端加密。
            [12/10/26, 9:05:00 AM] Omar +968 9000 0000: Need price
            [12/11/26, 12:46:00 AM] 你: USD 118.00
            [12/11/26, 12:47:10 AM] 你: [图片]
            [12/11/26, 12:47:20 AM] 你: [图片]""";

    @Test
    void pluginZip_onlyMdRead_quotesKept() throws IOException {
        Parsed p = ChatFileParser.parse(zip("chat.txt", PLUGIN_TXT, "chat.md", PLUGIN_MD), null, null);
        assertFalse(p.isNeedMine(), "我方写作「你」，不用问");
        assertFalse(p.isNeedOrder());
        assertEquals("Omar +968 9000 0000", p.getContactName());
        assertEquals(List.of("2026-12-10 09:05 1 1 Need price", "2026-12-11 00:46 2 1 USD 118.00", "2026-12-11 00:47 2 2 ",
                        "2026-12-11 00:47 2 2 ", "2026-12-11 00:48 1 1 see file", "2026-12-11 00:49 1 3 list.xlsx"),
                p.getLines().stream().map(ChatFileParserTest::at).toList(), "只导入一份；同一分钟连发的两张图都保留；日末分隔线不算内容");
        assertEquals("Need\nprice", p.getLines().get(1).getQuote());
    }

    @Test
    void pluginTxt_monthFirstWithoutAsking() throws IOException {
        Parsed p = ChatFileParser.parse(zip("chat.txt", PLUGIN_TXT), null, null);
        assertFalse(p.isNeedOrder());
        assertEquals("2026-12-11 00:46 2 1 USD 118.00", at(p.getLines().get(1)));
    }

    @Test
    void alibaba_reversedNoticesAndAttachments() throws IOException {
        Parsed p = parse("""
                Show more messages
                2026-12-20 10:02
                USD 118 \\[in stock\\]

                ```
                USD 118 [in stock]
                ```
                Read
                2026-12-20 10:02
                Hello
                Unread
                Omar Nasser2026-12-20 10:01[
                PO-88.pdf
                120.5 K
                ](https://clouddisk.alibaba.com/file/downloadFile.htm?appkey=OneChat&id=1)
                Omar Nasser2026-12-20 10:00
                Need price, last order 2026-11-01 10:00 was fine
                Since you have intervened in the session, the automatic reception will no longer be triggered.
                2026-12-20 09:30
                You've recalled a message.
                Read
                2026-12-20 09:20
                Please check the shipping mark.
                Omar Nasser2026-12-20 09:10
                ![](https://clouddisk.alibaba.com/file/redirectFileUrl.htm?appkey=OneChat&id=2)
                2026-12-20 09:00
                Read
                """);
        assertEquals(2, p.getChannel());
        assertFalse(p.isNeedMine());
        assertEquals("Omar Nasser", p.getContactName());
        assertEquals(List.of("2026-12-20 09:10 1 2 ", "2026-12-20 09:20 0 1 Please check the shipping mark.",
                "2026-12-20 10:00 1 1 Need price, last order 2026-11-01 10:00 was fine", "2026-12-20 10:01 1 3 PO-88.pdf",
                "2026-12-20 10:02 2 1 Hello", "2026-12-20 10:02 2 1 USD 118 [in stock]"),
                p.getLines().stream().map(ChatFileParserTest::at).toList());
    }

    @Test
    void htmlKeptAsPlainText() throws IOException {
        Parsed p = parse("[25/12/2026, 21:05:30] Omar: <script>alert(1)</script>");
        assertEquals("<script>alert(1)</script>", p.getLines().get(0).getContent());
    }

    @Test
    void unknownFormats_rejected() throws IOException {
        for (Path f : List.of(file("a.md", "# 会议纪要\n\n2026-12-01 讨论价格"), file("empty.txt", ""),
                file("fake.zip", "PK\u0003\u0004 not a zip"), zip("photo.jpg", "x", "notes.txt", "hello"),
                file("mixed.txt", "[25/12/2026, 10:00] A: x\n[12/25/2026, 10:00] B: y"),
                file("badtime.txt", "[25/12/2026, 29:00] A: x"))) {
            BizException e = assertThrows(BizException.class, () -> ChatFileParser.parse(f, null, null), f.toString());
            assertEquals("没有认出聊天格式，请改用截图", e.getMessage());
        }
    }

    @Test
    void maliciousZips_limited() throws IOException {
        Path bomb = dir.resolve("bomb.zip");
        try (OutputStream out = Files.newOutputStream(bomb); ZipOutputStream z = new ZipOutputStream(out)) {
            z.putNextEntry(new ZipEntry("chat.txt"));
            byte[] block = new byte[1024 * 1024];
            for (int i = 0; i < 25; i++) {
                z.write(block);
            }
        }
        assertTrue(Files.size(bomb) < 100_000, "压缩后很小");
        assertTrue(assertThrows(BizException.class, () -> ChatFileParser.parse(bomb, null, null)).getMessage().contains("20MB"));

        Path many = dir.resolve("many.zip");
        try (ZipOutputStream z = new ZipOutputStream(Files.newOutputStream(many))) {
            for (int i = 0; i <= 20000; i++) {
                z.putNextEntry(new ZipEntry(i + ".jpg"));
            }
        }
        assertTrue(assertThrows(BizException.class, () -> ChatFileParser.parse(many, null, null)).getMessage().contains("文件太多"));
    }

    @Test
    void tooManyMessages_rejected() throws IOException {
        String text = "[25/12/2026, 10:00:00] Omar: hi\n".repeat(10001);
        assertTrue(assertThrows(BizException.class, () -> parse(text)).getMessage().contains("10000"));
    }
}
