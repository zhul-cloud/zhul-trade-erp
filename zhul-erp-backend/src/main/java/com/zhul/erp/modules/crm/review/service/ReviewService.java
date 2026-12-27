package com.zhul.erp.modules.crm.review.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.security.PermissionChecker;
import com.zhul.erp.modules.crm.constants.OpportunityConstants;
import com.zhul.erp.modules.crm.dto.CloseOpportunityRequest;
import com.zhul.erp.modules.crm.review.constants.ReviewConstants;
import com.zhul.erp.modules.crm.review.dto.DailyReviewVO;
import com.zhul.erp.modules.crm.review.dto.ItemEvidence;
import com.zhul.erp.modules.crm.review.dto.ReviewRequests;
import com.zhul.erp.modules.crm.review.entity.DailyReviewDO;
import com.zhul.erp.modules.crm.review.entity.ReviewItemDO;
import com.zhul.erp.modules.crm.review.entity.ReviewPlanDO;
import com.zhul.erp.modules.crm.review.repository.DailyReviewMapper;
import com.zhul.erp.modules.crm.review.repository.ReviewItemMapper;
import com.zhul.erp.modules.crm.review.repository.ReviewPlanMapper;
import com.zhul.erp.modules.crm.review.support.ReviewJson;
import com.zhul.erp.modules.crm.review.support.ReviewParams;
import com.zhul.erp.modules.crm.review.support.SalesDay;
import com.zhul.erp.modules.crm.service.OpportunityService;
import com.zhul.erp.modules.masterdata.dto.CustomerTransferRequest;
import com.zhul.erp.modules.masterdata.entity.CustomerDO;
import com.zhul.erp.modules.masterdata.repository.CustomerMapper;
import com.zhul.erp.modules.masterdata.service.CustomerService;
import com.zhul.erp.modules.system.service.LogService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * 主持人的操作：决定、明日计划、完成、重新打开、更新。每个操作一个事务，先锁住这份复盘再检查状态（design D8）；
 * 用读已提交，等锁的一方才看得到对方提交的结果；
 * 判无效、换人跟调用现有功能，和决定在同一事务，失败时整体回滚。
 */
@Service
@RequiredArgsConstructor
public class ReviewService {

    private static final Set<String> UNDOABLE = Set.of(ReviewConstants.DECISION_PLAN, ReviewConstants.DECISION_JOIN,
            ReviewConstants.DECISION_SKIP, ReviewConstants.DECISION_POSTPONE, ReviewConstants.DECISION_CANCEL,
            ReviewConstants.DECISION_RIGHT, ReviewConstants.DECISION_WRONG);

    private final DailyReviewMapper reviewMapper;
    private final ReviewItemMapper itemMapper;
    private final ReviewPlanMapper planMapper;
    private final ReviewAccess access;
    private final ReviewSettingService settings;
    private final ReviewQueryService queries;
    private final ReviewGenerator generator;
    private final ReviewNotices notices;
    private final ReviewJson json;
    private final OpportunityService opportunities;
    private final CustomerService customers;
    private final CustomerMapper customerMapper;
    private final PermissionChecker permissions;
    private final LogService logService;
    private final SalesDay salesDay;
    private final FocusService focus;

    // ---------------------------------------------------------------- 更新、完成、重新打开

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public void refresh(Long id) {
        generator.refresh(editable(id), settings.params());
    }

