package com.zhul.erp.modules.crm.review.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.framework.security.PermissionChecker;
import com.zhul.erp.modules.crm.entity.OpportunityDO;
import com.zhul.erp.modules.crm.repository.OpportunityMapper;
import com.zhul.erp.modules.crm.review.constants.ReviewConstants;
import com.zhul.erp.modules.crm.review.dto.DailyReviewVO;
import com.zhul.erp.modules.crm.review.dto.ItemEvidence;
import com.zhul.erp.modules.crm.review.dto.ReviewDayVO;
import com.zhul.erp.modules.crm.review.dto.ReviewStats;
import com.zhul.erp.modules.crm.review.entity.ChatReviewDO;
import com.zhul.erp.modules.crm.review.entity.DailyReviewDO;
import com.zhul.erp.modules.crm.review.entity.ReviewItemDO;
import com.zhul.erp.modules.crm.review.entity.ReviewPlanDO;
import com.zhul.erp.modules.crm.review.repository.ChatReviewMapper;
import com.zhul.erp.modules.crm.review.repository.DailyReviewMapper;
import com.zhul.erp.modules.crm.review.repository.ReviewItemMapper;
import com.zhul.erp.modules.crm.review.repository.ReviewPlanMapper;
import com.zhul.erp.modules.crm.review.support.ReviewJson;
import com.zhul.erp.modules.crm.review.support.ReviewNeeds;
import com.zhul.erp.modules.crm.review.support.ReviewParams;
import com.zhul.erp.modules.crm.review.support.SalesDay;
import com.zhul.erp.modules.crm.support.OpportunityStageRules;
import com.zhul.erp.modules.masterdata.entity.CustomerDO;
import com.zhul.erp.modules.masterdata.repository.CustomerMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/** 每日复盘的查询：某天的人员与小结、一份复盘的内容 */
@Service
@RequiredArgsConstructor
public class ReviewQueryService {

    private final DailyReviewMapper reviewMapper;
    private final ReviewItemMapper itemMapper;
    private final ReviewPlanMapper planMapper;
    private final ReviewSettingService settings;
    private final ReviewAccess access;
    private final ReviewGenerator generator;
    private final ReviewJson json;
    private final CustomerMapper customerMapper;
    private final OpportunityMapper opportunityMapper;
    private final OpportunityStageRules stageRules;
    private final PermissionChecker permissions;
    private final SalesDay salesDay;
    private final ChatReviewMapper chatReviewMapper;
    private final ReviewTalks talks;

    // ---------------------------------------------------------------- 某一天

    /** 不指定日期时打开可见范围内最近的一天 */
    public ReviewDayVO day(LocalDate wanted) {
        ReviewAccess.Viewer viewer = access.viewer();
        LocalDateTime now = LocalDateTime.now();
        ReviewParams params = settings.params();
        LocalDate date = wanted != null ? wanted : Objects.requireNonNullElse(edge(viewer, null, true), now.toLocalDate());
        ReviewDayVO vo = new ReviewDayVO();
        vo.setDate(date);
        vo.setPreviousDate(edge(viewer, date, true));
        vo.setNextDate(edge(viewer, date, false));
        vo.setHost(viewer.host());
        vo.setHasMembers(!settings.members().isEmpty());
        vo.setCutoffTime(params.cutoff().toString());
        vo.setQuoteThreshold(params.quoteThreshold());
        vo.setQuoteIdleDays(params.quoteIdleDays());
        vo.setObserveDays(params.observeDays());
        vo.setNextReviewDate(params.earliestPlanDate(now));
        List<DailyReviewDO> reviews = reviewMapper.selectList(viewer.apply(new LambdaQueryWrapper<DailyReviewDO>())
                .eq(DailyReviewDO::getReviewDate, date).isNull(DailyReviewDO::getDeletedAt)
                .orderByAsc(DailyReviewDO::getMode).orderByAsc(DailyReviewDO::getId));
        Map<Long, String> names = settings.names(reviews.stream().map(DailyReviewDO::getOwnerId).toList());
        Map<Long, Integer> needs = needs(reviews);
        vo.setPeople(reviews.stream().map(r -> new ReviewDayVO.Person(r.getId(), r.getOwnerId(),
                names.getOrDefault(r.getOwnerId(), "—"), r.getMode(), r.getStatus(), needs.getOrDefault(r.getId(), 0))).toList());
        if (viewer.host()) {
            vo.setSummary(summary(reviews.stream().filter(r -> r.getMode() == ReviewConstants.MODE_JOIN).toList(), names));
        }
        return vo;
    }

