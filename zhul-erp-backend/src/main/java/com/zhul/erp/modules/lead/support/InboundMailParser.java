package com.zhul.erp.modules.lead.support;

import jakarta.mail.Address;
import jakarta.mail.Message;
import jakarta.mail.MessagingException;
import jakarta.mail.Multipart;
import jakarta.mail.Part;
import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeMessage;
import jakarta.mail.internet.MimeUtility;
import lombok.extern.slf4j.Slf4j;

import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;
import javax.imageio.stream.MemoryCacheImageInputStream;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UnsupportedEncodingException;
import java.nio.ByteBuffer;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** 把原始邮件解析成 {@link InboundMail}：正文优先取纯文字部分；单个部分读不出来时跳过，不影响整封邮件 */
@Slf4j
public final class InboundMailParser {

    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    private static final int TEXT_MAX = 200_000;
    private static final int SUBJECT_MAX = 500;
    private static final int NAME_MAX = 200;
    private static final int MAX_DEPTH = 10;
    /** 正文图片：宽高都不小于 300 像素、不小于 20KB 才收，每封最多 20 张（spec crm/lead-intake「收取邮件正文里的图片」） */
    private static final int INLINE_MIN_EDGE = 300;
    private static final int INLINE_MIN_BYTES = 20 * 1024;
    private static final int INLINE_MAX = 20;
    public static final String UNREADABLE = "（邮件正文无法读取，请到邮箱查看）";

    private InboundMailParser() {
    }

    public static InboundMail parse(long uid, byte[] raw, Date received) throws MessagingException {
        MimeMessage m = new MimeMessage(null, new ByteArrayInputStream(raw));
        InternetAddress from = sender(m);
        String address = senderAddress(m);
        Parts parts = new Parts();
        collect(m, parts, 0);
        String text = parts.plain.length() > 0 ? HtmlText.tidy(parts.plain.toString())
                : parts.html.length() > 0 ? HtmlText.of(parts.html.toString()) : "";
        if (text.isEmpty() && parts.failed) {
            text = UNREADABLE;
        }
        Date at = received != null ? received : m.getSentDate() != null ? m.getSentDate() : new Date();
        return new InboundMail(uid, clean(header(m, "Message-ID"), SUBJECT_MAX),
                from == null ? "" : clean(from.getPersonal(), NAME_MAX), address,
                SenderCheck.verified(m.getHeader("Authentication-Results"), address), recipients(m),
                clean(subject(m), SUBJECT_MAX), limit(text, TEXT_MAX), LocalDateTime.ofInstant(at.toInstant(), ZONE),
                raw, withInlineImages(parts));
    }

    private static final class Parts {
        private final StringBuilder plain = new StringBuilder();
        private final StringBuilder html = new StringBuilder();
        private final List<InboundMail.Attachment> attachments = new ArrayList<>(4);
        private final List<InboundMail.Attachment> inlineImages = new ArrayList<>(4);
        private boolean failed;
    }

    private static void collect(Part part, Parts out, int depth) {
        try {
            if (part.isMimeType("multipart/*") && depth < MAX_DEPTH) {
                Multipart mp = (Multipart) part.getContent();
                for (int i = 0; i < mp.getCount(); i++) {
                    collect(mp.getBodyPart(i), out, depth + 1);
                }
                return;
            }
            String name = part.getFileName();
            boolean attached = Part.ATTACHMENT.equalsIgnoreCase(part.getDisposition()) || name != null;
            if (!attached && part.isMimeType("text/plain")) {
                out.plain.append(limit(String.valueOf(part.getContent()), TEXT_MAX)).append('\n');
            } else if (!attached && part.isMimeType("text/html")) {
                out.html.append(limit(String.valueOf(part.getContent()), TEXT_MAX * 5)).append('\n');
            } else if (part.isMimeType("image/*") && (Part.INLINE.equalsIgnoreCase(part.getDisposition())
                    || name == null && part.getHeader("Content-ID") != null)) {
                inlineImage(part, name, out);
            } else if (name != null) {
                try (InputStream in = part.getInputStream()) {
                    out.attachments.add(new InboundMail.Attachment(clean(decode(name), NAME_MAX), in.readAllBytes(), false));
                }
            }
        } catch (MessagingException | IOException | ClassCastException e) {
            // ClassCastException：内容类型写成 multipart 但实际不是，邮件库返回输入流
            out.failed = true;
            log.warn("邮件的一部分读不出来，已跳过：{}", e.getClass().getSimpleName());
        }
    }

