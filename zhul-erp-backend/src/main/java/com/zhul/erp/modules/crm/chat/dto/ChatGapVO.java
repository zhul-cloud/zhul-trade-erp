package com.zhul.erp.modules.crm.chat.dto;

import lombok.Data;

import java.time.LocalDateTime;

/** 待补聊天的一位客户：近 30 天记了 WhatsApp 跟进、没有上传聊天 */
@Data
public class ChatGapVO {
    private Long customerId;
    private String customerName;
    private Long ownerId;
    private String ownerName;
    private int count;
    private LocalDateTime lastAt;
    private String lastText;
}
