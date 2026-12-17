package com.zhul.erp.modules.lead.support;

import jakarta.mail.AuthenticationFailedException;
import jakarta.mail.FetchProfile;
import jakarta.mail.Folder;
import jakarta.mail.Message;
import jakarta.mail.MessagingException;
import jakarta.mail.Session;
import jakarta.mail.Store;
import jakarta.mail.UIDFolder;
import jakarta.mail.search.ComparisonTerm;
import jakarta.mail.search.ReceivedDateTerm;
import org.eclipse.angus.mail.imap.IMAPMessage;
import org.springframework.stereotype.Component;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.Date;
import java.util.List;
import java.util.Properties;

/**
 * 只读收信（IMAP，993 加密端口）：收件箱以只读方式打开，取内容用 PEEK，不改已读状态、不删除邮件。
 * 连接、读取都有超时，避免一个邮箱卡住其他定时任务。
 */
@Component
public class ImapMailClient {

    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    /** 超过这个大小的邮件只保留标题等信息，不取内容 */
    static final int MAIL_MAX_BYTES = 40 * 1024 * 1024;
    private static final String PROTOCOL = "imaps";

    /** 收件箱的当前位置：UIDVALIDITY 与最后一封邮件的 UID */
    public record Position(long uidValidity, long lastUid) {
    }

    /** 逐封处理新邮件 */
    public interface MailHandler {
        /** 只凭发件地址（小写，没有时为空串）决定收不收；返回 false 的不取正文 */
        boolean wants(String senderAddress);

        void accept(InboundMail mail);

        /** 这一封处理完（收下或没收）；uidValidity 为收件箱当前的标识，与保存的不同说明邮箱重建过 */
        void done(long uidValidity, long uid);
    }

    /** 登录失败（专用密码不对或收信功能没开），与网络问题分开提示 */
    public static class LoginFailedException extends RuntimeException {
        public LoginFailedException(Throwable cause) {
            super("登录失败，请检查专用密码，并确认邮箱已开启 IMAP 收信", cause);
        }
    }

    /** 连不上或读取失败 */
    public static class MailboxUnavailableException extends RuntimeException {
        public MailboxUnavailableException(String message, Throwable cause) {
            super(message, cause);
        }
    }

    /** 登录并读取当前位置；同时用作「测试连接」 */
    public Position position(String host, String address, String password) {
        return withInbox(host, address, password, inbox -> {
            UIDFolder uids = (UIDFolder) inbox;
            return new Position(uids.getUIDValidity(), lastUid(inbox, uids));
        });
    }

    /**
     * 收取 from 之后的新邮件，按先后交给 handler，每次最多 limit 封；返回收完后的位置。
     * 邮箱重建过（UIDVALIDITY 变了）时改按时间取 since 之后的邮件，重复的由调用方按邮件标识去重。
     * handler 抛出异常时停止；已处理的位置由 handler 自己保存。
     */
    public Position fetch(String host, String address, String password, Position from, LocalDateTime since, int limit,
                          MailHandler handler) {
        return withInbox(host, address, password, inbox -> {
            UIDFolder uids = (UIDFolder) inbox;
            long validity = uids.getUIDValidity();
            boolean rebuilt = validity != from.uidValidity();
            List<Message> messages = new ArrayList<>(rebuilt ? since(inbox, since)
                    : Arrays.asList(uids.getMessagesByUID(from.lastUid() + 1, UIDFolder.LASTUID)));
            List<Long> order = new ArrayList<>(messages.size());
            FetchProfile profile = new FetchProfile();
            profile.add(UIDFolder.FetchProfileItem.UID);
            profile.add(FetchProfile.Item.SIZE);
            profile.add(FetchProfile.Item.ENVELOPE);
            // 「n:*」在没有新邮件时会返回最后一封，这里去掉
            messages.removeIf(m -> m == null);
            for (Message m : messages) {
                order.add(uids.getUID(m));
            }
            List<Integer> index = new ArrayList<>(messages.size());
            for (int i = 0; i < messages.size(); i++) {
                if (rebuilt || order.get(i) > from.lastUid()) {
                    index.add(i);
                }
            }
            index.sort(Comparator.comparing(order::get));
            // 重建后按时间取的这一批要一次收完，否则位置会跳过没收的
            List<Integer> batch = rebuilt || index.size() <= limit ? index : index.subList(0, limit);
            inbox.fetch(batch.stream().map(messages::get).toArray(Message[]::new), profile);
            long last = rebuilt ? lastUid(inbox, uids) : from.lastUid();
            for (int i : batch) {
                Message m = messages.get(i);
                if (handler.wants(InboundMailParser.senderAddress(m))) {
                    handler.accept(read(m, order.get(i)));
                }
                handler.done(validity, order.get(i));
                last = Math.max(last, order.get(i));
            }
            return new Position(validity, last);
        });
    }

