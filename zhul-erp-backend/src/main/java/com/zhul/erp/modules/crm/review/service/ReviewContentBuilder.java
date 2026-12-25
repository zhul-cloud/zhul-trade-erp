package com.zhul.erp.modules.crm.review.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.modules.crm.constants.OpportunityConstants;
import com.zhul.erp.modules.crm.followup.constants.FollowupConstants;
import com.zhul.erp.modules.crm.followup.entity.CustomerFollowupDO;
import com.zhul.erp.modules.crm.followup.entity.SopBlockerDO;
import com.zhul.erp.modules.crm.followup.repository.CustomerFollowupMapper;
import com.zhul.erp.modules.crm.followup.repository.SopBlockerMapper;
import com.zhul.erp.modules.crm.review.constants.ReviewConstants;
import com.zhul.erp.modules.crm.review.dto.ItemEvidence;
import com.zhul.erp.modules.crm.review.dto.ReviewRows;
import com.zhul.erp.modules.crm.review.dto.ReviewStats;
import com.zhul.erp.modules.crm.review.entity.DailyReviewDO;
import com.zhul.erp.modules.crm.review.repository.ReviewFactsMapper;
import com.zhul.erp.modules.crm.review.support.ReviewDraft;
import com.zhul.erp.modules.crm.review.support.ReviewFacts;
import com.zhul.erp.modules.crm.review.support.ReviewParams;
import com.zhul.erp.modules.crm.review.support.ReviewRules;
import com.zhul.erp.modules.crm.support.OpportunityStageRules;
import com.zhul.erp.modules.inquiry.constants.InquiryConstants;
import com.zhul.erp.modules.masterdata.entity.CustomerDO;
import com.zhul.erp.modules.masterdata.repository.CustomerMapper;
import com.zhul.erp.modules.system.service.ExchangeRateService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/** 查出一份复盘要用的业务数据，算出统计、条目和按规则拼的一句话结论；只读，不写库 */
@Component
@RequiredArgsConstructor
public class ReviewContentBuilder {

    private final ReviewFactsMapper mapper;
    private final CustomerMapper customerMapper;
    private final CustomerFollowupMapper followupMapper;
    private final SopBlockerMapper blockerMapper;
    private final OpportunityStageRules stageRules;
    private final ExchangeRateService rates;

    public record Content(ReviewStats stats, List<ReviewDraft> items) {
    }

