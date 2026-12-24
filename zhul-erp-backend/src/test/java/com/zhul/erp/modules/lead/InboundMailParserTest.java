package com.zhul.erp.modules.lead;

import com.zhul.erp.modules.lead.support.InboundMail;
import com.zhul.erp.modules.lead.support.InboundMailParser;
import org.junit.jupiter.api.Test;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Base64;
import java.util.Date;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 收取邮件正文里的图片（spec crm/lead-intake「收取邮件正文里的图片」） */
class InboundMailParserTest {

    private static final int KB20 = 20 * 1024;
    private static final String INLINE = "Content-Disposition: inline\r\nContent-ID: <x>\r\n";

    /** 指定宽高的图片，末尾补零到指定字节数（不影响读取图片头）；fill 用来区分内容 */
    private static byte[] image(String format, int width, int height, int bytes, int fill) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        BufferedImage img = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        img.setRGB(0, 0, fill);
        ImageIO.write(img, format, out);
        assertTrue(out.size() <= bytes, "测试图片本身超过了指定大小：" + out.size());
        byte[] content = Arrays.copyOf(out.toByteArray(), bytes);
        content[bytes - 1] = (byte) fill;
        return content;
    }

    private static String part(String type, String headers, byte[] content) {
        return "--b\r\nContent-Type: " + type + "\r\n" + headers + "Content-Transfer-Encoding: base64\r\n\r\n"
                + Base64.getMimeEncoder().encodeToString(content) + "\r\n";
    }

    private static InboundMail parse(String... parts) throws Exception {
        String raw = "From: a@b.com\r\nSubject: rfq\r\nMIME-Version: 1.0\r\nContent-Type: multipart/related; boundary=b\r\n\r\n"
                + part("text/plain; charset=utf-8", "", "please quote".getBytes(StandardCharsets.UTF_8)) + String.join("", parts) + "--b--\r\n";
        return InboundMailParser.parse(1, raw.getBytes(StandardCharsets.UTF_8), new Date());
    }

    private static List<String> names(InboundMail mail) {
        return mail.attachments().stream().map(InboundMail.Attachment::fileName).toList();
    }

    @Test
    void takesLargeInlineImages_namesUnnamedInOrder() throws Exception {
        byte[] photo = image("png", 1600, 1200, KB20 * 2, 1);
        InboundMail mail = parse(
                part("image/png", INLINE, photo),
                part("image/jpeg; name=\"plate.jpg\"", INLINE, image("jpg", 800, 600, KB20 * 2, 2)),
                part("image/png", "Content-ID: <y>\r\n", image("png", 400, 400, KB20, 3)));
        assertEquals(List.of("正文图片1", "plate.jpg", "正文图片2"), names(mail));
        assertTrue(mail.attachments().stream().allMatch(InboundMail.Attachment::inline));
        assertArrayEquals(photo, mail.attachments().get(0).content());
        assertEquals("please quote", mail.text());
    }

    @Test
    void sizeBoundaries() throws Exception {
        assertEquals(1, parse(part("image/png", INLINE, image("png", 300, 300, KB20, 1))).attachments().size());
        assertEquals(0, parse(part("image/png", INLINE, image("png", 299, 300, KB20, 1))).attachments().size(), "宽不够");
        assertEquals(0, parse(part("image/png", INLINE, image("png", 300, 299, KB20, 1))).attachments().size(), "高不够");
        assertEquals(0, parse(part("image/png", INLINE, image("png", 300, 300, KB20 - 1, 1))).attachments().size(), "不足 20KB");
        assertEquals(0, parse(part("image/png; name=logo.png", INLINE, image("png", 120, 40, KB20, 1))).attachments().size(), "签名图标");
        assertEquals(0, parse(part("image/gif", INLINE, image("gif", 400, 400, KB20, 1))).attachments().size(), "只收 JPG、PNG");
    }

    @Test
    void sameContentOnce_alsoAgainstAttachments_attachmentsUnchanged() throws Exception {
        byte[] a = image("png", 400, 400, KB20, 1);
        byte[] b = image("png", 400, 400, KB20, 2);
        String file = "Content-Disposition: attachment; filename=\"a.png\"\r\n";
        InboundMail mail = parse(part("image/png", INLINE, a), part("image/png", INLINE, b), part("image/png", INLINE, b),
                part("image/png", INLINE, b), part("image/png", file, a), part("image/png", file, a));
        assertEquals(List.of("a.png", "a.png", "正文图片1"), names(mail), "附件照旧，正文图片和附件或彼此重复的只留一份");
        assertFalse(mail.attachments().get(0).inline());
    }

    @Test
    void brokenImageSkipped_restStillReceived() throws Exception {
        byte[] cut = Arrays.copyOf(new byte[] {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 9, 9, 9}, KB20);
        InboundMail mail = parse(part("image/png", INLINE, cut), part("image/png", INLINE, new byte[KB20]),
                part("image/png", INLINE, image("png", 400, 400, KB20, 1)));
        assertEquals(List.of("正文图片1"), names(mail));
        assertEquals("please quote", mail.text());
    }

    @Test
    void atMostTwentyInlineImages() throws Exception {
        String[] parts = new String[21];
        for (int i = 0; i < parts.length; i++) {
            parts[i] = part("image/png", INLINE, image("png", 300, 300, KB20, i + 1));
        }
        InboundMail mail = parse(parts);
        assertEquals(20, mail.attachments().size());
        assertEquals("正文图片20", mail.attachments().get(19).fileName());
    }
}
