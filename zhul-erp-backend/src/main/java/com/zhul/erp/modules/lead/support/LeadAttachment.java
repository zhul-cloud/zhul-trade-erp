package com.zhul.erp.modules.lead.support;

/**
 * 邮件附件（lead_message.attachments）。询盘不支持的类型只记文件名，fileKey 为空，需要时到原始邮件里看。
 *
 * @param inline 邮件正文里内嵌的图片；之前收到的邮件没有这个字段，读出来是 false
 */
public record LeadAttachment(String fileName, long fileSize, String storage, String fileKey, boolean inline) {

    public boolean supported() {
        return fileKey != null && !fileKey.isEmpty();
    }
}
