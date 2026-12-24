package com.zhul.erp.modules.lead.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.framework.storage.FileStorageService;
import com.zhul.erp.framework.storage.FileStorageService.StoredFile;
import com.zhul.erp.framework.storage.StorageArea;
import com.zhul.erp.framework.storage.UploadRules;
import com.zhul.erp.modules.inquiry.constants.InquiryConstants;
import com.zhul.erp.modules.lead.constants.LeadConstants;
import com.zhul.erp.modules.lead.entity.LeadDO;
import com.zhul.erp.modules.lead.entity.LeadMailboxDO;
import com.zhul.erp.modules.lead.entity.LeadMessageDO;
import com.zhul.erp.modules.lead.repository.LeadMapper;
import com.zhul.erp.modules.lead.repository.LeadMessageMapper;
import com.zhul.erp.modules.lead.support.BytesFile;
import com.zhul.erp.modules.lead.support.InboundMail;
import com.zhul.erp.modules.lead.support.LeadAttachment;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HexFormat;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * 把收到的邮件存下来并生成线索（spec「同一封邮件只生成一条线索」）。文件先写入存储，再在一个事务里写邮件、线索并发起识别；
 * 已收过的邮件只合并收件人。调用方须已设置租户。
 */
@Service
@RequiredArgsConstructor
public class LeadInbox {

    private final LeadMessageMapper messageMapper;
    private final LeadMapper leadMapper;
    private final LeadRecognitionService recognition;
    private final FileStorageService storage;
    private final ObjectMapper objectMapper;
    private final TransactionTemplate tx;

    /** @param ruleId 收信时命中的收件规则，没有命中为 0 */
    public void receive(LeadMailboxDO mailbox, InboundMail mail, long ruleId) {
        String key = messageKey(mail);
        LeadMessageDO existing = find(key);
        if (existing != null) {
            mergeRecipients(existing, recipients(mailbox, mail));
            return;
        }
        int tenantId = mailbox.getTenantId();
        StoredFile raw = storage.storeValidated(StorageArea.LEAD, tenantId, new BytesFile("mail.eml", mail.raw()), "eml");
        LeadMessageDO m = new LeadMessageDO();
        m.setTenantId(tenantId);
        m.setMailboxId(mailbox.getId());
        m.setMessageKey(key);
        m.setSenderName(mail.senderName());
        m.setSenderAddress(mail.senderAddress());
        m.setSenderVerified(mail.senderVerified() ? 1 : 0);
        m.setRecipients(String.join(",", recipients(mailbox, mail)));
        m.setSubject(mail.subject());
        m.setBodyText(mail.text());
        m.setReceivedAt(mail.receivedAt());
        m.setRawStorage(raw.storage());
        m.setRawFileKey(raw.fileKey());
        m.setAttachments(write(attachments(tenantId, mail)));
        m.setRuleId(ruleId);
        try {
            tx.executeWithoutResult(s -> {
                messageMapper.insert(m);
                LeadDO lead = new LeadDO();
                lead.setTenantId(tenantId);
                lead.setMessageId(m.getId());
                lead.setStatus(LeadConstants.STATUS_RECOGNIZING);
                lead.setReceivedAt(m.getReceivedAt());
                leadMapper.insert(lead);
                recognition.start(lead, m);
            });
        } catch (DuplicateKeyException e) {
            // 另一个邮箱同时收到了同一封
            LeadMessageDO other = find(key);
            if (other == null) {
                throw e;
            }
            mergeRecipients(other, recipients(mailbox, mail));
        }
    }

    private LeadMessageDO find(String key) {
        return messageMapper.selectOne(new LambdaQueryWrapper<LeadMessageDO>()
                .select(LeadMessageDO::getId, LeadMessageDO::getRecipients)
                .eq(LeadMessageDO::getMessageKey, key));
    }

    private void mergeRecipients(LeadMessageDO m, Set<String> more) {
        Set<String> all = new LinkedHashSet<>(Arrays.asList(m.getRecipients().split(",")));
        if (all.addAll(more)) {
            all.remove("");
            messageMapper.update(null, new LambdaUpdateWrapper<LeadMessageDO>()
                    .eq(LeadMessageDO::getId, m.getId())
                    .set(LeadMessageDO::getRecipients, String.join(",", all))
                    .set(LeadMessageDO::getUpdateTime, LocalDateTime.now()));
        }
    }

    /** 密送或转发时收件人里可能没有收信邮箱，补上 */
    private static Set<String> recipients(LeadMailboxDO mailbox, InboundMail mail) {
        Set<String> out = new LinkedHashSet<>(mail.recipients());
        out.add(mailbox.getAddress());
        return out;
    }

    /** 询盘支持的附件存下来，确认建单时带入；其他只记文件名 */
    private List<LeadAttachment> attachments(int tenantId, InboundMail mail) {
        List<LeadAttachment> out = new ArrayList<>(mail.attachments().size());
        for (InboundMail.Attachment a : mail.attachments()) {
            byte[] content = a.content();
            String ext = content.length == 0 ? null : UploadRules.detect(Arrays.copyOf(content, Math.min(content.length, 512)), a.fileName());
            if (ext == null || !InquiryConstants.ATTACHMENT_EXTS.contains(ext) || content.length > InquiryConstants.ATTACHMENT_MAX_BYTES) {
                out.add(new LeadAttachment(a.fileName(), content.length, "", "", a.inline()));
                continue;
            }
            // 正文图片可能没有文件名，按「正文图片1」命名时补上扩展名
            String name = a.inline() && !a.fileName().contains(".") ? UploadRules.withExt(a.fileName(), ext) : a.fileName();
            StoredFile f = storage.storeValidated(StorageArea.LEAD, tenantId, new BytesFile(name, content), ext);
            out.add(new LeadAttachment(f.fileName(), f.fileSize(), f.storage(), f.fileKey(), a.inline()));
        }
        return out;
    }

    private String write(Object v) {
        try {
            return objectMapper.writeValueAsString(v);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("附件信息序列化失败", e);
        }
    }

    static String messageKey(InboundMail mail) {
        String id = !mail.messageId().isEmpty() ? "id:" + mail.messageId()
                : "digest:" + String.join("\n", mail.senderAddress(), mail.receivedAt().toString(), mail.subject(), mail.text());
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(id.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
