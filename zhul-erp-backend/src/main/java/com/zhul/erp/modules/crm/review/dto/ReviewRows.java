package com.zhul.erp.modules.crm.review.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

/** 生成复盘时从业务单据查出的行（见 ReviewFactsMapper） */
public final class ReviewRows {

    private ReviewRows() {
    }

    /** 单据：订单、到账、PI、报价、询盘 */
    @Data
    public static class Doc {
        private String type;
        private Long id;
        private String no;
        private Long customerId;
        private String currencyCode;
        private BigDecimal amount;
        private BigDecimal exchangeRate;
        private BigDecimal amountCny;
        /** 发送、登记或状态变化的时间 */
        private LocalDateTime at;
        private Integer status;
        private LocalDate payDate;
        private String blockerCode;
    }

    @Data
    public static class Opportunity {
        private Long id;
        private String code;
        private Long customerId;
        private Long ownerId;
        private String stageCode;
        private Integer reachedValid;
        private LocalDate firstContactDate;
        private LocalDateTime createTime;
        private LocalDateTime stageChangedAt;
        private LocalDateTime closedAt;
        private LocalDate nurtureUntil;
    }

    /** 某客户某类动作的最早、最近时间 */
    @Data
    public static class Last {
        private Long customerId;
        private Long lastId;
        private LocalDateTime lastAt;
    }
}
