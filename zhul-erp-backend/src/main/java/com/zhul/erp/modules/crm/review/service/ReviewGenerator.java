package com.zhul.erp.modules.crm.review.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.crm.review.constants.ReviewConstants;
import com.zhul.erp.modules.crm.review.dto.ItemEvidence;
import com.zhul.erp.modules.crm.review.dto.ReviewRows;
import com.zhul.erp.modules.crm.review.dto.ReviewStats;
import com.zhul.erp.modules.crm.review.entity.DailyReviewDO;
import com.zhul.erp.modules.crm.review.entity.ReviewItemDO;
import com.zhul.erp.modules.crm.review.entity.ReviewMemberDO;
import com.zhul.erp.modules.crm.review.entity.ReviewPlanDO;
import com.zhul.erp.modules.crm.review.repository.DailyReviewMapper;
import com.zhul.erp.modules.crm.review.repository.ReviewItemMapper;
import com.zhul.erp.modules.crm.review.repository.ReviewPlanMapper;
import com.zhul.erp.modules.crm.review.support.ReviewDraft;
import com.zhul.erp.modules.crm.review.support.ReviewJson;
import com.zhul.erp.modules.crm.review.support.ReviewParams;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/** 生成与更新一份复盘：保存当时的统计和条目（design D1），每人一份一个事务（design D8） */
@Service
@RequiredArgsConstructor
public class ReviewGenerator {

    private final DailyReviewMapper reviewMapper;
    private final ReviewItemMapper itemMapper;
    private final ReviewPlanMapper planMapper;
    private final ReviewContentBuilder builder;
    private final PlanJudge judge;
    private final ReviewJson json;

    /** 生成一份；当天已有时由唯一索引拦下，抛 DuplicateKeyException */
    @Transactional(rollbackFor = Exception.class)
    public DailyReviewDO generate(ReviewMemberDO member, LocalDate date, ReviewParams params) {
        LocalDateTime end = params.cutoffAt(date);
        DailyReviewDO previous = previous(member.getUserId(), date);
        // 停机没生成的那天、休息日都并入这一份；第一份和中途重新加入的从当天 0 点开始
        boolean continues = previous != null && !previous.getReviewDate().isBefore(member.getJoinedAt().toLocalDate());
        DailyReviewDO r = new DailyReviewDO();
        r.setTenantId(TenantContext.getTenantId());
        r.setOwnerId(member.getUserId());
        r.setReviewDate(date);
        r.setMode(member.getMode());
        r.setPeriodStart(continues ? previous.getPeriodEnd() : date.atStartOfDay());
        r.setPeriodEnd(end);
        r.setChatUntil(LocalDateTime.now().isAfter(end) ? end : LocalDateTime.now());
        r.setStatus(ReviewConstants.STATUS_PENDING);
        r.setAiStatus(ReviewConstants.AI_NONE);
        r.setVersion(0);
        r.setRuleConclusion("");
        r.setConclusion("");
        reviewMapper.insert(r);
        fill(r, params);
        drafts(r, params);
        return r;
    }

    /** 「更新」：重读截止前的数据和之后补传的聊天；决定和计划不动，已解决的只标记 */
    @Transactional(rollbackFor = Exception.class)
    public void refresh(DailyReviewDO r, ReviewParams params) {
        r.setChatUntil(LocalDateTime.now());
        fill(r, params);
    }

    public DailyReviewDO previous(Long owner, LocalDate date) {
        return reviewMapper.selectOne(new LambdaQueryWrapper<DailyReviewDO>().eq(DailyReviewDO::getOwnerId, owner)
                .lt(DailyReviewDO::getReviewDate, date).isNull(DailyReviewDO::getDeletedAt)
                .orderByDesc(DailyReviewDO::getReviewDate).last("LIMIT 1"));
    }

    /** 这份复盘从什么时候起的聊天算新聊天：接着上一份读到的位置，免得「更新」读过的第二天又点评一次 */
    public LocalDateTime chatFrom(DailyReviewDO r) {
        DailyReviewDO p = previous(r.getOwnerId(), r.getReviewDate());
        return p != null && p.getPeriodEnd().equals(r.getPeriodStart()) ? p.getChatUntil() : r.getPeriodStart();
    }

