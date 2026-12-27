package com.zhul.erp.modules.crm.review.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

/** 一份复盘。业务员在完成前看不到决定、说明和明日计划（plansHidden = true） */
@Data
public class DailyReviewVO {
    private Long id;
    private Long ownerId;
    private String ownerName;
    private LocalDate reviewDate;
    private int mode;
    private LocalDateTime periodStart;
    private LocalDateTime periodEnd;
    /** 1-待复盘、2-已完成 */
    private int status;
    private String completedByName;
    private LocalDateTime completedAt;
    private String conclusion;
    /** 0-未提交、1-进行中、2-已完成、3-没有完成 */
    private int aiStatus;
    private ReviewStats stats;
    private List<Item> items;
    private List<Plan> plans;
    private boolean plansHidden;
    /** 按「今天重点」的规则生成 */
    private boolean focus;
    /** 最该谈，最多 2 件；没有打开今天重点的为空 */
    private List<Talk> talks;
    /** 点评只给负责人：业务员看到的复盘不带点评 */
    private boolean chatsToHost;
    /** 业务员提的明天想跟；完成后为空 */
    private List<Plan> wishes;
    /** 当前用户能提明天想跟 */
    private boolean canWish;
    /** 当前用户能处理（主持人且还没完成） */
    private boolean editable;
    /** 已完成、下一份还没生成，主持人可以重新打开 */
    private boolean canReopen;
    /** 新加的计划默认日期 */
    private LocalDate defaultPlanDate;
    /** 条目和计划里提到的客户 */
    private Map<Long, Customer> customers;

    public record Customer(Long id, String name, String country) {
    }

    /** kind：PLAN 连续没做、CHECK 反复没做到、ORAL 只有口头记录、PI 没跟进最久；quotes 为反复没做到的原话 */
    public record Talk(String kind, String text, List<Long> customerIds, List<TalkQuote> quotes) {
    }

    public record TalkQuote(Long customerId, List<ItemEvidence.Quote> quotes) {
    }

    @Data
    public static class Item {
        private Long id;
        private int step;
        private String reason;
        private Long customerId;
        private Long opportunityId;
        private String currencyCode;
        private BigDecimal amount;
        private BigDecimal amountCny;
        private ItemEvidence evidence;
        /** 还要处理：没解决、没决定 */
        private boolean need;
        private boolean resolved;
        /** 已在明日计划里（含系统拟的草稿） */
        private boolean planned;
        private int suggestType;
        private String suggestText;
        private String decision;
        private String decisionNote;
        private String decidedByName;
        private LocalDateTime decidedAt;
        private boolean canInvalidate;
        private boolean canTransfer;
    }

    @Data
    public static class Plan {
        private Long id;
        private int type;
        private String typeName;
        private String content;
        private List<Long> customerIds;
        private LocalDate planDate;
        private int status;
        private int dayNo;
        private Long itemId;
        private boolean draft;
    }
}