    /** before 为 true 取 date 之前最近的一天（date 为 null 取最新），否则取之后最近的一天 */
    private LocalDate edge(ReviewAccess.Viewer viewer, LocalDate date, boolean before) {
        LambdaQueryWrapper<DailyReviewDO> w = viewer.apply(new LambdaQueryWrapper<DailyReviewDO>())
                .select(DailyReviewDO::getReviewDate).isNull(DailyReviewDO::getDeletedAt)
                .lt(date != null && before, DailyReviewDO::getReviewDate, date)
                .gt(date != null && !before, DailyReviewDO::getReviewDate, date);
        w = before ? w.orderByDesc(DailyReviewDO::getReviewDate) : w.orderByAsc(DailyReviewDO::getReviewDate);
        DailyReviewDO r = reviewMapper.selectOne(w.last("LIMIT 1"));
        return r == null ? null : r.getReviewDate();
    }

    /** 本公司最近一次生成的日期 */
    public LocalDate latestDate() {
        DailyReviewDO r = reviewMapper.selectOne(new LambdaQueryWrapper<DailyReviewDO>().select(DailyReviewDO::getReviewDate)
                .isNull(DailyReviewDO::getDeletedAt).orderByDesc(DailyReviewDO::getReviewDate).last("LIMIT 1"));
        return r == null ? null : r.getReviewDate();
    }

    /** 菜单数量：主持人范围内最近一次还没完成的份数；其他人为 0 */
    public long pendingCount() {
        ReviewAccess.Viewer viewer = access.viewer();
        LocalDate latest = viewer.host() ? latestDate() : null;
        return latest == null ? 0 : reviewMapper.selectCount(viewer.apply(new LambdaQueryWrapper<DailyReviewDO>())
                .eq(DailyReviewDO::getReviewDate, latest).eq(DailyReviewDO::getStatus, ReviewConstants.STATUS_PENDING)
                .isNull(DailyReviewDO::getDeletedAt));
    }

    /** 每份复盘还要处理几条 */
    public Map<Long, Integer> needs(List<DailyReviewDO> reviews) {
        if (reviews.isEmpty()) {
            return Map.of();
        }
        List<ReviewItemDO> items = itemsOf(reviews.stream().map(DailyReviewDO::getId).toList());
        Map<Long, ReviewPlanDO> plans = checkedPlans(items);
        Map<Long, Integer> out = new HashMap<>();
        for (ReviewItemDO i : items) {
            if (ReviewNeeds.need(i, json.evidence(i.getEvidence()), plans.get(i.getPlanId()))) {
                out.merge(i.getReviewId(), 1, Integer::sum);
            }
        }
        return out;
    }

    private List<ReviewItemDO> itemsOf(List<Long> reviewIds) {
        return itemMapper.selectList(new LambdaQueryWrapper<ReviewItemDO>().in(ReviewItemDO::getReviewId, reviewIds)
                .isNull(ReviewItemDO::getDeletedAt));
    }

    private Map<Long, ReviewPlanDO> checkedPlans(List<ReviewItemDO> items) {
        List<Long> ids = items.stream().map(ReviewItemDO::getPlanId).filter(i -> i > 0).distinct().toList();
        return ids.isEmpty() ? Map.of() : planMapper.selectBatchIds(ids).stream()
                .collect(Collectors.toMap(ReviewPlanDO::getId, Function.identity()));
    }