    /** 重试 AI 前的检查：完成后不再重试 */
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public void checkRetry(Long id) {
        if (editable(id).getAiStatus() == ReviewConstants.AI_RUNNING) {
            throw new BizException("AI 正在检查，请稍等");
        }
    }

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public void complete(Long id) {
        DailyReviewDO r = editable(id);
        Long me = me();
        LocalDateTime now = LocalDateTime.now();
        LocalDate earliest = settings.params().earliestPlanDate(now);
        int fresh = 0;
        for (ReviewPlanDO p : queries.plans(id)) {
            if (p.getStatus() != ReviewConstants.PLAN_DRAFT) {
                continue;
            }
            p.setStatus(ReviewConstants.PLAN_ACTIVE);
            p.setAssignedBy(me);
            p.setEffectiveAt(now);
            // 补完成时原来的日期可能已经过了
            if (p.getPlanDate().isBefore(earliest)) {
                p.setPlanDate(earliest);
            }
            planMapper.updateById(p);
            fresh++;
            if (p.getItemId() > 0) {
                ReviewItemDO i = itemMapper.selectById(p.getItemId());
                if (i.getDecision().isEmpty()) {
                    decide(i, ReviewConstants.DECISION_PLAN, "");
                }
            }
        }
        if (fresh > 0) {
            focus.giveWay(r.getOwnerId());
        }
        // 没有加入计划的「明天想跟」到此为止
        planMapper.update(null, plan(new LambdaUpdateWrapper<ReviewPlanDO>().eq(ReviewPlanDO::getReviewId, id)
                .eq(ReviewPlanDO::getKind, ReviewConstants.KIND_WISH).eq(ReviewPlanDO::getStatus, ReviewConstants.PLAN_DRAFT))
                .set(ReviewPlanDO::getStatus, ReviewConstants.PLAN_CANCELLED));
        r.setStatus(ReviewConstants.STATUS_DONE);
        r.setCompletedBy(me);
        r.setCompletedAt(now);
        r.setVersion(r.getVersion() + 1);
        reviewMapper.updateById(r);
        if (fresh > 0) {
            notices.planned(r, fresh);
        }
        logService.recordOperateLog(ReviewConstants.MENU, "完成复盘", null,
                Map.of("reviewId", id, "reviewDate", r.getReviewDate().toString(), "ownerId", r.getOwnerId(), "plans", fresh));
    }

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public void reopen(Long id) {
        DailyReviewDO r = locked(id);
        if (r.getStatus() != ReviewConstants.STATUS_DONE) {
            throw new BizException("这份复盘还没有完成，不需要重新打开");
        }
        if (queries.hasLater(r)) {
            throw new BizException("下一份复盘已经生成，不能重新打开");
        }
        r.setStatus(ReviewConstants.STATUS_PENDING);
        r.setCompletedBy(0L);
        r.setVersion(r.getVersion() + 1);
        reviewMapper.updateById(r);
        reviewMapper.update(null, new LambdaUpdateWrapper<DailyReviewDO>().eq(DailyReviewDO::getId, id)
                .set(DailyReviewDO::getCompletedAt, null));
        logService.recordOperateLog(ReviewConstants.MENU, "重新打开复盘", null,
                Map.of("reviewId", id, "reviewDate", r.getReviewDate().toString(), "ownerId", r.getOwnerId()));
    }

    // ---------------------------------------------------------------- 条目的决定

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public void decide(Long itemId, ReviewRequests.Decision req) {
        ReviewItemDO i = item(itemId);
        DailyReviewDO r = editable(i.getReviewId());
        i = item(itemId);
        String note = req.note() == null ? "" : req.note().trim();
        boolean chat = ReviewConstants.REASON_CHAT_REVIEW.equals(i.getReasonCode());
        boolean verdict = ReviewConstants.DECISION_RIGHT.equals(req.decision()) || ReviewConstants.DECISION_WRONG.equals(req.decision());
        if (chat != verdict) {
            throw new BizException("这个条目不能这样处理");
        }
        if (!i.getDecision().isEmpty() && !chat) {
            throw new BizException("这个条目已经处理过，请刷新后再看");
        }
        boolean commitment = i.getStep() == ReviewConstants.STEP_COMMITMENT;
        switch (req.decision()) {
            case ReviewConstants.DECISION_RIGHT, ReviewConstants.DECISION_WRONG -> { }
            case ReviewConstants.DECISION_POSTPONE, ReviewConstants.DECISION_CANCEL -> {
                require(commitment);
                settle(r, i, ReviewConstants.DECISION_POSTPONE.equals(req.decision()));
            }
            case ReviewConstants.DECISION_PLAN -> {
                require(!commitment && i.getSuggestType() > 0);
                // 系统拟的草稿已经在计划里时，只记下决定
                if (draftOf(i) == null) {
                    checkRoom(r.getId());
                    planMapper.insert(generator.draftOf(r, i, ReviewQueryService.defaultPlanDate(r, settings.params()), 1));
                }
            }
            case ReviewConstants.DECISION_JOIN -> {
                require(!commitment);
                dropDraft(i);
                join(r, i);
            }
            case ReviewConstants.DECISION_SKIP -> {
                require(!commitment);
                dropDraft(i);
            }
            case ReviewConstants.DECISION_INVALID -> {
                require(!commitment && i.getOpportunityId() > 0);
                invalidate(i, req.invalidReason(), note);
                dropDraft(i);
            }
            case ReviewConstants.DECISION_TRANSFER -> {
                require(!commitment && i.getCustomerId() > 0);
                note = transfer(i, req.ownerId(), note);
                dropDraft(i);
            }
            default -> throw new BizException("不支持的决定");
        }
        decide(i, req.decision(), note);
    }

