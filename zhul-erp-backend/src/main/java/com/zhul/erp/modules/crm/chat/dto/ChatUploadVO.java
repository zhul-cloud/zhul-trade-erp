package com.zhul.erp.modules.crm.chat.dto;

import com.zhul.erp.modules.crm.chat.support.ChatResult;
import lombok.Data;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

/** 一次上传：列表里是概况，待核对时带识别结果 */
@Data
public class ChatUploadVO {
    private Long id;
    private Long customerId;
    private String customerName;
    private Integer channel;
    /** 1-截图、2-导出文件 */
    private Integer method;
    /** 1-识别中、2-待核对、3-已保存、4-识别失败、5-已放弃、6-已撤销 */
    private Integer status;
    private LocalDate shotDate;
    private String fileName;
    /** 截图或导出文件的附件 ID，按聊天先后 */
    private List<Long> fileIds = new ArrayList<>();
    private String failCode;
    private String failReason;
    private List<Integer> failImages = new ArrayList<>();
    private Integer messageCount;
    private Integer editedCount;
    private Integer deletedCount;
    private LocalDate dateFrom;
    private LocalDate dateTo;
    private String uploaderName;
    /** 是不是当前用户上传的：只有上传人能核对、撤销 */
    private boolean mine;
    private LocalDateTime createTime;
    private LocalDateTime savedAt;
    private LocalDateTime revokedAt;
    private Review review;

    @Data
    public static class Review {
        private String contactName;
        private String contactPhone;
        private String mineName;
        /** 聊天对象能在客户或联系人里对上；识别不出对象时为 true（不提醒） */
        private boolean contactMatched;
        private List<Line> messages = new ArrayList<>();
        private List<ChatResult.DateGroup> groups = new ArrayList<>();
        /** 以前上传过、保存时会跳过的条数；这些消息不在 messages 里 */
        private int skippedCount;
    }

    @Data
    public static class Line {
        private int seq;
        private Integer image;
        private int direction;
        private LocalDate date;
        private String time;
        private int type;
        private String content;
        private String quote;
        private boolean unclear;
        private boolean truncated;
        private Integer group;
        /** 没有时间、内容和以前的一样，由业务员决定留不留 */
        private boolean maybeDuplicate;
    }
}