    /** 当天小结：参加复盘的人全部完成后才显示，不含单独看的人 */
    private List<ReviewDayVO.Summary> summary(List<DailyReviewDO> reviews, Map<Long, String> names) {
        if (reviews.isEmpty() || reviews.stream().anyMatch(r -> r.getStatus() != ReviewConstants.STATUS_DONE)) {
            return null;
        }
        List<Long> ids = reviews.stream().map(DailyReviewDO::getId).toList();
        Map<Long, List<ReviewItemDO>> items = itemsOf(ids).stream().collect(Collectors.groupingBy(ReviewItemDO::getReviewId));
        Map<Long, Long> plans = planMapper.selectList(new LambdaQueryWrapper<ReviewPlanDO>().in(ReviewPlanDO::getReviewId, ids)
                        .eq(ReviewPlanDO::getKind, ReviewConstants.KIND_PLAN)
                        .isNull(ReviewPlanDO::getDeletedAt))
                .stream().collect(Collectors.groupingBy(ReviewPlanDO::getReviewId, Collectors.counting()));
        List<ReviewDayVO.Summary> out = new ArrayList<>();
        for (DailyReviewDO r : reviews) {
            ReviewStats s = json.stats(r.getStats());
            List<ItemEvidence.Commitment> c = items.getOrDefault(r.getId(), List.of()).stream()
                    .filter(i -> i.getStep() == ReviewConstants.STEP_COMMITMENT)
                    .map(i -> json.evidence(i.getEvidence()).getCommitment()).toList();
            out.add(new ReviewDayVO.Summary(r.getOwnerId(), names.getOrDefault(r.getOwnerId(), "—"),
                    (int) c.stream().filter(x -> ReviewConstants.RESULT_DONE.equals(x.getResult())).count(), c.size(),
                    s.getResults().getOrders().getCount(), s.getNewcomers().getRegistered(),
                    plans.getOrDefault(r.getId(), 0L).intValue()));
        }
        return out;
    }

    // ---------------------------------------------------------------- 一份复盘

    public DailyReviewVO detail(Long id) {
        ReviewAccess.Viewer viewer = access.viewer();
        DailyReviewDO r = access.require(id, viewer);
        boolean pending = r.getStatus() == ReviewConstants.STATUS_PENDING;
        boolean hidden = !viewer.host() && pending;
        List<ReviewItemDO> items = generator.items(id);
        ReviewStats stats = json.stats(r.getStats());
        Map<Long, ChatReviewDO> coached = coached(items);
        Set<Long> all = Set.copyOf(coached.keySet());
        if (!viewer.host()) {
            // 点评只给负责人的，接口也不返回；能不能看在保存聊天时定下，之后改设置不影响
            coached.values().removeIf(c -> c.getVisible() != 1);
            items = items.stream().filter(i -> !all.contains(i.getId()) || coached.containsKey(i.getId())).toList();
        }
        boolean chatsToHost = !viewer.host() && stats.isFocus() && coached.isEmpty()
                && (!all.isEmpty() || !salesDay.reviewToSales());
        List<ReviewPlanDO> plans = hidden ? List.of() : plans(id);
        Set<Long> planned = plans.stream().map(ReviewPlanDO::getItemId).collect(Collectors.toSet());
        Set<Long> plannedCustomers = plans.stream().flatMap(p -> json.readIds(p.getCustomerIds()).stream()).collect(Collectors.toSet());
        Map<Long, ReviewPlanDO> checked = checkedPlans(items);
        List<Long> people = new ArrayList<>(items.stream().map(ReviewItemDO::getDecidedBy).toList());
        people.add(r.getOwnerId());
        people.add(r.getCompletedBy());
        Map<Long, String> names = settings.names(people);
        boolean editable = viewer.host() && pending;

        DailyReviewVO vo = new DailyReviewVO();
        vo.setId(id);
        vo.setOwnerId(r.getOwnerId());
        vo.setOwnerName(names.getOrDefault(r.getOwnerId(), "—"));
        vo.setReviewDate(r.getReviewDate());
        vo.setMode(r.getMode());
        vo.setPeriodStart(r.getPeriodStart());
        vo.setPeriodEnd(r.getPeriodEnd());
        vo.setStatus(r.getStatus());
        vo.setCompletedByName(names.get(r.getCompletedBy()));
        vo.setCompletedAt(r.getCompletedAt());
        vo.setConclusion(r.getConclusion().isEmpty() ? r.getRuleConclusion() : r.getConclusion());
        vo.setAiStatus(r.getAiStatus());
        vo.setStats(stats);
        vo.setFocus(stats.isFocus());
        vo.setChatsToHost(chatsToHost);
        vo.setTalks(stats.isFocus() ? talks.of(r, items, viewer.host()) : List.of());
        vo.setWishes(pending ? wishes(id).stream().map(this::plan).toList() : List.of());
        vo.setCanWish(pending && r.getOwnerId().equals(viewer.selfId()) && salesDay.on(r.getOwnerId()) && !hasLater(r));
        vo.setPlansHidden(hidden);
        vo.setEditable(editable);
        vo.setCanReopen(viewer.host() && !pending && !hasLater(r));
        vo.setDefaultPlanDate(defaultPlanDate(r, settings.params()));
        Set<Long> invalidatable = editable && permissions.has("crm:opportunity:edit") ? invalidatable(items) : Set.of();
        boolean transfer = editable && permissions.has("partner:customer:transfer");
        vo.setItems(items.stream().map(i -> item(i, checked, names, planned, plannedCustomers, hidden, invalidatable, transfer)).toList());
        vo.setPlans(plans.stream().map(this::plan).toList());
        Set<Long> ids = new HashSet<>();
        vo.getItems().forEach(i -> {
            ids.add(i.getCustomerId());
            ids.addAll(Objects.requireNonNullElse(i.getEvidence().getCustomerIds(), List.of()));
            if (i.getEvidence().getCommitment() != null) {
                ids.addAll(i.getEvidence().getCommitment().getCustomerIds());
            }
        });
        vo.getItems().forEach(i -> {
            ChatReviewDO c = coached.get(i.getId());
            if (c != null) {
                i.getEvidence().getChat().setObjection(c.getObjection().isEmpty() ? null : c.getObjection());
            }
        });
        vo.getPlans().forEach(p -> ids.addAll(p.getCustomerIds()));
        vo.getWishes().forEach(p -> ids.addAll(p.getCustomerIds()));
        vo.getTalks().forEach(t -> ids.addAll(t.customerIds()));
        ReviewStats.Results res = vo.getStats().getResults();
        for (ReviewStats.Group g : List.of(res.getOrders(), res.getReceipts(), res.getPis())) {
            g.getDocs().forEach(d -> ids.add(d.customerId()));
        }
        vo.setCustomers(customers(ids));
        return vo;
    }