    /** 撤销决定；判无效、换人跟已经改了业务数据，不能在这里撤销 */
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public void undo(Long itemId) {
        ReviewItemDO i = item(itemId);
        editable(i.getReviewId());
        i = item(itemId);
        String d = i.getDecision();
        if (d.isEmpty()) {
            return;
        }
        if (!UNDOABLE.contains(d)) {
            throw new BizException("判无效、换人跟不能撤销，请到商机或客户里改回");
        }
        switch (d) {
            case ReviewConstants.DECISION_PLAN -> dropDraft(i);
            case ReviewConstants.DECISION_JOIN -> planMapper.update(null, plan(new LambdaUpdateWrapper<ReviewPlanDO>()
                    .eq(ReviewPlanDO::getItemId, itemId).eq(ReviewPlanDO::getKind, ReviewConstants.KIND_JOIN)
                    .in(ReviewPlanDO::getStatus, ReviewConstants.PLAN_OPEN)).set(ReviewPlanDO::getStatus, ReviewConstants.PLAN_CANCELLED));
            case ReviewConstants.DECISION_POSTPONE, ReviewConstants.DECISION_CANCEL -> {
                planMapper.update(null, plan(new LambdaUpdateWrapper<ReviewPlanDO>()
                        .eq(ReviewPlanDO::getReviewId, i.getReviewId()).eq(ReviewPlanDO::getPostponedFrom, i.getPlanId())
                        .in(ReviewPlanDO::getStatus, ReviewConstants.PLAN_DRAFT, ReviewConstants.PLAN_ACTIVE))
                        .set(ReviewPlanDO::getDeletedAt, LocalDateTime.now()));
                ReviewPlanDO old = planMapper.selectById(i.getPlanId());
                planMapper.update(null, plan(byId(old.getId())).set(ReviewPlanDO::getStatus,
                        old.getJudgedBy() == ReviewConstants.JUDGED_USER ? ReviewConstants.PLAN_UNDONE
                                : old.getDoneAt() != null ? ReviewConstants.PLAN_DONE : ReviewConstants.PLAN_ACTIVE));
            }
            default -> { }
        }
        itemMapper.update(null, new LambdaUpdateWrapper<ReviewItemDO>().eq(ReviewItemDO::getId, itemId)
                .set(ReviewItemDO::getDecision, "").set(ReviewItemDO::getDecisionNote, "").set(ReviewItemDO::getDecidedBy, 0L)
                .set(ReviewItemDO::getDecidedAt, null).set(ReviewItemDO::getUpdateTime, LocalDateTime.now()));
    }

