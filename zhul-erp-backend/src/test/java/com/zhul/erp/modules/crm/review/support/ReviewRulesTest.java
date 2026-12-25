package com.zhul.erp.modules.crm.review.support;

import com.zhul.erp.modules.crm.review.constants.ReviewConstants;
import com.zhul.erp.modules.crm.review.dto.ReviewRows;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 复盘规则（openspec daily-review tasks 3.1、3.4、3.5）。2026-12-24 是周四 */
class ReviewRulesTest {

    private static final LocalDate THU = LocalDate.of(2026, 12, 24);
    private static final LocalDate MON = LocalDate.of(2026, 12, 28);
    private static final ReviewParams PARAMS = ReviewParams.defaults();

    private LocalDate date;
    private BigDecimal rate;
    private List<ReviewRows.Doc> pis;
    private List<ReviewRows.Doc> quotes;
    private List<ReviewRows.Doc> priced;
    private List<ReviewRows.Opportunity> opps;
    private Map<Long, LocalDateTime> follow;
    private Map<Long, LocalDateTime> chats;
    private Map<Long, LocalDateTime> inquiries;
    private Map<Long, LocalDateTime> quoteTimes;

    @BeforeEach
    void setUp() {
        date = THU;
        rate = new BigDecimal("6.550000");
        pis = new ArrayList<>();
        quotes = new ArrayList<>();
        priced = new ArrayList<>();
        opps = new ArrayList<>();
        follow = new HashMap<>();
        chats = new HashMap<>();
        inquiries = new HashMap<>();
        quoteTimes = new HashMap<>();
    }

    private List<ReviewDraft> run() {
        return new ReviewRules(PARAMS, facts()).run();
    }

    private ReviewFacts facts() {
        return new ReviewFacts(date, date.atTime(17, 30), rate, pis, quotes, priced, opps, follow, chats, inquiries, quoteTimes,
                "S1", Set.of("S3", "S4", "S5", "S6"), Map.of(1L, "Acme", 2L, "Beta", 3L, "Core"));
    }

    private static ReviewRows.Doc doc(String type, long id, long customer, String currency, String amount, String cny, LocalDateTime at) {
        ReviewRows.Doc d = new ReviewRows.Doc();
        d.setType(type);
        d.setId(id);
        d.setNo(type + id);
        d.setCustomerId(customer);
        d.setCurrencyCode(currency);
        d.setAmount(new BigDecimal(amount));
        d.setAmountCny(new BigDecimal(cny));
        d.setAt(at);
        return d;
    }

    private static ReviewRows.Doc quote(long customer, String usd, LocalDate at) {
        return doc("QUOTATION", customer, customer, "USD", usd, new BigDecimal(usd).multiply(new BigDecimal("6.55"))
                .setScale(2, java.math.RoundingMode.HALF_UP).toString(), at.atTime(10, 0));
    }

    private static ReviewRows.Opportunity opp(long customer, String stage, LocalDate created) {
        ReviewRows.Opportunity o = new ReviewRows.Opportunity();
        o.setId(customer * 10);
        o.setCode("OPP" + customer);
        o.setCustomerId(customer);
        o.setStageCode(stage);
        o.setCreateTime(created.atTime(10, 0));
        o.setFirstContactDate(created);
        return o;
    }

    // ---------------------------------------------------------------- 日期

    @Test
    void idleDaysCountOnlyReviewDays() {
        LocalDate fri = LocalDate.of(2026, 12, 25);
        assertEquals(1, PARAMS.idleDays(fri, MON), "周五跟过、周一看是 1 天");
        assertEquals(0, PARAMS.idleDays(MON, MON));
        assertEquals(0, PARAMS.idleDays(fri, LocalDate.of(2026, 12, 27)));
        assertEquals(3, PARAMS.idleDays(LocalDate.of(2026, 12, 23), MON));
    }

    @Test
    void planDates() {
        assertEquals(MON, PARAMS.nextReviewDay(LocalDate.of(2026, 12, 25)));
        assertEquals(THU, PARAMS.earliestPlanDate(THU.atTime(17, 29)));
        assertEquals(LocalDate.of(2026, 12, 25), PARAMS.earliestPlanDate(THU.atTime(17, 30)), "到了截止时间就排下一个复盘日");
        assertEquals(MON, PARAMS.earliestPlanDate(LocalDate.of(2026, 12, 26).atTime(9, 0)));
    }

