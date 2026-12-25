package com.zhul.erp.modules.crm.review.support;

import com.zhul.erp.modules.crm.review.constants.ReviewConstants;
import com.zhul.erp.modules.crm.review.entity.ReviewSettingDO;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.Arrays;
import java.util.List;
import java.util.stream.Collectors;

/** 一个公司的复盘设置快照与日期计算；复盘日由公司设置，不处理法定节假日（design D5） */
public record ReviewParams(LocalTime cutoff, List<Integer> days, BigDecimal quoteThreshold, int quoteIdleDays, int piIdleDays,
                           int observeDays) {

    public static ReviewParams defaults() {
        return new ReviewParams(LocalTime.parse(ReviewConstants.DEFAULT_CUTOFF), ReviewConstants.DEFAULT_DAYS,
                ReviewConstants.DEFAULT_THRESHOLD, ReviewConstants.DEFAULT_IDLE_DAYS, ReviewConstants.DEFAULT_IDLE_DAYS,
                ReviewConstants.DEFAULT_OBSERVE_DAYS);
    }

    public static ReviewParams of(ReviewSettingDO s) {
        return s == null ? defaults() : new ReviewParams(LocalTime.parse(s.getCutoffTime()),
                Arrays.stream(s.getReviewDays().split(",")).map(Integer::valueOf).toList(), s.getQuoteThreshold(),
                s.getQuoteIdleDays(), s.getPiIdleDays(), s.getObserveDays());
    }

    public String daysText() {
        return days.stream().map(String::valueOf).collect(Collectors.joining(","));
    }

    public boolean isReviewDay(LocalDate d) {
        return days.contains(d.getDayOfWeek().getValue());
    }

    public LocalDateTime cutoffAt(LocalDate d) {
        return d.atTime(cutoff);
    }

    /** 没跟进天数：from 之后到 to（含）有几个复盘日。周五跟过、周一看是 1 天 */
    public int idleDays(LocalDate from, LocalDate to) {
        int n = 0;
        for (LocalDate d = from.plusDays(1); !d.isAfter(to); d = d.plusDays(1)) {
            if (isReviewDay(d)) {
                n++;
            }
        }
        return n;
    }

    public LocalDate nextReviewDay(LocalDate after) {
        LocalDate d = after.plusDays(1);
        while (!isReviewDay(d)) {
            d = d.plusDays(1);
        }
        return d;
    }

    /** 现在定的计划最早安排到哪天：今天是复盘日且没到截止时间就是今天，否则下一个复盘日 */
    public LocalDate earliestPlanDate(LocalDateTime now) {
        LocalDate today = now.toLocalDate();
        return isReviewDay(today) && now.isBefore(cutoffAt(today)) ? today : nextReviewDay(today);
    }
}
