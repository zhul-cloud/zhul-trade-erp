package com.zhul.erp.modules.crm.chat.dto;

import lombok.Data;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 客户的聊天记录：消息按先后排列，最新的在最后 */
@Data
public class ChatRecordsVO {
    private long total;
    /** 渠道 → 条数，不受渠道筛选影响 */
    private Map<Integer, Long> channelCounts = new LinkedHashMap<>();
    private List<Message> messages = new ArrayList<>();
    /** messages 涉及的上传 */
    private List<ChatUploadVO> uploads = new ArrayList<>();
    /** 已撤销的上传，以及当前用户自己还没核对完的上传 */
    private List<ChatUploadVO> others = new ArrayList<>();

    @Data
    public static class Message {
        private Long id;
        private Long uploadId;
        private Integer direction;
        private LocalDate date;
        private String time;
        private Integer type;
        private String content;
        private String quote;
        private boolean truncated;
        private boolean edited;
        private Original original;
        private Long attachmentId;
    }

    /** 识别出的原内容 */
    @Data
    public static class Original {
        private Integer direction;
        private LocalDate date;
        private String time;
        private String content;
    }
}