    /** 负责人判断承诺做了没有，可以改系统的判断；没做的再选顺延或取消 */
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public void judge(Long itemId, boolean done) {
        ReviewItemDO i = item(itemId);
        DailyReviewDO r = editable(i.getReviewId());
        i = item(itemId);
        require(i.getStep() == ReviewConstants.STEP_COMMITMENT);
        if (!i.getDecision().isEmpty()) {
            throw new BizException("已经选了顺延或取消，请先撤销");
        }
        ReviewPlanDO p = openCommitment(i);
        LocalDateTime now = LocalDateTime.now();
        p.setStatus(done ? ReviewConstants.PLAN_DONE : ReviewConstants.PLAN_UNDONE);
        p.setJudgedBy(ReviewConstants.JUDGED_USER);
        p.setBasis("");
        planMapper.update(null, plan(byId(p.getId())).set(ReviewPlanDO::getStatus, p.getStatus())
                .set(ReviewPlanDO::getJudgedBy, p.getJudgedBy()).set(ReviewPlanDO::getBasis, "")
                .set(ReviewPlanDO::getDoneAt, done ? now : null));
        ItemEvidence e = json.evidence(i.getEvidence());
        e.setCommitment(generator.commitment(p, json.readIds(p.getCustomerIds()), r.getPeriodEnd(),
                salesDay.on(r.getOwnerId())));
        i.setEvidence(json.write(e));
        itemMapper.updateById(i);
    }

    /** 顺延：在这份复盘的明日计划里新开一件；取消：到此为止 */
    private void settle(DailyReviewDO r, ReviewItemDO i, boolean postpone) {
        ReviewPlanDO p = openCommitment(i);
        ItemEvidence.Commitment c = json.evidence(i.getEvidence()).getCommitment();
        require(!c.isDaily());
        if (ReviewConstants.RESULT_DONE.equals(c.getResult())) {
            throw new BizException("这件已经做了，不用顺延或取消");
        }
        if (postpone) {
            checkRoom(r.getId());
            ReviewPlanDO next = new ReviewPlanDO();
            next.setTenantId(p.getTenantId());
            next.setReviewId(r.getId());
            next.setKind(ReviewConstants.KIND_PLAN);
            next.setExecutorId(r.getOwnerId());
            next.setType(p.getType());
            next.setContent(p.getContent());
            next.setCustomerIds(p.getCustomerIds());
            next.setPlanDate(ReviewQueryService.defaultPlanDate(r, settings.params()));
            next.setStatus(ReviewConstants.PLAN_DRAFT);
            next.setEdited(1);
            next.setPostponedFrom(p.getId());
            next.setDayNo(p.getDayNo() + 1);
            planMapper.insert(next);
        }
        planMapper.update(null, plan(byId(p.getId())).set(ReviewPlanDO::getStatus,
                postpone ? ReviewConstants.PLAN_POSTPONED : ReviewConstants.PLAN_CANCELLED));
    }

    private ReviewPlanDO openCommitment(ReviewItemDO i) {
        ReviewPlanDO p = planMapper.selectById(i.getPlanId());
        if (p.getStatus() == ReviewConstants.PLAN_POSTPONED || p.getStatus() == ReviewConstants.PLAN_CANCELLED) {
            throw new BizException("这件已经在另一份复盘里处理过");
        }
        return p;
    }

    /** 记到主持人自己的复盘安排，马上生效，不占业务员的 3 件 */
    private void join(DailyReviewDO r, ReviewItemDO i) {
        LocalDateTime now = LocalDateTime.now();
        ReviewPlanDO p = generator.draftOf(r, i, now.toLocalDate(), 1);
        p.setKind(ReviewConstants.KIND_JOIN);
        p.setExecutorId(me());
        p.setAssignedBy(me());
        p.setStatus(ReviewConstants.PLAN_ACTIVE);
        p.setEffectiveAt(now);
        p.setType(i.getSuggestType() > 0 ? i.getSuggestType() : ReviewConstants.TYPE_OTHER);
        planMapper.insert(p);
    }

    private void invalidate(ReviewItemDO i, Integer reason, String note) {
        if (!permissions.has("crm:opportunity:edit")) {
            throw new BizException("没有修改商机的权限");
        }
        CloseOpportunityRequest c = new CloseOpportunityRequest();
        c.setResult(OpportunityConstants.STAGE_INVALID);
        c.setReason(reason);
        c.setNote(note);
        opportunities.close(i.getOpportunityId(), c);
    }

