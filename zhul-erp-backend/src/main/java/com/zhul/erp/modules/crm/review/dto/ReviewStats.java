package com.zhul.erp.modules.crm.review.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

/** 一份复盘的各步统计（daily_review.stats），只用于展示这一份 */
@Data
public class ReviewStats {

    /** 按「今天重点」的规则生成：只算有凭据的跟进 */
    private boolean focus;
    private Commitment commitment = new Commitment();
    private Results results = new Results();
    private Deals deals = new Deals();
    private Newcomers newcomers = new Newcomers();
    private Chats chats = new Chats();

    @Data
    public static class Commitment {
        private int total;
    }

    @Data
    public static class Results {
        private Group orders = new Group();
        private Group receipts = new Group();
        private Group pis = new Group();
    }

    /** 单数、按原币种的金额、本位币合计与单据清单 */
    @Data
    public static class Group {
        private int count;
        private List<Money> amounts = new ArrayList<>();
        private BigDecimal amountCny = BigDecimal.ZERO.setScale(2);
        private List<DocRef> docs = new ArrayList<>();
    }

    public record Money(String currencyCode, BigDecimal amount) {
    }

    public record DocRef(String type, Long id, String no, Long customerId, String currencyCode, BigDecimal amount) {
    }

    /** 在推进的单据数（含不需要处理的） */
    @Data
    public static class Deals {
        private int pis;
        private int quotes;
    }

    @Data
    public static class Newcomers {
        /** 时段内新登记及其进展 */
        private int registered;
        private int handled;
        private int inquired;
        private int quoted;
        /** 最近 7 天内满观察期的商机 */
        private int valid;
        private int invalid;
        private int undecided;
        /** 时段内新询盘 */
        private int inquiries;
        private int inquiriesQuoted;
        private int waitingPurchase;
        private int waitingSales;
        private int observing;
    }

    @Data
    public static class Chats {
        /** 观察期内、这次有新聊天的客户，交给 AI 点评 */
        private List<Long> customerIds = new ArrayList<>();
    }
}
