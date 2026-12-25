package com.zhul.erp.modules.crm.review.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

/** 条目的依据（daily_review_item.evidence）；没有的内容为空，不返回 */
@Data
public class ItemEvidence {

    /** 为什么要处理，一句话 */
    private String text;
    private List<Doc> docs = new ArrayList<>();
    private LastFollowup lastFollowup;
    /** 卡点名称 */
    private String blocker;
    private String opportunityCode;
    private String stageCode;
    private String stageName;
    /** 登记后第几天 */
    private Integer day;
    /** 晚登记几天 */
    private Integer lateDays;
    /** 缺聊天的客户 */
    private List<Long> customerIds;
    private Chat chat;
    private Commitment commitment;

    @Data
    public static class Doc {
        private String type;
        private Long id;
        private String no;
        private String currencyCode;
        private BigDecimal amount;
        private Integer idleDays;
        /** 过预计付款日几天 */
        private Integer overdueDays;
        /** 采购回价后等了几小时 */
        private Long waitHours;
    }

    /** 最近一次业务员跟进 */
    @Data
    public static class LastFollowup {
        private LocalDateTime at;
        private String channel;
        private boolean quick;
        private String text;
    }

    @Data
    public static class Chat {
        private List<Check> checks = new ArrayList<>();
        /** 中文建议 */
        private String advice;
        /** 给客户的英文话术 */
        private String reply;
    }

    /** key 见 ReviewConstants.CHECKS；result 为 YES / NO，不适用的不存 */
    public record Check(String key, String name, String result, List<Quote> quotes) {
    }

    /** 聊天原文；mine 为业务员说的，at 为聊天日期加时间 */
    public record Quote(boolean mine, String at, String text) {
    }

    @Data
    public static class Commitment {
        private int type;
        private String content;
        private List<Long> customerIds = new ArrayList<>();
        private LocalDate planDate;
        private int dayNo;
        /** DONE / UNDONE / PENDING */
        private String result;
        private String basis;
        /** 负责人改过判断 */
        private boolean judgedByUser;
    }
}
