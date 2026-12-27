package com.zhul.erp.modules.crm.review.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.modules.crm.followup.entity.FollowupItemDO;
import com.zhul.erp.modules.crm.followup.repository.FollowupItemMapper;
import com.zhul.erp.modules.crm.review.constants.ReviewConstants;
import com.zhul.erp.modules.crm.review.dto.ItemEvidence;
import com.zhul.erp.modules.crm.review.dto.ReviewRequests;
import com.zhul.erp.modules.crm.review.entity.DailyReviewDO;
import com.zhul.erp.modules.crm.review.entity.ReviewMemberDO;
import com.zhul.erp.modules.crm.review.entity.ReviewPlanDO;
import com.zhul.erp.modules.crm.review.repository.DailyReviewMapper;
import com.zhul.erp.modules.crm.review.repository.ReviewMemberMapper;
import com.zhul.erp.modules.crm.review.repository.ReviewPlanMapper;
import com.zhul.erp.modules.crm.review.support.ReviewDraft;
import com.zhul.erp.modules.crm.review.support.ReviewJson;
import com.zhul.erp.modules.crm.review.support.ReviewParams;
import com.zhul.erp.modules.crm.review.support.ReviewRules;
import com.zhul.erp.modules.inquiry.support.CurrentUserResolver;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 今天重点（spec crm/sales-day，design D2、D3）：没做完的合计不超过 3 位，依次为负责人定的计划、自己提的明天想跟、系统挑选。
 * 一人一天只生成一次：先把这位参加人员的「生成日期」改为今天，改到的那次才生成；并发的另一次等它提交后改不到，直接返回。
 */
@Service
@RequiredArgsConstructor
public class FocusService {

    private final ReviewMemberMapper memberMapper;
    private final ReviewPlanMapper planMapper;
    private final DailyReviewMapper reviewMapper;
    private final FollowupItemMapper followupMapper;
    private final ReviewContentBuilder builder;
    private final ReviewSettingService settings;
    private final ReviewJson json;
    private final CurrentUserResolver currentUser;

    /** 现在该不该有今天重点：复盘日、还没到截止时间；early 为提前打开页面，不等 8:00 */
    public static boolean due(ReviewParams params, LocalDateTime now, boolean early) {
        LocalDate today = now.toLocalDate();
        return params.isReviewDay(today) && now.isBefore(params.cutoffAt(today))
                && (early || !now.toLocalTime().isBefore(ReviewConstants.FOCUS_AT));
    }

    /** 每人一个事务；今天已经生成过的直接返回 false */
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public boolean generate(ReviewMemberDO m, LocalDateTime now, ReviewParams params) {
        LocalDate today = now.toLocalDate();
        int claimed = memberMapper.update(null, new LambdaUpdateWrapper<ReviewMemberDO>().eq(ReviewMemberDO::getId, m.getId())
                .eq(ReviewMemberDO::getFocusOn, 1).isNull(ReviewMemberDO::getDeletedAt)
                .and(w -> w.isNull(ReviewMemberDO::getFocusDate).or().lt(ReviewMemberDO::getFocusDate, today))
                .set(ReviewMemberDO::getFocusDate, today).set(ReviewMemberDO::getUpdateTime, now));
        if (claimed == 0) {
            return false;
        }
        Long owner = m.getUserId();
        List<ReviewPlanDO> plans = open(owner, today);
        Set<Long> taken = new HashSet<>(customers(plans));
        int room = ReviewConstants.FOCUS_MAX - size(plans);
        for (ReviewPlanDO w : wishes(owner, today)) {
            Long c = json.readIds(w.getCustomerIds()).get(0);
            if (room <= 0 || !taken.add(c)) {
                end(w.getId(), ReviewConstants.PLAN_CANCELLED);
                continue;
            }
            w.setStatus(ReviewConstants.PLAN_ACTIVE);
            w.setPlanDate(today);
            w.setEffectiveAt(now);
            planMapper.updateById(w);
            room--;
        }
        if (room > 0) {
            pick(m, now, params, taken, room);
        }
        return true;
    }

