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

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UnsupportedEncodingException;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Date;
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
                raw, parts.attachments);
    }

    private static final class Parts {
        private final StringBuilder plain = new StringBuilder();
        private final StringBuilder html = new StringBuilder();
        private final List<InboundMail.Attachment> attachments = new ArrayList<>(4);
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
            } else if (name != null && !(Part.INLINE.equalsIgnoreCase(part.getDisposition()) && part.isMimeType("image/*"))) {
                // 正文里内嵌的图片（签名、图标）不算附件
                try (InputStream in = part.getInputStream()) {
                    out.attachments.add(new InboundMail.Attachment(clean(decode(name), NAME_MAX), in.readAllBytes()));
                }
            }
        } catch (MessagingException | IOException | ClassCastException e) {
            // ClassCastException：内容类型写成 multipart 但实际不是，邮件库返回输入流
            out.failed = true;
            log.warn("邮件的一部分读不出来，已跳过：{}", e.getClass().getSimpleName());
        }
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
