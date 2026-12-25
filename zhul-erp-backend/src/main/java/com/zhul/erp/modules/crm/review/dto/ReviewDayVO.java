package com.zhul.erp.modules.crm.review.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** 某一天的复盘：可见的人员、当天小结 */
@Data
public class ReviewDayVO {
    private LocalDate date;
    private LocalDate previousDate;
    private LocalDate nextDate;
    /** 有「主持复盘」权限 */
    private boolean host;
    /** 本公司设了参加人员 */
    private boolean hasMembers;
    private String cutoffTime;
    /** 当前设置，用在说明文字里 */
    private BigDecimal quoteThreshold;
    private int quoteIdleDays;
    private int observeDays;
    /** 下一次生成的日期 */
    private LocalDate nextReviewDate;
    private List<Person> people;
    /** 参加复盘的人全部完成后才有 */
    private List<Summary> summary;

    public record Person(Long reviewId, Long ownerId, String name, int mode, int status, int need) {
    }

    public record Summary(Long ownerId, String name, int commitmentDone, int commitmentTotal, int newOrders, int newOpportunities,
                          int plans) {
    }
}
