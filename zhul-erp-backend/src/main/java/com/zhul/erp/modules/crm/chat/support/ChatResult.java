package com.zhul.erp.modules.crm.chat.support;

import lombok.Data;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

/** 上传记录的识别结果（customer_chat_upload.raw_result）：保存后也不改，供对照原文 */
@Data
public class ChatResult {
    private String contactName = "";
    private String contactPhone = "";
    private List<ChatLine> messages = new ArrayList<>();
    private List<DateGroup> groups = new ArrayList<>();

    /** 一段日期不明的连续消息，请业务员选一次 */
    @Data
    public static class DateGroup {
        /** 截图开头看不到日期 */
        public static final String TOP = "TOP";
        /** 时间倒退，可能跨天 */
        public static final String CROSS = "CROSS";
        /** 和上一张截图接不上 */
        public static final String GAP = "GAP";

        private int id;
        private String reason;
        private int count;
        /** 跨天时前一条的时间 */
        private String prevTime;
        private String time;
        /** 悬浮在截图顶部的日期，只作参考，不预填 */
        private LocalDate hint;
    }
}
