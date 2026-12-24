package com.zhul.erp.modules.lead.support;

import java.time.LocalDateTime;
import java.util.List;

/**
 * 从收信邮箱读到的一封邮件。
 *
 * @param uid            在收件箱里的 UID
 * @param messageId      Message-ID，没有时为空串
 * @param senderVerified 收信服务器是否验证通过发件域名
 * @param recipients     收件人与抄送，小写
 * @param text           纯文字正文
 * @param raw            原始邮件
 */
public record InboundMail(long uid, String messageId, String senderName, String senderAddress, boolean senderVerified,
                          List<String> recipients, String subject, String text, LocalDateTime receivedAt,
                          byte[] raw, List<Attachment> attachments) {

    /** @param inline 正文里内嵌的图片 */
    public record Attachment(String fileName, byte[] content, boolean inline) {
    }
}