    private static List<Message> since(Folder inbox, LocalDateTime since) throws MessagingException {
        Date day = Date.from(since.toLocalDate().atStartOfDay(ZONE).minusDays(1).toInstant());
        Date exact = Date.from(since.atZone(ZONE).toInstant());
        List<Message> out = new ArrayList<>();
        // IMAP 只能按天搜索，再按时刻过滤
        for (Message m : inbox.search(new ReceivedDateTerm(ComparisonTerm.GE, day))) {
            if (m.getReceivedDate() == null || !m.getReceivedDate().before(exact)) {
                out.add(m);
            }
        }
        return out;
    }

    private static InboundMail read(Message m, long uid) throws MessagingException, IOException {
        if (m instanceof IMAPMessage im) {
            im.setPeek(true);
        }
        ByteArrayOutputStream raw = new ByteArrayOutputStream(Math.max(1024, Math.min(m.getSize(), MAIL_MAX_BYTES)));
        if (m.getSize() > MAIL_MAX_BYTES) {
            var headers = m.getAllHeaders();
            while (headers.hasMoreElements()) {
                var h = headers.nextElement();
                if (!h.getName().toLowerCase().startsWith("content-")) {
                    raw.writeBytes((h.getName() + ": " + h.getValue() + "\r\n").getBytes(java.nio.charset.StandardCharsets.UTF_8));
                }
            }
            raw.writeBytes(("Content-Type: text/plain; charset=UTF-8\r\n\r\n" + InboundMailParser.UNREADABLE)
                    .getBytes(java.nio.charset.StandardCharsets.UTF_8));
        } else {
            m.writeTo(raw);
        }
        return InboundMailParser.parse(uid, raw.toByteArray(), m.getReceivedDate());
    }

    private static long lastUid(Folder inbox, UIDFolder uids) throws MessagingException {
        int n = inbox.getMessageCount();
        return n <= 0 ? 0 : uids.getUID(inbox.getMessage(n));
    }

    private interface InboxAction<T> {
        T apply(Folder inbox) throws MessagingException, IOException;
    }

    private <T> T withInbox(String host, String address, String password, InboxAction<T> action) {
        checkHost(host);
        Session session = Session.getInstance(properties());
        try (Store store = session.getStore(PROTOCOL)) {
            store.connect(host, port(), address, password);
            try (Folder inbox = store.getFolder("INBOX")) {
                inbox.open(Folder.READ_ONLY);
                return action.apply(inbox);
            }
        } catch (AuthenticationFailedException e) {
            throw new LoginFailedException(e);
        } catch (MessagingException e) {
            throw new MailboxUnavailableException("连接收信服务器失败，请检查服务器地址或稍后再试", e);
        } catch (IOException e) {
            throw new MailboxUnavailableException("读取邮件失败", e);
        }
    }

    /** 每次连接前都检查：保存之后域名也可能被改指到内网 */
    protected void checkHost(String host) {
        MailHosts.requirePublic(host);
    }

    protected int port() {
        return 993;
    }

    protected Properties properties() {
        Properties p = new Properties();
        p.put("mail.store.protocol", PROTOCOL);
        p.put("mail.imaps.ssl.checkserveridentity", "true");
        p.put("mail.imaps.connectiontimeout", "10000");
        p.put("mail.imaps.timeout", "20000");
        p.put("mail.imaps.writetimeout", "10000");
        p.put("mail.imaps.peek", "true");
        // 邮件内容不规范时尽量读出来
        p.put("mail.mime.address.strict", "false");
        return p;
    }
}
