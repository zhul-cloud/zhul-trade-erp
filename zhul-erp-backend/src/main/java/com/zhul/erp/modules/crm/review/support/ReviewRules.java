package com.zhul.erp.modules.crm.review.support;

import com.zhul.erp.modules.crm.review.constants.ReviewConstants;
import com.zhul.erp.modules.crm.review.dto.ItemEvidence;
import com.zhul.erp.modules.crm.review.dto.ReviewRows;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.DecimalFormat;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * 推进大单、跟进新客的规则（spec crm/daily-review）：只算「要处理什么、为什么」，不查库、不依赖 AI。
 * 同一客户只出一条：有观察期内新商机的放跟进新客，其他放推进大单。
 */
public final class ReviewRules {

    private static final List<String> NEWCOMER_ORDER = List.of(ReviewConstants.REASON_OPP_FULL, ReviewConstants.REASON_OPP_NO_RECORD,
            ReviewConstants.REASON_OPP_NO_QUOTE, ReviewConstants.REASON_OPP_NO_ACTION, ReviewConstants.REASON_PI_OVERDUE,
            ReviewConstants.REASON_PI_IDLE, ReviewConstants.REASON_QUOTE_IDLE, ReviewConstants.REASON_INQUIRY_LATE);

    private final ReviewParams params;
    private final ReviewFacts facts;

    public ReviewRules(ReviewParams params, ReviewFacts facts) {
        this.params = params;
        this.facts = facts;
    }

    /** 折合美元：美元单据直接用原币；其他 = 本位币 ÷ 系统美元汇率，HALF_UP 保留两位；没有美元汇率时返回 null */
    public static BigDecimal usd(ReviewRows.Doc d, BigDecimal usdRate) {
        if (ReviewConstants.THRESHOLD_CURRENCY.equals(d.getCurrencyCode())) {
            return d.getAmount();
        }
        return usdRate == null || d.getAmountCny() == null ? null : d.getAmountCny().divide(usdRate, 2, RoundingMode.HALF_UP);
    }

    /** 达到门槛的报价；折算不了的（没有设置美元汇率）宁可多列，不漏掉 */
    public boolean bigQuote(ReviewRows.Doc q) {
        BigDecimal usd = usd(q, facts.usdRate());
        return usd == null || usd.compareTo(params.quoteThreshold()) >= 0;
    }

    public List<ReviewDraft> run() {
        Map<Long, ReviewDraft> byCustomer = new LinkedHashMap<>();
        Map<Long, ReviewRows.Opportunity> observing = new LinkedHashMap<>();
        for (ReviewRows.Opportunity o : facts.opportunities()) {
            String reason = newcomerReason(o);
            if (reason == null && !observing(o)) {
                continue;
            }
            observing.put(o.getCustomerId(), o);
            if (reason != null) {
                byCustomer.put(o.getCustomerId(), newcomer(o, reason));
            }
        }
        deals(byCustomer, observing);
        lateInquiries(byCustomer, observing);

        List<ReviewDraft> deals = byCustomer.values().stream().filter(d -> d.getStep() == ReviewConstants.STEP_DEAL)
                .sorted(Comparator.comparing((ReviewDraft d) -> hasPi(d) ? 0 : 1)
                        .thenComparing(d -> cny(d.getMain()), Comparator.reverseOrder())
                        .thenComparing(ReviewDraft::getCustomerId)).toList();
        List<ReviewDraft> newcomers = byCustomer.values().stream().filter(d -> d.getStep() == ReviewConstants.STEP_NEWCOMER)
                .sorted(Comparator.comparing((ReviewDraft d) -> NEWCOMER_ORDER.indexOf(d.getReason()))
                        .thenComparing(d -> d.getEvidence().getDay() == null ? 0 : d.getEvidence().getDay(), Comparator.reverseOrder())
                        .thenComparing(ReviewDraft::getCustomerId)).toList();
        List<ReviewDraft> out = new ArrayList<>(deals);
        out.addAll(newcomers);
        return out;
    }

