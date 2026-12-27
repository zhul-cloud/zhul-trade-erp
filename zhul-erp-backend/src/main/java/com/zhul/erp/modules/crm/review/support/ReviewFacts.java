package com.zhul.erp.modules.crm.review.support;

import com.zhul.erp.modules.crm.review.dto.ReviewRows;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 算推进大单、跟进新客要用的数据，都按客户当前负责人取，时间不晚于 end。
 *
 * @param usdRate      系统美元汇率，没有设置时为 null
 * @param followups    每位客户最近一次业务员跟进时间；chats、inquiries、quotes 同理
 * @param firstStage   第一个阶段（S1）
 * @param validStages  算有结论的阶段（S3 及以后）
 * @param names        客户名，用来拟计划内容
 * @param orals        打开「今天重点」的人只有口头记录的跟进时间；没有打开的人为空，跟进都算
 */
public record ReviewFacts(LocalDate date, LocalDateTime end, BigDecimal usdRate, List<ReviewRows.Doc> pis,
                          List<ReviewRows.Doc> quotes, List<ReviewRows.Doc> pricedInquiries,
                          List<ReviewRows.Opportunity> opportunities, Map<Long, LocalDateTime> followups,
                          Map<Long, LocalDateTime> chats, Map<Long, LocalDateTime> inquiries, Map<Long, LocalDateTime> quoteTimes,
                          String firstStage, Set<String> validStages, Map<Long, String> names,
                          Map<Long, List<LocalDateTime>> orals) {

    public ReviewFacts(LocalDate date, LocalDateTime end, BigDecimal usdRate, List<ReviewRows.Doc> pis, List<ReviewRows.Doc> quotes,
                       List<ReviewRows.Doc> pricedInquiries, List<ReviewRows.Opportunity> opportunities,
                       Map<Long, LocalDateTime> followups, Map<Long, LocalDateTime> chats, Map<Long, LocalDateTime> inquiries,
                       Map<Long, LocalDateTime> quoteTimes, String firstStage, Set<String> validStages, Map<Long, String> names) {
        this(date, end, usdRate, pis, quotes, pricedInquiries, opportunities, followups, chats, inquiries, quoteTimes, firstStage,
                validStages, names, Map.of());
    }
}