    private String transfer(ReviewItemDO i, Long ownerId, String note) {
        if (!permissions.has("partner:customer:transfer")) {
            throw new BizException("没有转移客户的权限");
        }
        if (ownerId == null) {
            throw new BizException("请选择新负责人");
        }
        if (Objects.equals(customerMapper.selectById(i.getCustomerId()).getOwnerId(), ownerId)) {
            throw new BizException("客户已经由这个人负责");
        }
        CustomerTransferRequest t = new CustomerTransferRequest();
        t.setIds(List.of(i.getCustomerId()));
        t.setOwnerId(ownerId);
        t.setReason(note);
        customers.transfer(t);
        String text = "转给 " + settings.names(List.of(ownerId)).get(ownerId) + (note.isEmpty() ? "" : "：" + note);
        return text.length() > ReviewConstants.NOTE_MAX ? text.substring(0, ReviewConstants.NOTE_MAX) : text;
    }

    private void decide(ReviewItemDO i, String decision, String note) {
        i.setDecision(decision);
        i.setDecisionNote(note);
        i.setDecidedBy(me());
        i.setDecidedAt(LocalDateTime.now());
        itemMapper.updateById(i);
    }

    // ---------------------------------------------------------------- 明日计划

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public void addPlan(Long reviewId, ReviewRequests.Plan req) {
        DailyReviewDO r = editable(reviewId);
        checkRoom(reviewId);
        ReviewPlanDO p = new ReviewPlanDO();
        p.setTenantId(r.getTenantId());
        p.setReviewId(reviewId);
        p.setKind(ReviewConstants.KIND_PLAN);
        p.setExecutorId(r.getOwnerId());
        p.setStatus(ReviewConstants.PLAN_DRAFT);
        p.setEdited(1);
        p.setDayNo(1);
        fill(p, r, req);
        if (req.itemId() != null) {
            ReviewItemDO i = item(req.itemId());
            if (!Objects.equals(i.getReviewId(), reviewId) || i.getSuggestType() == 0) {
                throw new BizException("来源条目不存在");
            }
            if (!i.getDecision().isEmpty() || draftOf(i) != null) {
                throw new BizException("这个条目已经处理过，请刷新后再看");
            }
            p.setItemId(i.getId());
            decide(i, ReviewConstants.DECISION_PLAN, "");
        }
        planMapper.insert(p);
    }

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public void updatePlan(Long planId, ReviewRequests.Plan req) {
        ReviewPlanDO p = plan(planId);
        DailyReviewDO r = editable(p.getReviewId());
        p = plan(planId);
        if (p.getStatus() != ReviewConstants.PLAN_DRAFT && p.getStatus() != ReviewConstants.PLAN_ACTIVE) {
            throw new BizException("这件已经结束，不能修改");
        }
        p.setEdited(1);
        fill(p, r, req);
        planMapper.updateById(p);
    }

    /** 草稿直接去掉；重新打开后去掉已经生效的，标为已取消 */
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public void removePlan(Long planId) {
        ReviewPlanDO p = plan(planId);
        editable(p.getReviewId());
        p = plan(planId);
        if (p.getPostponedFrom() > 0) {
            throw new BizException("这件是顺延来的，请在「检查承诺」里撤销顺延");
        }
        if (p.getStatus() == ReviewConstants.PLAN_DRAFT) {
            planMapper.update(null, plan(byId(planId)).set(ReviewPlanDO::getDeletedAt, LocalDateTime.now()));
        } else if (p.getStatus() == ReviewConstants.PLAN_ACTIVE) {
            planMapper.update(null, plan(byId(planId)).set(ReviewPlanDO::getStatus, ReviewConstants.PLAN_CANCELLED));
        } else {
            throw new BizException("这件已经结束，不能删除");
        }
        if (p.getItemId() > 0) {
            itemMapper.update(null, new LambdaUpdateWrapper<ReviewItemDO>().eq(ReviewItemDO::getId, p.getItemId())
                    .eq(ReviewItemDO::getDecision, ReviewConstants.DECISION_PLAN)
                    .set(ReviewItemDO::getDecision, "").set(ReviewItemDO::getDecidedBy, 0L)
                    .set(ReviewItemDO::getDecidedAt, null).set(ReviewItemDO::getUpdateTime, LocalDateTime.now()));
        }
    }