    public boolean hasLater(DailyReviewDO r) {
        return reviewMapper.selectCount(new LambdaQueryWrapper<DailyReviewDO>().eq(DailyReviewDO::getOwnerId, r.getOwnerId())
                .gt(DailyReviewDO::getReviewDate, r.getReviewDate()).isNull(DailyReviewDO::getDeletedAt)) > 0;
    }

    /** 默认下一个复盘日；补完成时那天已经过了的，改到现在能安排的最早一天 */
    public static LocalDate defaultPlanDate(DailyReviewDO r, ReviewParams params) {
        LocalDate next = params.nextReviewDay(r.getReviewDate());
        LocalDate earliest = params.earliestPlanDate(LocalDateTime.now());
        return next.isBefore(earliest) ? earliest : next;
    }

    public List<ReviewPlanDO> plans(Long reviewId) {
        return planMapper.selectList(new LambdaQueryWrapper<ReviewPlanDO>().eq(ReviewPlanDO::getReviewId, reviewId)
                .eq(ReviewPlanDO::getKind, ReviewConstants.KIND_PLAN)
                .isNull(ReviewPlanDO::getDeletedAt).orderByAsc(ReviewPlanDO::getId));
    }

    private List<ReviewPlanDO> wishes(Long reviewId) {
        return planMapper.selectList(new LambdaQueryWrapper<ReviewPlanDO>().eq(ReviewPlanDO::getReviewId, reviewId)
                .eq(ReviewPlanDO::getKind, ReviewConstants.KIND_WISH).eq(ReviewPlanDO::getStatus, ReviewConstants.PLAN_DRAFT)
                .isNull(ReviewPlanDO::getDeletedAt).orderByAsc(ReviewPlanDO::getId));
    }

    /** 来自聊完时点评的条目 → 那次点评 */
    private Map<Long, ChatReviewDO> coached(List<ReviewItemDO> items) {
        Map<Long, Long> uploads = new HashMap<>();
        items.stream().filter(i -> ReviewConstants.REASON_CHAT_REVIEW.equals(i.getReasonCode())).forEach(i -> {
            Long upload = json.evidence(i.getEvidence()).getChat().getUploadId();
            if (upload != null) {
                uploads.put(i.getId(), upload);
            }
        });
        if (uploads.isEmpty()) {
            return Map.of();
        }
        // 上传撤销后点评已软删除，条目仍按当时定下的可见范围
        Map<Long, ChatReviewDO> byUpload = chatReviewMapper.selectList(new LambdaQueryWrapper<ChatReviewDO>()
                .in(ChatReviewDO::getUploadId, uploads.values())).stream()
                .collect(Collectors.toMap(ChatReviewDO::getUploadId, Function.identity()));
        return uploads.entrySet().stream().collect(Collectors.toMap(Map.Entry::getKey, e -> byUpload.get(e.getValue())));
    }