    private void fill(DailyReviewDO r, ReviewParams params) {
        ReviewContentBuilder.Content content = builder.build(r, params, chatFrom(r));
        ReviewStats stats = content.stats();
        Map<String, ReviewItemDO> existing = items(r.getId()).stream()
                .collect(Collectors.toMap(ReviewItemDO::getItemKey, Function.identity(), (a, b) -> a));
        Set<String> seen = new HashSet<>();
        List<ItemEvidence.Commitment> commitments = commitments(r, existing, seen);
        stats.getCommitment().setTotal(commitments.size());
        int sort = 0;
        for (ReviewDraft d : content.items()) {
            seen.add(d.getKey());
            save(r, d, existing.get(d.getKey()), sort++);
        }
        // 点评由 AI 结果维护，不在这里判断
        existing.forEach((key, item) -> {
            if (!seen.contains(key) && !ReviewConstants.REASON_CHAT_REVIEW.equals(item.getReasonCode()) && item.getResolved() == 0) {
                item.setResolved(1);
                itemMapper.updateById(item);
            }
        });
        r.setStats(json.write(stats));
        r.setRuleConclusion(ReviewContentBuilder.conclusion(stats, content.items(),
                commitments.stream().filter(c -> ReviewConstants.RESULT_UNDONE.equals(c.getResult())).count(),
                commitments.stream().filter(c -> ReviewConstants.RESULT_PENDING.equals(c.getResult())).count()));
        r.setVersion(r.getVersion() + 1);
        reviewMapper.updateById(r);
    }

    public List<ReviewItemDO> items(Long reviewId) {
        return itemMapper.selectList(new LambdaQueryWrapper<ReviewItemDO>().eq(ReviewItemDO::getReviewId, reviewId)
                .isNull(ReviewItemDO::getDeletedAt).orderByAsc(ReviewItemDO::getStep).orderByAsc(ReviewItemDO::getResolved)
                .orderByAsc(ReviewItemDO::getSortNo).orderByAsc(ReviewItemDO::getId));
    }

    // ---------------------------------------------------------------- 检查承诺

    /** 已生效、到了日期、还没检查完的计划；没处理的下一份继续出现 */
    private List<ItemEvidence.Commitment> commitments(DailyReviewDO r, Map<String, ReviewItemDO> existing, Set<String> seen) {
        List<ReviewPlanDO> plans = planMapper.selectList(new LambdaQueryWrapper<ReviewPlanDO>()
                .eq(ReviewPlanDO::getExecutorId, r.getOwnerId())
                .eq(ReviewPlanDO::getKind, ReviewConstants.KIND_PLAN)
                .ne(ReviewPlanDO::getReviewId, r.getId())
                .le(ReviewPlanDO::getPlanDate, r.getReviewDate())
                .isNull(ReviewPlanDO::getDeletedAt)
                .and(w -> w.in(ReviewPlanDO::getStatus, ReviewConstants.PLAN_OPEN)
                        .or(x -> x.eq(ReviewPlanDO::getStatus, ReviewConstants.PLAN_DONE)
                                .in(ReviewPlanDO::getCheckedReviewId, 0L, r.getId())))
                .orderByAsc(ReviewPlanDO::getPlanDate).orderByAsc(ReviewPlanDO::getId));
        for (ReviewPlanDO p : plans) {
            String key = "P" + p.getId();
            seen.add(key);
            ReviewItemDO old = existing.get(key);
            if (old != null && !old.getDecision().isEmpty()) {
                continue;
            }
            judge.refresh(p, r.getPeriodEnd());
            planMapper.update(null, new LambdaUpdateWrapper<ReviewPlanDO>().eq(ReviewPlanDO::getId, p.getId())
                    .set(ReviewPlanDO::getCheckedReviewId, r.getId()).set(ReviewPlanDO::getUpdateTime, LocalDateTime.now()));
            ReviewDraft d = new ReviewDraft();
            d.setStep(ReviewConstants.STEP_COMMITMENT);
            d.setReason(ReviewConstants.REASON_COMMITMENT);
            d.setKey(key);
            d.setPlanId(p.getId());
            List<Long> customers = json.readIds(p.getCustomerIds());
            d.setCustomerId(customers.size() == 1 ? customers.get(0) : 0L);
            d.getEvidence().setCommitment(commitment(p, customers, r.getPeriodEnd()));
            save(r, d, old, p.getId().intValue());
        }
        // 顺延、取消过的不在上面的查询里，仍属于这份复盘
        existing.values().stream().filter(i -> i.getStep() == ReviewConstants.STEP_COMMITMENT).forEach(i -> seen.add(i.getItemKey()));
        return items(r.getId()).stream().filter(i -> i.getStep() == ReviewConstants.STEP_COMMITMENT)
                .map(i -> json.evidence(i.getEvidence()).getCommitment()).toList();
    }