    private void pick(ReviewMemberDO m, LocalDateTime now, ReviewParams params, Set<Long> taken, int room) {
        List<ReviewDraft> ready = builder.candidates(m.getUserId(), now, params, m.getFocusSince()).stream()
                .filter(d -> d.getSuggestType() > 0 && d.getCustomerId() > 0 && !taken.contains(d.getCustomerId()))
                .filter(d -> !urged(d, params))
                .sorted(Comparator.comparing((ReviewDraft d) -> ReviewConstants.DRAFT_ORDER.indexOf(d.getReason()))
                        .thenComparing(d -> ReviewRules.cny(d.getMain()), Comparator.reverseOrder())
                        .thenComparing(ReviewDraft::getCustomerId)).toList();
        if (ready.isEmpty()) {
            return;
        }
        Set<Long> ids = ready.stream().map(ReviewDraft::getCustomerId).collect(Collectors.toSet());
        Set<Long> skipped = nurturing(ids);
        skipped.addAll(later(m.getUserId(), now.toLocalDate()));
        ready.stream().filter(d -> !skipped.contains(d.getCustomerId())).limit(room).forEach(d -> {
            ReviewPlanDO p = new ReviewPlanDO();
            p.setTenantId(m.getTenantId());
            p.setReviewId(0L);
            p.setKind(ReviewConstants.KIND_PICK);
            p.setSource(ReviewConstants.SOURCE_SYSTEM);
            p.setExecutorId(m.getUserId());
            p.setType(d.getSuggestType());
            p.setContent(d.getSuggestText());
            p.setCustomerIds(json.ids(List.of(d.getCustomerId())));
            p.setDetail(json.write(d.getEvidence()));
            p.setPlanDate(now.toLocalDate());
            p.setStatus(ReviewConstants.PLAN_ACTIVE);
            p.setEffectiveAt(now);
            p.setDayNo(1);
            planMapper.insert(p);
        });
    }

    /** PI 过了预计付款日，但在设置的天数内已有凭据：不每天重复催同一位 */
    private static boolean urged(ReviewDraft d, ReviewParams params) {
        return ReviewConstants.REASON_PI_OVERDUE.equals(d.getReason()) && d.getEvidence().getDocs().stream()
                .filter(x -> x.getOverdueDays() != null).map(ItemEvidence.Doc::getIdleDays)
                .allMatch(idle -> idle != null && idle < params.piIdleDays());
    }

    /** 培育中：客户名下没有关闭的商机成交跟进对象里有转了培育的 */
    private Set<Long> nurturing(Collection<Long> customers) {
        return followupMapper.selectList(new LambdaQueryWrapper<FollowupItemDO>().select(FollowupItemDO::getCustomerId)
                        .in(FollowupItemDO::getCustomerId, customers).isNotNull(FollowupItemDO::getNurtureUntil)
                        .isNull(FollowupItemDO::getClosedAt).isNull(FollowupItemDO::getDeletedAt))
                .stream().map(FollowupItemDO::getCustomerId).collect(Collectors.toCollection(HashSet::new));
    }

    /** 客户约了别的时间，还没到那天 */
    private Set<Long> later(Long owner, LocalDate today) {
        return new HashSet<>(customers(planMapper.selectList(new LambdaQueryWrapper<ReviewPlanDO>()
                .eq(ReviewPlanDO::getExecutorId, owner).eq(ReviewPlanDO::getSkipReason, ReviewConstants.SKIP_LATER)
                .gt(ReviewPlanDO::getSkipUntil, today).isNull(ReviewPlanDO::getDeletedAt))));
    }

    /** 上一份复盘没有完成时，自己提的明天想跟 */
    private List<ReviewPlanDO> wishes(Long owner, LocalDate today) {
        List<ReviewPlanDO> rows = planMapper.selectList(new LambdaQueryWrapper<ReviewPlanDO>()
                .eq(ReviewPlanDO::getExecutorId, owner).eq(ReviewPlanDO::getKind, ReviewConstants.KIND_WISH)
                .eq(ReviewPlanDO::getStatus, ReviewConstants.PLAN_DRAFT).isNull(ReviewPlanDO::getDeletedAt)
                .orderByAsc(ReviewPlanDO::getId));
        if (rows.isEmpty()) {
            return rows;
        }
        DailyReviewDO last = reviewMapper.selectOne(new LambdaQueryWrapper<DailyReviewDO>().eq(DailyReviewDO::getOwnerId, owner)
                .lt(DailyReviewDO::getReviewDate, today).isNull(DailyReviewDO::getDeletedAt)
                .orderByDesc(DailyReviewDO::getReviewDate).last("LIMIT 1"));
        return rows.stream().filter(w -> {
            boolean valid = last != null && w.getReviewId().equals(last.getId()) && last.getStatus() == ReviewConstants.STATUS_PENDING;
            if (!valid) {
                end(w.getId(), ReviewConstants.PLAN_CANCELLED);
            }
            return valid;
        }).toList();
    }

    /** 今天没做完的重点：负责人定的（含顺延、逾期的）和今天系统挑、自己提的 */
    private List<ReviewPlanDO> open(Long owner, LocalDate today) {
        return planMapper.selectList(new LambdaQueryWrapper<ReviewPlanDO>().eq(ReviewPlanDO::getExecutorId, owner)
                .in(ReviewPlanDO::getStatus, ReviewConstants.PLAN_OPEN).isNull(ReviewPlanDO::getDeletedAt)
                .and(w -> w.nested(a -> a.eq(ReviewPlanDO::getKind, ReviewConstants.KIND_PLAN).le(ReviewPlanDO::getPlanDate, today))
                        .or(b -> b.in(ReviewPlanDO::getKind, ReviewConstants.KINDS_DAILY).eq(ReviewPlanDO::getPlanDate, today)))
                .orderByAsc(ReviewPlanDO::getId));
    }