    /** @param chatFrom 这之后保存的聊天算新聊天 */
    public Content build(DailyReviewDO r, ReviewParams params, LocalDateTime chatFrom) {
        Long owner = r.getOwnerId();
        LocalDateTime end = r.getPeriodEnd();
        LocalDate date = r.getReviewDate();
        OpportunityStageRules.Stages stages = stageRules.load();
        List<ReviewRows.Doc> pis = mapper.openPis(owner, end);
        List<ReviewRows.Doc> quotes = mapper.openQuotes(owner, ReviewRules.since(date).atStartOfDay(), end);
        List<ReviewRows.Doc> priced = mapper.pricedInquiries(owner, end.minusHours(ReviewConstants.PRICED_HOURS));
        List<ReviewRows.Opportunity> opps = mapper.openOpportunities(owner, end);
        List<ReviewRows.Opportunity> registered = mapper.registeredOpportunities(owner, r.getPeriodStart(), end);

        Set<Long> ids = new LinkedHashSet<>();
        Stream.of(pis, quotes, priced).flatMap(List::stream).forEach(d -> ids.add(d.getCustomerId()));
        opps.forEach(o -> ids.add(o.getCustomerId()));
        registered.forEach(o -> ids.add(o.getCustomerId()));
        Map<Long, ReviewRows.Last> follows = last(ids, x -> mapper.lastFollowups(x, end));
        Map<Long, LocalDateTime> chats = times(last(ids, x -> mapper.lastChats(x, r.getChatUntil())));
        Map<Long, LocalDateTime> inquiries = times(last(ids, x -> mapper.lastInquiries(x, end)));
        Map<Long, LocalDateTime> quoteTimes = times(last(ids, x -> mapper.lastQuotes(x, end)));
        ExchangeRateService.Snapshot usd = rates.find(ReviewConstants.THRESHOLD_CURRENCY);

        ReviewFacts facts = new ReviewFacts(date, end, usd == null ? null : usd.rate(), pis, quotes, priced, opps, times(follows),
                chats, inquiries, quoteTimes, stages.first(),
                stages.byCode().keySet().stream().filter(stages::countsAsValid).collect(Collectors.toSet()), names(ids));
        ReviewRules rules = new ReviewRules(params, facts);
        List<ReviewDraft> items = new ArrayList<>(rules.run());
        fillFollowups(items, follows);
        fillNames(items, stages);

        List<Long> observing = opps.stream().filter(rules::observing).map(ReviewRows.Opportunity::getCustomerId).distinct().toList();
        List<Long> withChat = observing.stream().filter(c -> chats.containsKey(c) && chats.get(c).isAfter(chatFrom)).toList();
        ReviewDraft missing = missingChat(observing, withChat, chats, end);
        if (missing != null) {
            items.add(missing);
        }

        ReviewStats s = new ReviewStats();
        s.getResults().setOrders(group(mapper.orders(owner, r.getPeriodStart(), end)));
        s.getResults().setReceipts(group(mapper.receipts(owner, r.getPeriodStart(), end)));
        s.getResults().setPis(group(mapper.firstSentPis(owner, r.getPeriodStart(), end)));
        s.getDeals().setPis(pis.size());
        s.getDeals().setQuotes((int) quotes.stream().filter(rules::bigQuote).count());
        s.getChats().setCustomerIds(withChat);
        s.getNewcomers().setObserving(observing.size());
        newcomers(s.getNewcomers(), r, params, registered, facts, stages);
        return new Content(s, items);
    }

    // ---------------------------------------------------------------- 统计

    private void newcomers(ReviewStats.Newcomers n, DailyReviewDO r, ReviewParams params, List<ReviewRows.Opportunity> registered,
                           ReviewFacts facts, OpportunityStageRules.Stages stages) {
        n.setRegistered(registered.size());
        for (ReviewRows.Opportunity o : registered) {
            Long c = o.getCustomerId();
            boolean inquired = facts.inquiries().containsKey(c);
            boolean quoted = facts.quoteTimes().containsKey(c);
            n.setInquired(n.getInquired() + (inquired ? 1 : 0));
            n.setQuoted(n.getQuoted() + (quoted ? 1 : 0));
            if (inquired || quoted || facts.followups().containsKey(c) || facts.chats().containsKey(c)) {
                n.setHandled(n.getHandled() + 1);
            }
        }
        // 最近 7 天内满观察期的：登记日在 (今天 - 观察天数 - 7, 今天 - 观察天数]
        LocalDate last = r.getReviewDate().minusDays(params.observeDays());
        for (ReviewRows.Opportunity o : mapper.registeredOpportunities(r.getOwnerId(),
                last.minusDays(ReviewConstants.RATE_WINDOW_DAYS - 1L).atStartOfDay().minusSeconds(1), last.atTime(23, 59, 59))) {
            if (Integer.valueOf(1).equals(o.getReachedValid())) {
                n.setValid(n.getValid() + 1);
            } else if (OpportunityConstants.STAGE_INVALID.equals(o.getStageCode()) || !stages.isActive(o.getStageCode())) {
                n.setInvalid(n.getInvalid() + 1);
            } else {
                n.setUndecided(n.getUndecided() + 1);
            }
        }
        for (ReviewRows.Doc i : mapper.newInquiries(r.getOwnerId(), r.getPeriodStart(), r.getPeriodEnd())) {
            n.setInquiries(n.getInquiries() + 1);
            if (i.getStatus() >= InquiryConstants.STATUS_QUOTED) {
                n.setInquiriesQuoted(n.getInquiriesQuoted() + 1);
            } else if (i.getStatus() == InquiryConstants.STATUS_SOURCING) {
                n.setWaitingPurchase(n.getWaitingPurchase() + 1);
            } else {
                n.setWaitingSales(n.getWaitingSales() + 1);
            }
        }
    }