    public ItemEvidence.Commitment commitment(ReviewPlanDO p, List<Long> customers, LocalDateTime until) {
        ItemEvidence.Commitment c = new ItemEvidence.Commitment();
        c.setType(p.getType());
        c.setContent(p.getContent());
        c.setCustomerIds(customers);
        c.setPlanDate(p.getPlanDate());
        c.setDayNo(p.getDayNo());
        boolean byUser = p.getJudgedBy() == ReviewConstants.JUDGED_USER;
        c.setJudgedByUser(byUser);
        boolean done = p.getStatus() == ReviewConstants.PLAN_DONE;
        if (p.getType() == ReviewConstants.TYPE_OTHER && !byUser) {
            // 系统不判断；业务员自己点了「做完了」只作参考
            c.setResult(ReviewConstants.RESULT_PENDING);
            c.setBasis(done ? p.getBasis() : "");
        } else {
            c.setResult(done ? ReviewConstants.RESULT_DONE : ReviewConstants.RESULT_UNDONE);
            c.setBasis(done ? p.getBasis() : byUser ? "" : judge.undoneHint(p, until));
        }
        return c;
    }

    // ---------------------------------------------------------------- 条目与草稿

    private void save(DailyReviewDO r, ReviewDraft d, ReviewItemDO old, int sort) {
        ReviewItemDO i = old == null ? new ReviewItemDO() : old;
        i.setStep(d.getStep());
        i.setReasonCode(d.getReason());
        i.setCustomerId(d.getCustomerId());
        i.setOpportunityId(d.getOpportunityId());
        i.setPlanId(d.getPlanId());
        ReviewRows.Doc m = d.getMain();
        i.setDocType(m == null ? "" : m.getType());
        i.setDocId(m == null ? 0L : m.getId());
        i.setCurrencyCode(m == null || m.getCurrencyCode() == null ? "" : m.getCurrencyCode());
        i.setAmount(m == null ? null : m.getAmount());
        i.setExchangeRate(m == null ? null : m.getExchangeRate());
        i.setAmountCny(m == null ? null : m.getAmountCny());
        i.setEvidence(json.write(d.getEvidence()));
        i.setSuggestType(d.getSuggestType());
        i.setSuggestText(d.getSuggestText());
        i.setSortNo(sort);
        i.setResolved(0);
        if (old != null) {
            itemMapper.updateById(i);
            return;
        }
        i.setTenantId(r.getTenantId());
        i.setReviewId(r.getId());
        i.setItemKey(d.getKey());
        i.setDecision("");
        i.setDecisionNote("");
        i.setDecidedBy(0L);
        itemMapper.insert(i);
    }

    /**
     * 生成时按条目的默认建议拟草稿，完成复盘前业务员看不到。上次没做和待确认的要先给顺延留位置：
     * 草稿与它们合计最多 3 件，同一位客户不再另拟一件
     */
    private void drafts(DailyReviewDO r, ReviewParams params) {
        LocalDate day = params.nextReviewDay(r.getReviewDate());
        List<ReviewItemDO> items = items(r.getId());
        List<ItemEvidence.Commitment> open = items.stream().filter(i -> i.getStep() == ReviewConstants.STEP_COMMITMENT)
                .map(i -> json.evidence(i.getEvidence()).getCommitment())
                .filter(c -> !ReviewConstants.RESULT_DONE.equals(c.getResult())).toList();
        Set<Long> promised = open.stream().flatMap(c -> c.getCustomerIds().stream()).collect(Collectors.toSet());
        items.stream().filter(i -> i.getSuggestType() > 0 && customersOf(i).stream().noneMatch(promised::contains))
                .sorted(Comparator.comparing((ReviewItemDO i) -> ReviewConstants.DRAFT_ORDER.indexOf(i.getReasonCode()))
                        .thenComparing(ReviewItemDO::getSortNo))
                .limit(Math.max(0, ReviewConstants.PLAN_MAX - open.size()))
                .forEach(i -> planMapper.insert(draftOf(r, i, day, 0)));
    }

    public ReviewPlanDO draftOf(DailyReviewDO r, ReviewItemDO i, LocalDate day, int edited) {
        ReviewPlanDO p = new ReviewPlanDO();
        p.setTenantId(r.getTenantId());
        p.setReviewId(r.getId());
        p.setKind(ReviewConstants.KIND_PLAN);
        p.setExecutorId(r.getOwnerId());
        p.setAssignedBy(0L);
        p.setType(i.getSuggestType());
        p.setContent(i.getSuggestText());
        p.setCustomerIds(json.ids(customersOf(i)));
        p.setItemId(i.getId());
        p.setPlanDate(day);
        p.setStatus(ReviewConstants.PLAN_DRAFT);
        p.setEdited(edited);
        p.setDayNo(1);
        return p;
    }

    public List<Long> customersOf(ReviewItemDO i) {
        return i.getCustomerId() > 0 ? List.of(i.getCustomerId())
                : ReviewConstants.REASON_CHAT_MISSING.equals(i.getReasonCode()) ? json.evidence(i.getEvidence()).getCustomerIds() : List.of();
    }
}