    private void fill(ReviewPlanDO p, DailyReviewDO r, ReviewRequests.Plan req) {
        List<Long> ids = req.customerIds() == null ? List.of() : req.customerIds().stream().filter(Objects::nonNull).distinct().toList();
        if (ids.isEmpty() && req.type() != ReviewConstants.TYPE_OTHER) {
            throw new BizException("请选择客户");
        }
        if (ids.size() > 1 && req.type() != ReviewConstants.TYPE_CHAT) {
            throw new BizException("只有「补聊天」可以选多位客户");
        }
        if (ids.size() > 1 && salesDay.on(r.getOwnerId())) {
            throw new BizException("每件只能选 1 位客户");
        }
        if (!ids.isEmpty()) {
            ReviewAccess.Viewer viewer = access.viewer();
            List<CustomerDO> found = customerMapper.selectList(new LambdaQueryWrapper<CustomerDO>()
                    .select(CustomerDO::getId, CustomerDO::getOwnerId).in(CustomerDO::getId, ids).isNull(CustomerDO::getDeletedAt));
            if (found.size() != ids.size() || found.stream().anyMatch(c -> !viewer.scope().canSee(c.getOwnerId()))) {
                throw new BizException("客户不存在或无权查看，请重新选择");
            }
        }
        ReviewParams params = settings.params();
        LocalDate date = req.planDate() == null ? ReviewQueryService.defaultPlanDate(r, params) : req.planDate();
        if (date.isBefore(LocalDate.now()) || date.isBefore(r.getReviewDate())) {
            throw new BizException("日期不能早于今天");
        }
        p.setType(req.type());
        p.setContent(req.content().trim());
        p.setCustomerIds(json.ids(ids));
        p.setPlanDate(date);
    }

    // ---------------------------------------------------------------- 明天想跟（业务员本人）

    /** 整份替换：最多 3 位，负责人完成前可以改、可以撤回（spec crm/sales-day「明天想跟」） */
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public void saveWishes(Long reviewId, List<ReviewRequests.Wish> wishes) {
        DailyReviewDO r = locked(reviewId);
        if (!Objects.equals(r.getOwnerId(), me()) || !salesDay.on(r.getOwnerId())) {
            throw new BizException("只能在自己的复盘里提出明天想跟的客户");
        }
        if (r.getStatus() == ReviewConstants.STATUS_DONE) {
            throw new BizException("复盘已完成");
        }
        if (queries.hasLater(r) || LocalDate.now().isAfter(settings.params().nextReviewDay(r.getReviewDate()))) {
            throw new BizException("这份复盘已经过期，请在最近一份里提出");
        }
        List<Long> ids = wishes.stream().map(ReviewRequests.Wish::customerId).distinct().toList();
        if (ids.size() != wishes.size()) {
            throw new BizException("同一位客户只能提一次");
        }
        if (ids.size() > ReviewConstants.PLAN_MAX) {
            throw new BizException("最多 3 位");
        }
        if (!ids.isEmpty() && customerMapper.selectCount(new LambdaQueryWrapper<CustomerDO>().in(CustomerDO::getId, ids)
                .eq(CustomerDO::getOwnerId, r.getOwnerId()).isNull(CustomerDO::getDeletedAt)) != ids.size()) {
            throw new BizException("只能选自己负责的客户");
        }
        planMapper.update(null, plan(new LambdaUpdateWrapper<ReviewPlanDO>().eq(ReviewPlanDO::getReviewId, reviewId)
                .eq(ReviewPlanDO::getKind, ReviewConstants.KIND_WISH)).set(ReviewPlanDO::getDeletedAt, LocalDateTime.now()));
        Map<Long, DailyReviewVO.Customer> names = queries.customers(ids);
        for (ReviewRequests.Wish w : wishes) {
            String text = w.content() == null ? "" : w.content().trim();
            ReviewPlanDO p = new ReviewPlanDO();
            p.setTenantId(r.getTenantId());
            p.setReviewId(reviewId);
            p.setKind(ReviewConstants.KIND_WISH);
            p.setSource(ReviewConstants.SOURCE_SELF);
            p.setExecutorId(r.getOwnerId());
            p.setType(ReviewConstants.TYPE_FOLLOW);
            p.setContent(text.isEmpty() ? "跟进 " + names.get(w.customerId()).name() : text);
            p.setCustomerIds(json.ids(List.of(w.customerId())));
            p.setPlanDate(settings.params().nextReviewDay(r.getReviewDate()));
            p.setStatus(ReviewConstants.PLAN_DRAFT);
            p.setDayNo(1);
            planMapper.insert(p);
        }
    }