    private static ReviewStats.Group group(List<ReviewRows.Doc> docs) {
        ReviewStats.Group g = new ReviewStats.Group();
        g.setCount(docs.size());
        Map<String, BigDecimal> byCurrency = new TreeMap<>();
        for (ReviewRows.Doc d : docs) {
            byCurrency.merge(d.getCurrencyCode(), d.getAmount(), BigDecimal::add);
            if (d.getAmountCny() != null) {
                g.setAmountCny(g.getAmountCny().add(d.getAmountCny()));
            }
            g.getDocs().add(new ReviewStats.DocRef(d.getType(), d.getId(), d.getNo(), d.getCustomerId(), d.getCurrencyCode(), d.getAmount()));
        }
        byCurrency.forEach((c, a) -> g.getAmounts().add(new ReviewStats.Money(c, a)));
        return g;
    }

    // ---------------------------------------------------------------- 缺聊天

    /** 观察期内记过跟进、这次没有聊天的新商机合成一条；最近一次聊天之后没有再跟进的不算缺 */
    private ReviewDraft missingChat(List<Long> observing, List<Long> withChat, Map<Long, LocalDateTime> chats, LocalDateTime end) {
        List<Long> without = observing.stream().filter(c -> !withChat.contains(c)).toList();
        Map<Long, LocalDateTime> plain = times(last(without, x -> mapper.lastPlainFollowups(x, end)));
        List<Long> missing = without.stream()
                .filter(c -> plain.containsKey(c) && (chats.get(c) == null || plain.get(c).isAfter(chats.get(c)))).toList();
        if (missing.isEmpty()) {
            return null;
        }
        ReviewDraft d = new ReviewDraft();
        d.setStep(ReviewConstants.STEP_CHAT);
        d.setReason(ReviewConstants.REASON_CHAT_MISSING);
        d.setKey("M");
        d.getEvidence().setText("没有聊天，无法判断");
        d.getEvidence().setCustomerIds(missing);
        d.setSuggestType(ReviewConstants.TYPE_CHAT);
        d.setSuggestText("补上 " + missing.size() + " 位新客户的聊天");
        return d;
    }

    // ---------------------------------------------------------------- 补充显示内容

    private void fillFollowups(List<ReviewDraft> items, Map<Long, ReviewRows.Last> follows) {
        List<Long> ids = items.stream().map(d -> follows.get(d.getCustomerId())).filter(Objects::nonNull)
                .map(ReviewRows.Last::getLastId).toList();
        if (ids.isEmpty()) {
            return;
        }
        Map<Long, CustomerFollowupDO> rows = followupMapper.selectBatchIds(ids).stream()
                .collect(Collectors.toMap(CustomerFollowupDO::getCustomerId, Function.identity(), (a, b) -> a));
        for (ReviewDraft d : items) {
            CustomerFollowupDO f = rows.get(d.getCustomerId());
            if (f != null) {
                ItemEvidence.LastFollowup l = new ItemEvidence.LastFollowup();
                l.setAt(f.getCreateTime());
                l.setChannel(FollowupConstants.CHANNEL_NAMES.get(f.getChannel()));
                l.setQuick(Integer.valueOf(1).equals(f.getQuick()));
                l.setText(first(f.getAiSummary(), f.getRawContent(), f.getTitle(), f.getNextAction()));
                d.getEvidence().setLastFollowup(l);
            }
        }
    }