    // ---------------------------------------------------------------- 跟进新客

    /** 登记后第几天，登记当天为 0 */
    public int day(ReviewRows.Opportunity o) {
        return (int) ChronoUnit.DAYS.between(o.getCreateTime().toLocalDate(), facts.date());
    }

    /** 还在观察期内（含已到 S3 的）；转培育的不算 */
    public boolean observing(ReviewRows.Opportunity o) {
        return o.getNurtureUntil() == null && day(o) < params.observeDays();
    }

    /** 只返回最严重的一种；没有问题返回 null */
    String newcomerReason(ReviewRows.Opportunity o) {
        if (o.getNurtureUntil() != null || o.getClosedAt() != null || facts.validStages().contains(o.getStageCode())) {
            return null;
        }
        int day = day(o);
        Long c = o.getCustomerId();
        boolean quotedOrInquired = facts.inquiries().containsKey(c) || facts.quoteTimes().containsKey(c);
        if (day >= params.observeDays()) {
            return ReviewConstants.REASON_OPP_FULL;
        }
        if (!quotedOrInquired && !facts.followups().containsKey(c) && !facts.chats().containsKey(c)) {
            return ReviewConstants.REASON_OPP_NO_RECORD;
        }
        if (day >= ReviewConstants.NO_QUOTE_DAY && !quotedOrInquired) {
            return ReviewConstants.REASON_OPP_NO_QUOTE;
        }
        if (day >= 1 && Objects.equals(o.getStageCode(), facts.firstStage())
                && params.idleDays(lastAction(o).toLocalDate(), facts.date()) > 1) {
            return ReviewConstants.REASON_OPP_NO_ACTION;
        }
        return null;
    }

    private LocalDateTime lastAction(ReviewRows.Opportunity o) {
        LocalDateTime last = o.getCreateTime();
        for (LocalDateTime t : new LocalDateTime[]{o.getStageChangedAt(), facts.followups().get(o.getCustomerId()),
                facts.chats().get(o.getCustomerId()), facts.inquiries().get(o.getCustomerId()),
                facts.quoteTimes().get(o.getCustomerId())}) {
            if (t != null && t.isAfter(last)) {
                last = t;
            }
        }
        return last;
    }

    private ReviewDraft newcomer(ReviewRows.Opportunity o, String reason) {
        ReviewDraft d = draft(ReviewConstants.STEP_NEWCOMER, reason, o.getCustomerId());
        String name = name(o.getCustomerId());
        fillOpportunity(d, o);
        switch (reason) {
            case ReviewConstants.REASON_OPP_FULL -> {
                d.getEvidence().setText("满 " + params.observeDays() + " 天，请给结论");
                suggest(d, ReviewConstants.TYPE_FOLLOW, "跟 " + name + " 确认有没有真实需求，给出结论");
            }
            case ReviewConstants.REASON_OPP_NO_RECORD -> {
                d.getEvidence().setText("登记后还没有处理记录" + oralText(o.getCustomerId(), o.getCreateTime().minusSeconds(1)));
                suggest(d, ReviewConstants.TYPE_FOLLOW, "联系 " + name + "，问清要什么型号和数量");
            }
            case ReviewConstants.REASON_OPP_NO_QUOTE -> {
                d.getEvidence().setText("登记 " + day(o) + " 天，还没有询盘和报价");
                suggest(d, ReviewConstants.TYPE_FOLLOW, "向 " + name + " 要型号和数量，转成询盘");
            }
            default -> {
                int idle = params.idleDays(lastAction(o).toLocalDate(), facts.date());
                d.getEvidence().setText(idle + " 天没有新动作，仍在 " + o.getStageCode() + oralText(o.getCustomerId(), lastAction(o)));
                suggest(d, ReviewConstants.TYPE_FOLLOW, "继续跟进 " + name + "，问清需求");
            }
        }
        return d;
    }