    // ---------------------------------------------------------------- 推进大单

    @Test
    void threshold() {
        ReviewRules rules = new ReviewRules(PARAMS, facts());
        LocalDateTime at = THU.atStartOfDay();
        assertFalse(rules.bigQuote(doc("QUOTATION", 1, 1, "USD", "4999.99", "32749.93", at)));
        assertTrue(rules.bigQuote(doc("QUOTATION", 1, 1, "USD", "5000.00", "32750.00", at)));
        assertFalse(rules.bigQuote(doc("QUOTATION", 1, 1, "USD", "0.00", "0.00", at)));
        assertTrue(rules.bigQuote(doc("QUOTATION", 1, 1, "USD", "9999999999999999.99", "0.00", at)));
        // 32749.96 / 6.55 = 4999.9938 → 4999.99；32749.97 / 6.55 = 4999.9954 → 5000.00（HALF_UP）
        assertFalse(rules.bigQuote(doc("QUOTATION", 1, 1, "CNY", "32749.96", "32749.96", at)));
        assertTrue(rules.bigQuote(doc("QUOTATION", 1, 1, "CNY", "32749.97", "32749.97", at)));
        rate = null;
        assertTrue(new ReviewRules(PARAMS, facts()).bigQuote(doc("QUOTATION", 1, 1, "CNY", "1.00", "1.00", at)), "折算不了的宁可多列");
    }

    @Test
    void quoteIdleOverDays() {
        quotes.add(quote(1, "5000.00", LocalDate.of(2026, 12, 21)));
        quotes.add(quote(2, "5000.00", LocalDate.of(2026, 12, 22)));
        quotes.add(quote(3, "4999.99", LocalDate.of(2026, 12, 10)));
        List<ReviewDraft> r = run();
        assertEquals(1, r.size(), "正好 2 天的不列，低于门槛的不列");
        assertEquals(ReviewConstants.REASON_QUOTE_IDLE, r.get(0).getReason());
        assertEquals(3, r.get(0).getEvidence().getDocs().get(0).getIdleDays());
        assertEquals(ReviewConstants.TYPE_FOLLOW, r.get(0).getSuggestType());
        follow.put(1L, THU.atTime(9, 0));
        assertTrue(run().isEmpty(), "今天跟进过");
    }

    @Test
    void piFirst_noThreshold_oneItemPerCustomer() {
        quotes.add(quote(1, "90000.00", LocalDate.of(2026, 12, 10)));
        pis.add(doc("PI", 20, 2, "USD", "300.00", "1965.00", LocalDate.of(2026, 12, 18).atTime(10, 0)));
        quotes.add(quote(2, "8000.00", LocalDate.of(2026, 12, 10)));
        List<ReviewDraft> r = run();
        assertEquals(List.of(2L, 1L), r.stream().map(ReviewDraft::getCustomerId).toList(), "有 PI 的在前");
        assertEquals(2, r.get(0).getEvidence().getDocs().size());
        assertEquals("QUOTATION", r.get(0).getMain().getType(), "金额最大的一张");
        assertEquals(ReviewConstants.REASON_PI_IDLE, r.get(0).getReason());
        assertTrue(r.get(0).getSuggestText().contains("催 Beta 付款 PI20（USD 300.00）"), r.get(0).getSuggestText());
    }

    @Test
    void piOverdueEvenIfFollowedYesterday() {
        ReviewRows.Doc p = doc("PI", 20, 2, "USD", "300.00", "1965.00", LocalDate.of(2026, 12, 18).atTime(10, 0));
        p.setPayDate(THU.minusDays(1));
        pis.add(p);
        follow.put(2L, THU.minusDays(1).atTime(15, 0));
        ReviewDraft d = run().get(0);
        assertEquals(ReviewConstants.REASON_PI_OVERDUE, d.getReason());
        assertTrue(d.getEvidence().getText().startsWith("已过预计付款日 1 天"));
        p.setPayDate(THU);
        assertTrue(run().isEmpty(), "付款日当天不算过期");
    }