    private static String first(String... texts) {
        for (String t : texts) {
            if (t != null && !t.isBlank()) {
                return t.length() > ReviewConstants.PLAN_TEXT_MAX ? t.substring(0, ReviewConstants.PLAN_TEXT_MAX) + "…" : t;
            }
        }
        return "";
    }

    private void fillNames(List<ReviewDraft> items, OpportunityStageRules.Stages stages) {
        Set<String> codes = items.stream().map(d -> d.getEvidence().getBlocker()).filter(b -> b != null && !b.isBlank())
                .collect(Collectors.toSet());
        Map<String, String> blockers = codes.isEmpty() ? Map.of() : blockerMapper.selectList(new LambdaQueryWrapper<SopBlockerDO>()
                        .in(SopBlockerDO::getCode, codes).orderByAsc(SopBlockerDO::getTenantId))
                .stream().collect(Collectors.toMap(SopBlockerDO::getCode, SopBlockerDO::getName, (a, b) -> b));
        for (ReviewDraft d : items) {
            ItemEvidence e = d.getEvidence();
            e.setBlocker(e.getBlocker() == null ? null : blockers.get(e.getBlocker()));
            if (e.getStageCode() != null) {
                e.setStageName(stages.nameOf(e.getStageCode()));
            }
        }
    }

    public Map<Long, String> names(Collection<Long> ids) {
        return ids.isEmpty() ? Map.of() : customerMapper.selectList(new LambdaQueryWrapper<CustomerDO>()
                        .select(CustomerDO::getId, CustomerDO::getName).in(CustomerDO::getId, ids))
                .stream().collect(Collectors.toMap(CustomerDO::getId, CustomerDO::getName));
    }

    private static Map<Long, ReviewRows.Last> last(Collection<Long> ids, Function<Collection<Long>, List<ReviewRows.Last>> query) {
        return ids.isEmpty() ? Map.of() : query.apply(ids).stream()
                .collect(Collectors.toMap(ReviewRows.Last::getCustomerId, Function.identity()));
    }

    private static Map<Long, LocalDateTime> times(Map<Long, ReviewRows.Last> rows) {
        Map<Long, LocalDateTime> out = new HashMap<>(rows.size() * 2);
        rows.forEach((c, l) -> out.put(c, l.getLastAt()));
        return out;
    }

    /** 按规则拼的一句话结论，AI 没完成时使用 */
    public static String conclusion(ReviewStats s, List<ReviewDraft> items, long undone, long unconfirmed) {
        ReviewStats.Results res = s.getResults();
        List<String> parts = new ArrayList<>();
        List<String> good = new ArrayList<>();
        if (res.getOrders().getCount() > 0) {
            good.add(res.getOrders().getCount() + " 张新订单");
        }
        if (res.getReceipts().getCount() > 0) {
            good.add(res.getReceipts().getCount() + " 笔到账");
        }
        if (res.getPis().getCount() > 0) {
            good.add(res.getPis().getCount() + " 张新 PI");
        }
        parts.add(good.isEmpty() ? "今天没有新订单、到账和 PI" : "今天有 " + String.join("、", good));
        if (undone > 0) {
            parts.add("上次的计划有 " + undone + " 件没做");
        }
        if (unconfirmed > 0) {
            parts.add(unconfirmed + " 件计划待确认");
        }
        long deals = items.stream().filter(d -> d.getStep() == ReviewConstants.STEP_DEAL).count();
        long news = items.stream().filter(d -> d.getStep() == ReviewConstants.STEP_NEWCOMER).count();
        if (deals > 0) {
            parts.add(deals + " 位客户的 PI 或报价要推进");
        }
        if (news > 0) {
            parts.add(news + " 位新客户要跟进");
        }
        if (undone + unconfirmed + deals + news == 0) {
            parts.add("没有需要处理的客户");
        }
        return String.join("；", parts) + "。";
    }
}