    private void fillOpportunity(ReviewDraft d, ReviewRows.Opportunity o) {
        d.setOpportunityId(o.getId());
        ItemEvidence e = d.getEvidence();
        e.setOpportunityCode(o.getCode());
        e.setStageCode(o.getStageCode());
        e.setDay(day(o));
        if (o.getFirstContactDate() != null) {
            int late = (int) ChronoUnit.DAYS.between(o.getFirstContactDate(), o.getCreateTime().toLocalDate());
            if (late > 0) {
                e.setLateDays(late);
            }
        }
    }

    // ---------------------------------------------------------------- 推进大单

    private record Flag(ReviewRows.Doc doc, String reason, int idle, int overdue) {
    }

    private void deals(Map<Long, ReviewDraft> byCustomer, Map<Long, ReviewRows.Opportunity> observing) {
        Map<Long, List<Flag>> flags = new LinkedHashMap<>();
        for (ReviewRows.Doc p : facts.pis()) {
            int idle = idle(p);
            int overdue = p.getPayDate() == null ? 0 : (int) Math.max(0, ChronoUnit.DAYS.between(p.getPayDate(), facts.date()));
            if (overdue > 0 || idle > params.piIdleDays()) {
                flags.computeIfAbsent(p.getCustomerId(), k -> new ArrayList<>())
                        .add(new Flag(p, overdue > 0 ? ReviewConstants.REASON_PI_OVERDUE : ReviewConstants.REASON_PI_IDLE, idle, overdue));
            }
        }
        for (ReviewRows.Doc q : facts.quotes()) {
            int idle = idle(q);
            if (idle > params.quoteIdleDays() && bigQuote(q)) {
                flags.computeIfAbsent(q.getCustomerId(), k -> new ArrayList<>())
                        .add(new Flag(q, ReviewConstants.REASON_QUOTE_IDLE, idle, 0));
            }
        }
        flags.forEach((customer, list) -> {
            // 说明和建议先看 PI，再看金额
            list.sort(Comparator.comparing((Flag f) -> ReviewConstants.DRAFT_ORDER.indexOf(f.reason()))
                    .thenComparing(f -> cny(f.doc()), Comparator.reverseOrder()));
            Flag top = list.get(0);
            ReviewDraft d = byCustomer.get(customer);
            boolean fresh = d == null;
            if (fresh) {
                boolean isNew = observing.containsKey(customer);
                d = draft(isNew ? ReviewConstants.STEP_NEWCOMER : ReviewConstants.STEP_DEAL, top.reason(), customer);
                if (isNew) {
                    fillOpportunity(d, observing.get(customer));
                }
                d.getEvidence().setText(text(top) + oralText(customer, from(top.doc())));
                suggest(d, ReviewConstants.REASON_QUOTE_IDLE.equals(top.reason()) ? ReviewConstants.TYPE_FOLLOW
                        : ReviewConstants.TYPE_PAYMENT, (ReviewConstants.REASON_QUOTE_IDLE.equals(top.reason()) ? "跟进 " : "催 ")
                        + name(customer) + (ReviewConstants.REASON_QUOTE_IDLE.equals(top.reason()) ? " 的报价 " : " 付款 ")
                        + top.doc().getNo() + "（" + money(top.doc()) + "）");
                byCustomer.put(customer, d);
            }
            d.setMain(list.stream().map(Flag::doc).max(Comparator.comparing(ReviewRules::cny)).orElseThrow());
            d.getEvidence().setBlocker(top.doc().getBlockerCode());
            for (Flag f : list) {
                ItemEvidence.Doc e = doc(f.doc());
                e.setIdleDays(f.idle());
                if (f.overdue() > 0) {
                    e.setOverdueDays(f.overdue());
                }
                d.getEvidence().getDocs().add(e);
            }
        });
    }

    private static String text(Flag f) {
        String idle = f.idle() == 0 ? "今天跟进过" : f.idle() + " 天没跟进";
        return f.overdue() > 0 ? "已过预计付款日 " + f.overdue() + " 天，" + idle : idle;
    }