    /** 正文里内嵌的图片只收较大的 JPG、PNG（客户贴进正文的照片），签名、图标、分隔线不收；读不出来的跳过 */
    private static void inlineImage(Part part, String name, Parts out) {
        try (InputStream in = part.getInputStream()) {
            byte[] content = in.readAllBytes();
            if (content.length >= INLINE_MIN_BYTES && largeImage(content)) {
                out.inlineImages.add(new InboundMail.Attachment(name == null ? "" : clean(decode(name), NAME_MAX), content, true));
            }
        } catch (MessagingException | IOException | RuntimeException e) {
            // RuntimeException：图片内容损坏时图片库可能直接抛出
            log.warn("邮件正文里的图片读不出来，已跳过：{}", e.getClass().getSimpleName());
        }
    }

    /** 只读图片头取格式和宽高，不解码整张图，避免超大图占内存 */
    private static boolean largeImage(byte[] content) throws IOException {
        try (ImageInputStream in = new MemoryCacheImageInputStream(new ByteArrayInputStream(content))) {
            Iterator<ImageReader> readers = ImageIO.getImageReaders(in);
            if (!readers.hasNext()) {
                return false;
            }
            ImageReader reader = readers.next();
            try {
                String format = reader.getFormatName().toLowerCase(Locale.ROOT);
                reader.setInput(in, true, true);
                return Set.of("jpeg", "png").contains(format)
                        && reader.getWidth(0) >= INLINE_MIN_EDGE && reader.getHeight(0) >= INLINE_MIN_EDGE;
            } finally {
                reader.dispose();
            }
        }
    }

    /** 附件在前，正文图片在后；引用的往来内容里同一张图会重复出现，内容相同的只留一份，最多收 20 张 */
    private static List<InboundMail.Attachment> withInlineImages(Parts parts) {
        List<InboundMail.Attachment> all = new ArrayList<>(parts.attachments);
        Set<ByteBuffer> seen = new HashSet<>();
        parts.attachments.forEach(a -> seen.add(ByteBuffer.wrap(a.content())));
        int count = 0;
        int unnamed = 0;
        for (InboundMail.Attachment a : parts.inlineImages) {
            if (count == INLINE_MAX) {
                log.warn("邮件正文图片超过 {} 张，其余不收", INLINE_MAX);
                break;
            }
            if (seen.add(ByteBuffer.wrap(a.content()))) {
                count++;
                all.add(a.fileName().isEmpty() ? new InboundMail.Attachment("正文图片" + ++unnamed, a.content(), true) : a);
            }
        }
        return all;
    }

    /** 发件地址（小写），没有或格式不对时为空串；收件箱里的邮件只用信封信息，不取正文 */
    static String senderAddress(Message m) {
        InternetAddress from = sender(m);
        return from == null || from.getAddress() == null ? ""
                : clean(from.getAddress().strip().toLowerCase(Locale.ROOT), NAME_MAX);
    }

    private static InternetAddress sender(Message m) {
        try {
            Address[] from = m.getFrom();
            return from != null && from.length > 0 && from[0] instanceof InternetAddress a ? a : null;
        } catch (MessagingException e) {
            log.warn("发件人格式不正确，按没有发件人处理");
            return null;
        }
    }

    private static List<String> recipients(MimeMessage m) {
        Set<String> out = new LinkedHashSet<>();
        for (Message.RecipientType t : List.of(Message.RecipientType.TO, Message.RecipientType.CC)) {
            try {
                Address[] list = m.getRecipients(t);
                for (Address a : list == null ? new Address[0] : list) {
                    if (a instanceof InternetAddress ia && ia.getAddress() != null) {
                        out.add(ia.getAddress().strip().toLowerCase(Locale.ROOT));
                    }
                }
            } catch (MessagingException e) {
                log.warn("收件人格式不正确，已跳过");
            }
        }
        return List.copyOf(out);
    }

    private static String subject(MimeMessage m) throws MessagingException {
        String s = m.getSubject();
        return s == null ? "" : s;
    }

    private static String header(MimeMessage m, String name) throws MessagingException {
        String v = m.getHeader(name, null);
        return v == null ? "" : v;
    }

    private static String decode(String name) {
        try {
            return MimeUtility.decodeText(name);
        } catch (UnsupportedEncodingException e) {
            return name;
        }
    }

    private static String clean(String s, int max) {
        return s == null ? "" : limit(s.replaceAll("\\p{Cntrl}+", " ").strip(), max);
    }

    private static String limit(String s, int max) {
        return s.length() > max ? s.substring(0, max) : s;
    }
}