    @Test
    void weekendNotCounted() {
        date = MON;
        quotes.add(quote(1, "8000.00", LocalDate.of(2026, 12, 14)));
        follow.put(1L, LocalDate.of(2026, 12, 25).atTime(10, 0));
        assertTrue(run().isEmpty());
    }

    // ---------------------------------------------------------------- 跟进新客

    @Test
    void newcomerReasons() {
        opps.add(opp(1, "S1", THU));
        assertEquals(ReviewConstants.REASON_OPP_NO_RECORD, run().get(0).getReason(), "当天没有处理记录");
        assertEquals("登记后还没有处理记录", run().get(0).getEvidence().getText());

        chats.put(1L, THU.atTime(11, 0));
        assertTrue(run().isEmpty(), "有聊天就算处理了");

        opps.set(0, opp(1, "S1", LocalDate.of(2026, 12, 22)));
        chats.put(1L, LocalDate.of(2026, 12, 22).atTime(11, 0));
        assertEquals(ReviewConstants.REASON_OPP_NO_ACTION, run().get(0).getReason(), "仍在 S1，2 天没有新动作");

        opps.set(0, opp(1, "S2", LocalDate.of(2026, 12, 21)));
        follow.put(1L, THU.atTime(9, 0));
        assertEquals(ReviewConstants.REASON_OPP_NO_QUOTE, run().get(0).getReason(), "第 3 天没有询盘和报价");
        inquiries.put(1L, THU.atTime(9, 0));
        assertTrue(run().isEmpty());

        opps.set(0, opp(1, "S2", LocalDate.of(2026, 12, 17)));
        assertEquals("满 7 天，请给结论", run().get(0).getEvidence().getText());
        opps.set(0, opp(1, "S2", LocalDate.of(2026, 12, 10)));
        assertEquals(ReviewConstants.REASON_OPP_FULL, run().get(0).getReason(), "之后每天继续列出");
        opps.get(0).setNurtureUntil(LocalDate.of(2027, 1, 10));
        assertTrue(run().isEmpty(), "转培育的不列");
        opps.set(0, opp(1, "S3", LocalDate.of(2026, 12, 10)));
        assertTrue(run().isEmpty(), "到 S3 算有结论");
    }

    @Test
    void lateRegistered() {
        ReviewRows.Opportunity o = opp(1, "S1", THU);
        o.setFirstContactDate(THU.minusDays(2));
        opps.add(o);
        assertEquals(2, run().get(0).getEvidence().getLateDays());
        assertEquals(0, run().get(0).getEvidence().getDay());
    }

    @Test
    void newcomerWithBigQuoteListedOnce() {
        opps.add(opp(1, "S3", LocalDate.of(2026, 12, 18)));
        quotes.add(quote(1, "8000.00", LocalDate.of(2026, 12, 18)));
        List<ReviewDraft> r = run();
        assertEquals(1, r.size());
        assertEquals(ReviewConstants.STEP_NEWCOMER, r.get(0).getStep());
        assertEquals(new BigDecimal("8000.00"), r.get(0).getEvidence().getDocs().get(0).getAmount());
        assertEquals(10L, r.get(0).getOpportunityId());
    }

    @Test
    void pricedInquiry() {
        ReviewRows.Doc i = doc("INQUIRY", 5, 3, "USD", "0", "0", THU.minusDays(1).atTime(10, 30));
        priced.add(i);
        ReviewDraft d = run().get(0);
        assertEquals(ReviewConstants.REASON_INQUIRY_LATE, d.getReason());
        assertEquals("采购已回价 31 小时，还没有报价", d.getEvidence().getText());
        assertEquals(ReviewConstants.TYPE_QUOTE, d.getSuggestType());
        // 同一客户已有大单条目时并进去
        pis.add(doc("PI", 20, 3, "USD", "300.00", "1965.00", LocalDate.of(2026, 12, 18).atTime(10, 0)));
        List<ReviewDraft> r = run();
        assertEquals(1, r.size());
        assertEquals(List.of("PI", "INQUIRY"), r.get(0).getEvidence().getDocs().stream().map(x -> x.getType()).toList());
    }
}