    /** 从最近一次跟进该客户算起；没有跟进、或跟进早于发送的，从发送日算 */
    private int idle(ReviewRows.Doc d) {
        return params.idleDays(from(d).toLocalDate(), facts.date());
    }

    private LocalDateTime from(ReviewRows.Doc d) {
        LocalDateTime follow = facts.followups().get(d.getCustomerId());
        return follow != null && follow.isAfter(d.getAt()) ? follow : d.getAt();
    }

    /** 打开「今天重点」的人：这段时间里只有口头记录的次数 */
    private String oralText(Long customer, LocalDateTime after) {
        long n = facts.orals().getOrDefault(customer, List.of()).stream().filter(t -> t.isAfter(after)).count();
        return n == 0 ? "" : "，有 " + n + " 次口头记录";
    }

    // ---------------------------------------------------------------- 采购已回价、没报价

    private void lateInquiries(Map<Long, ReviewDraft> byCustomer, Map<Long, ReviewRows.Opportunity> observing) {
        for (ReviewRows.Doc i : facts.pricedInquiries()) {
            long hours = Duration.between(i.getAt(), facts.end()).toHours();
            ReviewDraft d = byCustomer.get(i.getCustomerId());
            if (d == null) {
                d = draft(ReviewConstants.STEP_NEWCOMER, ReviewConstants.REASON_INQUIRY_LATE, i.getCustomerId());
                if (observing.containsKey(i.getCustomerId())) {
                    fillOpportunity(d, observing.get(i.getCustomerId()));
                }
                d.getEvidence().setText("采购已回价 " + hours + " 小时，还没有报价");
                d.setMain(i);
                suggest(d, ReviewConstants.TYPE_QUOTE, "给 " + name(i.getCustomerId()) + " 报价（询盘 " + i.getNo() + "）");
                byCustomer.put(i.getCustomerId(), d);
            }
            ItemEvidence.Doc e = doc(i);
            e.setWaitHours(hours);
            d.getEvidence().getDocs().add(e);
        }
    }

    // ---------------------------------------------------------------- 工具

    private ReviewDraft draft(int step, String reason, Long customerId) {
        ReviewDraft d = new ReviewDraft();
        d.setStep(step);
        d.setReason(reason);
        d.setKey("C" + customerId);
        d.setCustomerId(customerId);
        return d;
    }

    private static void suggest(ReviewDraft d, int type, String text) {
        d.setSuggestType(type);
        d.setSuggestText(cut(text, ReviewConstants.PLAN_TEXT_MAX));
    }

    static String cut(String s, int max) {
        return s.length() > max ? s.substring(0, max - 1) + "…" : s;
    }

    private static ItemEvidence.Doc doc(ReviewRows.Doc r) {
        ItemEvidence.Doc e = new ItemEvidence.Doc();
        e.setType(r.getType());
        e.setId(r.getId());
        e.setNo(r.getNo());
        e.setCurrencyCode(r.getCurrencyCode());
        e.setAmount(r.getAmount());
        return e;
    }

    private static boolean hasPi(ReviewDraft d) {
        return d.getEvidence().getDocs().stream().anyMatch(x -> "PI".equals(x.getType()));
    }

    public static BigDecimal cny(ReviewRows.Doc d) {
        return d == null || d.getAmountCny() == null ? BigDecimal.ZERO : d.getAmountCny();
    }

    private String name(Long customerId) {
        return facts.names().getOrDefault(customerId, "客户");
    }

    /** 只用于拼说明文字，金额已是两位小数 */
    public static String money(ReviewRows.Doc d) {
        return d.getCurrencyCode() + " " + new DecimalFormat("#,##0.00").format(d.getAmount());
    }

    public static LocalDate since(LocalDate date) {
        return date.minusDays(ReviewConstants.QUOTE_WINDOW_DAYS);
    }
}
