package com.zhul.erp.modules.crm.chat.dto;

import lombok.Data;

import java.time.LocalDate;

@Data
public class ChatSaveResultVO {
    private Long uploadId;
    private Long customerId;
    private Integer channel;
    /** 全部以前上传过，没有生成新的聊天 */
    private boolean allDuplicate;
    private int savedCount;
    private int skippedCount;
    private LocalDate dateFrom;
    private LocalDate dateTo;
    /** 这次新增的聊天原文，带去「记一次跟进」 */
    private String transcript;
    /** 打开「今天重点」的人：进入结果页，不弹出记跟进 */
    private boolean coach;
}