    private List<Long> customers(List<ReviewPlanDO> plans) {
        return plans.stream().flatMap(p -> json.readIds(p.getCustomerIds()).stream()).distinct().toList();
    }

    /** 没有客户的「其他」计划算 1 位 */
    private int size(List<ReviewPlanDO> plans) {
        return customers(plans).size() + (int) plans.stream().filter(p -> json.readIds(p.getCustomerIds()).isEmpty()).count();
    }

    private void end(Long id, int status) {
        planMapper.update(null, new LambdaUpdateWrapper<ReviewPlanDO>().eq(ReviewPlanDO::getId, id)
                .set(ReviewPlanDO::getStatus, status).set(ReviewPlanDO::getUpdateTime, LocalDateTime.now()));
    }

    /**
     * 负责人当天补完成复盘后调用，与计划生效同一事务：负责人定了同一位客户的，系统挑的、自己提的都直接让出；
     * 仍超过 3 位时从最后一位起让出，先系统挑的、后自己提的。做完的不动，选了「今天不联系」的在同类里最后才让
     */
    public void giveWay(Long owner) {
        ReviewMemberDO m = memberMapper.selectOne(new LambdaQueryWrapper<ReviewMemberDO>().eq(ReviewMemberDO::getUserId, owner)
                .eq(ReviewMemberDO::getFocusOn, 1).isNull(ReviewMemberDO::getDeletedAt).last("LIMIT 1 FOR UPDATE"));
        LocalDate today = LocalDate.now();
        if (m == null || !today.equals(m.getFocusDate())) {
            return;
        }
        List<ReviewPlanDO> left = new ArrayList<>(open(owner, today));
        Set<Long> planned = new HashSet<>(customers(left.stream().filter(p -> p.getKind() == ReviewConstants.KIND_PLAN).toList()));
        List<ReviewPlanDO> daily = left.stream().filter(p -> p.getKind() != ReviewConstants.KIND_PLAN)
                .sorted(Comparator.comparing((ReviewPlanDO p) -> p.getKind() != ReviewConstants.KIND_PICK)
                        .thenComparing(p -> p.getSkipReason() > 0).thenComparing(ReviewPlanDO::getId, Comparator.reverseOrder()))
                .toList();
        for (ReviewPlanDO p : daily) {
            if (size(left) > ReviewConstants.FOCUS_MAX || planned.contains(json.readIds(p.getCustomerIds()).get(0))) {
                left.remove(p);
                end(p.getId(), ReviewConstants.PLAN_CANCELLED);
            }
        }
    }

    // ---------------------------------------------------------------- 本人的操作

    /** 今天不联系：算没做，不换成另一位客户（spec「当天没联系」）；reason 为空时撤回 */
    @Transactional(rollbackFor = Exception.class)
    public void skip(Long planId, ReviewRequests.Skip req) {
        ReviewPlanDO p = planMapper.selectOne(new LambdaQueryWrapper<ReviewPlanDO>().eq(ReviewPlanDO::getId, planId)
                .isNull(ReviewPlanDO::getDeletedAt).last("FOR UPDATE"));
        LocalDate today = LocalDate.now();
        if (p == null || !Objects.equals(p.getExecutorId(), currentUser.resolve()) || !ReviewConstants.KINDS_CHECKED.contains(p.getKind())
                || p.getStatus() == ReviewConstants.PLAN_DRAFT || p.getPlanDate().isAfter(today)) {
            throw new BizException("这件安排不存在");
        }
        if (!ReviewConstants.PLAN_OPEN.contains(p.getStatus())) {
            throw new BizException(p.getStatus() == ReviewConstants.PLAN_DONE ? "这位客户已经做了" : "这件安排已经结束");
        }
        String note = req == null || req.note() == null ? "" : req.note().trim();
        LocalDate until = req != null && req.reason() == ReviewConstants.SKIP_LATER ? req.until() : null;
        if (req != null && req.reason() == ReviewConstants.SKIP_LATER && (until == null || !until.isAfter(today))) {
            throw new BizException("请选择客户约的日期，要晚于今天");
        }
        if (req != null && req.reason() == ReviewConstants.SKIP_OTHER && note.isEmpty()) {
            throw new BizException("请写一句原因");
        }
        planMapper.update(null, new LambdaUpdateWrapper<ReviewPlanDO>().eq(ReviewPlanDO::getId, planId)
                .set(ReviewPlanDO::getSkipReason, req == null ? 0 : req.reason()).set(ReviewPlanDO::getSkipNote, note)
                .set(ReviewPlanDO::getSkipUntil, until).set(ReviewPlanDO::getUpdateTime, LocalDateTime.now()));
    }

    /** 参加人员；没有打开今天重点时为 null */
    public ReviewMemberDO member(Long userId) {
        return settings.members().stream().filter(m -> m.getUserId().equals(userId) && m.getFocusOn() == 1).findFirst().orElse(null);
    }
}