    private void checkRoom(Long reviewId) {
        if (queries.plans(reviewId).size() >= ReviewConstants.PLAN_MAX) {
            throw new BizException("最多 3 件，请先删掉一件");
        }
    }

    private ReviewPlanDO draftOf(ReviewItemDO i) {
        return queries.plans(i.getReviewId()).stream().filter(p -> Objects.equals(p.getItemId(), i.getId())).findFirst().orElse(null);
    }

    private void dropDraft(ReviewItemDO i) {
        ReviewPlanDO p = draftOf(i);
        if (p == null) {
            return;
        }
        boolean draft = p.getStatus() == ReviewConstants.PLAN_DRAFT;
        planMapper.update(null, plan(byId(p.getId()))
                .set(draft, ReviewPlanDO::getDeletedAt, LocalDateTime.now())
                .set(!draft, ReviewPlanDO::getStatus, ReviewConstants.PLAN_CANCELLED));
    }

    // ---------------------------------------------------------------- 工具

    private static LambdaUpdateWrapper<ReviewPlanDO> byId(Long id) {
        return new LambdaUpdateWrapper<ReviewPlanDO>().eq(ReviewPlanDO::getId, id);
    }

    private static LambdaUpdateWrapper<ReviewPlanDO> plan(LambdaUpdateWrapper<ReviewPlanDO> w) {
        return w.isNull(ReviewPlanDO::getDeletedAt).set(ReviewPlanDO::getUpdateTime, LocalDateTime.now());
    }

    private static void require(boolean ok) {
        if (!ok) {
            throw new BizException("这个条目不能这样处理");
        }
    }

    private ReviewItemDO item(Long id) {
        ReviewItemDO i = itemMapper.selectById(id);
        if (i == null || i.getDeletedAt() != null) {
            throw new BizException("条目不存在，请刷新后再看");
        }
        return i;
    }

    private ReviewPlanDO plan(Long id) {
        ReviewPlanDO p = planMapper.selectById(id);
        if (p == null || p.getDeletedAt() != null || p.getKind() != ReviewConstants.KIND_PLAN) {
            throw new BizException("这件计划不存在，请刷新后再看");
        }
        return p;
    }

    private DailyReviewDO locked(Long id) {
        ReviewAccess.Viewer viewer = access.viewer();
        access.require(id, viewer);
        reviewMapper.lockById(id);
        return reviewMapper.selectById(id);
    }

    private DailyReviewDO editable(Long id) {
        DailyReviewDO r = locked(id);
        if (r.getStatus() == ReviewConstants.STATUS_DONE) {
            throw new BizException("已由 " + settings.names(List.of(r.getCompletedBy())).getOrDefault(r.getCompletedBy(), "其他人") + " 完成");
        }
        return r;
    }

    private Long me() {
        Long me = access.viewer().selfId();
        if (me == null) {
            throw new BizException("当前账号没有员工档案，不能处理复盘");
        }
        return me;
    }
}