    /** 还在 S1、S2 的商机才能判无效，与商机管理同一规则 */
    private Set<Long> invalidatable(List<ReviewItemDO> items) {
        List<Long> ids = items.stream().map(ReviewItemDO::getOpportunityId).filter(i -> i > 0).distinct().toList();
        if (ids.isEmpty()) {
            return Set.of();
        }
        OpportunityStageRules.Stages stages = stageRules.load();
        return opportunityMapper.selectList(new LambdaQueryWrapper<OpportunityDO>()
                        .select(OpportunityDO::getId, OpportunityDO::getStageCode).in(OpportunityDO::getId, ids)
                        .isNull(OpportunityDO::getDeletedAt))
                .stream().filter(o -> stages.isActive(o.getStageCode()) && !stages.countsAsValid(o.getStageCode()))
                .map(OpportunityDO::getId).collect(Collectors.toSet());
    }

    private DailyReviewVO.Item item(ReviewItemDO i, Map<Long, ReviewPlanDO> checked, Map<Long, String> names, Set<Long> planned,
                                    Set<Long> plannedCustomers, boolean hidden, Set<Long> invalidatable, boolean transfer) {
        ItemEvidence e = json.evidence(i.getEvidence());
        DailyReviewVO.Item vo = new DailyReviewVO.Item();
        vo.setId(i.getId());
        vo.setStep(i.getStep());
        vo.setReason(i.getReasonCode());
        vo.setCustomerId(i.getCustomerId());
        vo.setOpportunityId(i.getOpportunityId());
        vo.setCurrencyCode(i.getCurrencyCode());
        vo.setAmount(i.getAmount());
        vo.setAmountCny(i.getAmountCny());
        vo.setEvidence(e);
        vo.setResolved(i.getResolved() == 1);
        vo.setSuggestType(i.getSuggestType());
        vo.setSuggestText(i.getSuggestText());
        vo.setDecision("");
        // 业务员在完成前看到的是没有决定的原始条目
        vo.setNeed(hidden ? i.getResolved() == 0 && !ReviewConstants.REASON_CHAT_REVIEW.equals(i.getReasonCode())
                && (e.getCommitment() == null || !e.getCommitment().isDaily() && !ReviewConstants.RESULT_DONE.equals(e.getCommitment().getResult()))
                : ReviewNeeds.need(i, e, checked.get(i.getPlanId())));
        if (!hidden) {
            vo.setPlanned(planned.contains(i.getId()) || i.getStep() != ReviewConstants.STEP_COMMITMENT
                    && i.getCustomerId() > 0 && plannedCustomers.contains(i.getCustomerId()));
            vo.setDecision(i.getDecision());
            vo.setDecisionNote(i.getDecisionNote());
            vo.setDecidedByName(names.get(i.getDecidedBy()));
            vo.setDecidedAt(i.getDecidedAt());
        }
        vo.setCanInvalidate(vo.isNeed() && invalidatable.contains(i.getOpportunityId()));
        vo.setCanTransfer(transfer && vo.isNeed() && i.getCustomerId() > 0 && i.getStep() != ReviewConstants.STEP_COMMITMENT);
        return vo;
    }

    private DailyReviewVO.Plan plan(ReviewPlanDO p) {
        DailyReviewVO.Plan vo = new DailyReviewVO.Plan();
        vo.setId(p.getId());
        vo.setType(p.getType());
        vo.setTypeName(ReviewConstants.TYPE_NAMES.get(p.getType()));
        vo.setContent(p.getContent());
        vo.setCustomerIds(json.readIds(p.getCustomerIds()));
        vo.setPlanDate(p.getPlanDate());
        vo.setStatus(p.getStatus());
        vo.setDayNo(p.getDayNo());
        vo.setItemId(p.getItemId());
        vo.setDraft(p.getStatus() == ReviewConstants.PLAN_DRAFT);
        return vo;
    }

    public Map<Long, DailyReviewVO.Customer> customers(Collection<Long> ids) {
        List<Long> keys = ids.stream().filter(i -> i != null && i > 0).distinct().sorted(Comparator.naturalOrder()).toList();
        return keys.isEmpty() ? Map.of() : customerMapper.selectList(new LambdaQueryWrapper<CustomerDO>()
                        .select(CustomerDO::getId, CustomerDO::getName, CustomerDO::getCountry).in(CustomerDO::getId, keys)).stream()
                .collect(Collectors.toMap(CustomerDO::getId, c -> new DailyReviewVO.Customer(c.getId(), c.getName(), c.getCountry())));
    }
}
