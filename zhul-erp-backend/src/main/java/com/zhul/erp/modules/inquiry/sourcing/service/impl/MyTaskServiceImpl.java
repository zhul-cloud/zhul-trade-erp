package com.zhul.erp.modules.inquiry.sourcing.service.impl;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.common.utils.MigratedGuard;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.attachment.service.AttachmentService;
import com.zhul.erp.modules.attachment.dto.AttachmentVO;
import com.zhul.erp.modules.inquiry.constants.InquiryConstants;
import com.zhul.erp.modules.inquiry.customerinquiry.entity.CustomerInquiryDO;
import com.zhul.erp.modules.inquiry.customerinquiry.repository.CustomerInquiryMapper;
import com.zhul.erp.modules.inquiry.item.entity.InquiryItemDO;
import com.zhul.erp.modules.inquiry.item.repository.InquiryItemMapper;
import com.zhul.erp.modules.inquiry.sourcing.dto.ItemQuotesRequest;
import com.zhul.erp.modules.inquiry.sourcing.dto.MyQuoteVO;
import com.zhul.erp.modules.inquiry.sourcing.dto.MyTaskDetailVO;
import com.zhul.erp.modules.inquiry.sourcing.dto.MyTaskItemVO;
import com.zhul.erp.modules.inquiry.sourcing.dto.MyTaskVO;
import com.zhul.erp.modules.inquiry.sourcing.dto.QuoteBoardVO;
import com.zhul.erp.modules.inquiry.sourcing.dto.PastePreviewVO;
import com.zhul.erp.modules.inquiry.sourcing.dto.QuoteEntryRequest;
import com.zhul.erp.modules.inquiry.sourcing.dto.ReturnTaskRequest;
import com.zhul.erp.modules.inquiry.sourcing.dto.SaveQuotesRequest;
import com.zhul.erp.modules.inquiry.sourcing.dto.SupplementQuotesRequest;
import com.zhul.erp.modules.inquiry.sourcing.entity.SourcingQuoteDO;
import com.zhul.erp.modules.inquiry.sourcing.entity.SourcingTaskAssigneeDO;
import com.zhul.erp.modules.inquiry.sourcing.entity.SourcingTaskDO;
import com.zhul.erp.modules.inquiry.sourcing.repository.SourcingQuoteMapper;
import com.zhul.erp.modules.inquiry.sourcing.repository.SourcingTaskAssigneeMapper;
import com.zhul.erp.modules.inquiry.sourcing.repository.SourcingTaskMapper;
import com.zhul.erp.modules.inquiry.sourcing.service.MyTaskService;
import com.zhul.erp.modules.inquiry.support.ActualModels;
import com.zhul.erp.modules.inquiry.support.CurrentUserResolver;
import com.zhul.erp.modules.inquiry.support.SourcingSettings;
import com.zhul.erp.modules.inquiry.support.TaskTimeout;
import com.zhul.erp.modules.inquiry.support.QuoteDictSnapshot;
import com.zhul.erp.modules.inquiry.support.PriceKeys;
import com.zhul.erp.modules.inquiry.support.QuoteDicts;
import com.zhul.erp.modules.inquiry.support.InquiryLookups;
import com.zhul.erp.modules.quotation.support.PostQuoteGate;
import com.zhul.erp.modules.quotation.support.QuotationLocks;
import com.zhul.erp.modules.masterdata.entity.SupplierDO;
import com.zhul.erp.modules.masterdata.repository.SupplierMapper;
import com.zhul.erp.modules.system.service.LogService;
import com.zhul.erp.modules.quotation.entity.QuotationDO;
import com.zhul.erp.modules.quotation.constants.QuotationConstants;
import com.zhul.erp.modules.inquiry.sourcing.dto.WithdrawPreviewVO;
import com.zhul.erp.modules.inquiry.sourcing.event.SourcingQuoteEvent;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import java.util.stream.Collectors;
import com.zhul.erp.modules.media.service.MediaIndexer;
import com.zhul.erp.modules.inquiry.sourcing.service.ItemPhotoService;
import com.zhul.erp.modules.inquiry.sourcing.dto.PreviousQuoteVO;
import com.zhul.erp.modules.inquiry.sourcing.dto.ReturnPreviewVO;
import com.zhul.erp.modules.inquiry.sourcing.entity.SourcingItemHandoffDO;

@Service
@RequiredArgsConstructor
public class MyTaskServiceImpl implements MyTaskService {

    private final SourcingTaskMapper taskMapper;
    private final com.zhul.erp.modules.inquiry.sourcing.support.SourcingNotices notices;
    private final SourcingTaskAssigneeMapper assigneeMapper;
    private final SourcingQuoteMapper quoteMapper;
    private final InquiryItemMapper itemMapper;
    private final CustomerInquiryMapper inquiryMapper;
    private final SourcingProgress progress;
    private final SourcingSettings settings;
    private final CurrentUserResolver currentUser;
    private final TaskKeywordMatcher keywordMatcher;
    private final ObjectMapper objectMapper;
    private final QuoteDicts quoteDicts;
    private final InquiryLookups lookups;
    private final SupplierMapper supplierMapper;
    private final LogService logService;
    private final QuotationLocks quotationLocks;
    private final PostQuoteGate postQuoteGate;
    private final com.zhul.erp.modules.quotation.support.CostQuoteUsage costQuoteUsage;
    private final com.zhul.erp.modules.inquiry.sourcing.support.CostChanges costChanges;
    private final com.zhul.erp.modules.product.candidate.service.ProductArchiver productArchiver;
    private final AttachmentService attachmentService;
    private final MediaIndexer media;
    private final com.zhul.erp.modules.inquiry.support.TaskNameplates taskNameplates;
    private final ItemPriceHistory priceHistory;
    private final org.springframework.context.ApplicationEventPublisher events;
    private final com.zhul.erp.modules.inquiry.sourcing.repository.SourcingItemHandoffMapper handoffMapper;
    private final ActualModels actualModels;
    private final com.zhul.erp.modules.inquiry.sourcing.support.TaskTrail trail;


    /** 兼职工作台按提交统计工作量：已提交、待审核、审核时作废的都算，与是否审核通过无关 */
    private static final List<Integer> WORK_STATUSES = List.of(InquiryConstants.QUOTE_SUBMITTED,
            InquiryConstants.QUOTE_PENDING_REVIEW, InquiryConstants.QUOTE_VOIDED);

    @Override
    public List<MyTaskVO> myTasks(boolean done) {
        return myTasks(done, null);
    }

    @Override
    public List<MyTaskVO> myTasks(boolean done, String keyword) {
        Long me = me();
        Map<Long, SourcingTaskAssigneeDO> byTask = activeOf(me).stream()
                .collect(Collectors.toMap(SourcingTaskAssigneeDO::getTaskId, a -> a, (a, b) -> a));
        List<MyTaskVO> list = toVos(myTaskRows(byTask, done, keyword), byTask, me);
        // 待处理：超时 → 紧急 → 更新时间倒序；已回价：更新时间倒序
        Comparator<MyTaskVO> latest = Comparator.comparing(MyTaskVO::getUpdateTime, Comparator.nullsLast(Comparator.reverseOrder()));
        list.sort(done ? latest : Comparator.comparing((MyTaskVO v) -> !Boolean.TRUE.equals(v.getTimeout()))
                .thenComparing(v -> !Boolean.TRUE.equals(v.getUrgent()))
                .thenComparing(latest));
        return list;
    }

    /**
     * 已回价分页：先按排序时间（本人最后回价时间与任务更新时间取较新的，同 toVo 的 updateTime）一次查出、排好，
     * 只为当前页组装 VO，查询次数与页大小相关、与历史总量无关（audit OPS-010）
     */
    @Override
    public PageResult<MyTaskVO> doneTasks(String keyword, int page, int pageSize) {
        int size = Math.min(Math.max(pageSize, 1), 100);
        Long me = me();
        Map<Long, SourcingTaskAssigneeDO> byTask = activeOf(me).stream()
                .collect(Collectors.toMap(SourcingTaskAssigneeDO::getTaskId, a -> a, (a, b) -> a));
        List<SourcingTaskDO> tasks = myTaskRows(byTask, true, keyword);
        Map<Long, LocalDateTime> quoted = lastQuotedAt(tasks.stream().map(SourcingTaskDO::getId).toList(), me);
        java.util.function.Function<SourcingTaskDO, LocalDateTime> sortTime = t -> {
            LocalDateTime q = quoted.get(t.getId());
            return q != null && (t.getUpdateTime() == null || q.isAfter(t.getUpdateTime())) ? q : t.getUpdateTime();
        };
        List<SourcingTaskDO> sorted = new ArrayList<>(tasks);
        sorted.sort(Comparator.comparing(sortTime, Comparator.nullsLast(Comparator.reverseOrder())));
        int from = Math.min((Math.max(page, 1) - 1) * size, sorted.size());
        return PageResult.of((long) sorted.size(), toVos(sorted.subList(from, Math.min(from + size, sorted.size())), byTask, me));
    }

    /** 本人有效分配的任务（待处理为询价中，已回价为已完结），按关键词筛选 */
    private List<SourcingTaskDO> myTaskRows(Map<Long, SourcingTaskAssigneeDO> byTask, boolean done, String keyword) {
        if (byTask.isEmpty()) {
            return List.of();
        }
        // 兼职在已回价任务里补充的回价待审核或被退回：任务回到待处理 / 审核中，不留在已回价
        Set<Long> reopened = supplementOpenTasks(byTask.keySet());
        List<SourcingTaskDO> tasks = taskMapper.selectList(new LambdaQueryWrapper<SourcingTaskDO>()
                .in(SourcingTaskDO::getId, byTask.keySet())
                .and(!done && !reopened.isEmpty(), w -> w.eq(SourcingTaskDO::getStatus, InquiryConstants.TASK_SOURCING)
                        .or(x -> x.eq(SourcingTaskDO::getStatus, InquiryConstants.TASK_DONE).in(SourcingTaskDO::getId, reopened)))
                .eq(!done && reopened.isEmpty(), SourcingTaskDO::getStatus, InquiryConstants.TASK_SOURCING)
                .eq(done, SourcingTaskDO::getStatus, InquiryConstants.TASK_DONE)
                .notIn(done && !reopened.isEmpty(), SourcingTaskDO::getId, reopened)
                .isNull(SourcingTaskDO::getDeletedAt));
        return StringUtils.hasText(keyword) ? keywordMatcher.matching(tasks, keyword) : tasks;
    }

    /** 本人补充的回价还没了结的任务：有待审核的，或被退回后还能重新提交的（开了 PI 就不能再提交，不算） */
    private Set<Long> supplementOpenTasks(Collection<Long> taskIds) {
        Long me = me();
        if (!needsReview(me)) {
            return Set.of();
        }
        List<SourcingQuoteDO> open = quoteMapper.selectList(new LambdaQueryWrapper<SourcingQuoteDO>()
                .select(SourcingQuoteDO::getTaskId, SourcingQuoteDO::getInquiryItemId, SourcingQuoteDO::getStatus,
                        SourcingQuoteDO::getSupplement)
                .in(SourcingQuoteDO::getTaskId, taskIds)
                .eq(SourcingQuoteDO::getQuotedBy, me)
                .eq(SourcingQuoteDO::getSupplement, 1)
                .in(SourcingQuoteDO::getStatus, InquiryConstants.QUOTE_DRAFT, InquiryConstants.QUOTE_PENDING_REVIEW)
                .isNull(SourcingQuoteDO::getDeletedAt));
        return withoutDeadDrafts(open).stream().map(SourcingQuoteDO::getTaskId).collect(Collectors.toSet());
    }

    /** 去掉已经不能再提交的草稿，不再算待处理：退回的补充在开 PI 后，报给客户前提交、之后才被退回的回价 */
    private List<SourcingQuoteDO> withoutDeadDrafts(List<SourcingQuoteDO> quotes) {
        List<Long> drafted = quotes.stream().filter(MyTaskServiceImpl::mayBeDead).map(SourcingQuoteDO::getInquiryItemId)
                .distinct().toList();
        if (drafted.isEmpty()) {
            return quotes;
        }
        Map<Long, PostQuoteGate.State> states = postQuoteGate.of(drafted);
        return quotes.stream().filter(q -> {
            PostQuoteGate.State s = mayBeDead(q) ? states.get(q.getInquiryItemId()) : null;
            return s == null || (Objects.equals(q.getSupplement(), 1) && s.allowed());
        }).toList();
    }

    private static boolean mayBeDead(SourcingQuoteDO q) {
        return q.getStatus() == InquiryConstants.QUOTE_DRAFT
                && (Objects.equals(q.getSupplement(), 1) || StringUtils.hasText(q.getReviewNote()));
    }

    /** 列表行：保持 tasks 的顺序 */
    private List<MyTaskVO> toVos(List<SourcingTaskDO> tasks, Map<Long, SourcingTaskAssigneeDO> byTask, Long me) {
        if (tasks.isEmpty()) {
            return new ArrayList<>();
        }
        TaskTimeout limits = TaskTimeout.of(settings, tenantId());
        LocalDateTime now = LocalDateTime.now();
        Map<Long, InquiryLookups.InquiryBrief> briefs = lookups.briefs(tasks.stream().map(SourcingTaskDO::getCustomerInquiryId).toList(),
                lookups.isPartTime(me));
        List<MyTaskVO> list = new ArrayList<>(tasks.size());
        for (SourcingTaskDO t : tasks) {
            MyTaskVO vo = toVo(t, byTask.get(t.getId()), me, limits, now);
            applyBrief(vo, briefs.get(t.getCustomerInquiryId()));
            list.add(vo);
        }
        return list;
    }

    /** 任务 → 本人在该任务最后一次回价的更新时间；保存回价会软删旧记录再写新记录，所以连已删除的一起取（与 toVo 一致） */
    private Map<Long, LocalDateTime> lastQuotedAt(List<Long> taskIds, Long me) {
        Map<Long, LocalDateTime> out = new HashMap<>();
        if (taskIds.isEmpty()) {
            return out;
        }
        for (Map<String, Object> m : quoteMapper.selectMaps(new QueryWrapper<SourcingQuoteDO>()
                .select("task_id AS taskId", "MAX(update_time) AS lastAt")
                .in("task_id", taskIds)
                .eq("quoted_by", me)
                .groupBy("task_id"))) {
            Object at = m.get("lastAt");
            if (m.get("taskId") != null && at != null) {
                out.put(((Number) m.get("taskId")).longValue(), at instanceof java.sql.Timestamp ts ? ts.toLocalDateTime() : (LocalDateTime) at);
            }
        }
        return out;
    }

    @Override
    public ItemPriceHistory.Detail itemHistory(Long taskId, Long itemId) {
        myTask(taskId);
        InquiryItemDO item = taskItems(taskId).stream().filter(i -> i.getId().equals(itemId)).findFirst()
                .orElseThrow(() -> new BizException("型号不属于这个询价任务，请刷新后再试"));
        return priceHistory.detail(item, taskId, !lookups.isPartTime(me()));
    }

    @Override
    public QuoteBoardVO quoteBoard() {
        Long me = me();
        // 审核中的任务本人已没有要做的，不算待处理
        List<MyTaskVO> pending = myTasks(false).stream().filter(t -> !Boolean.TRUE.equals(t.getReviewing())).toList();
        QuoteBoardVO vo = new QuoteBoardVO();
        vo.setPendingTasks(pending.size());
        vo.setTimeoutTasks((int) pending.stream().filter(t -> Boolean.TRUE.equals(t.getTimeout())).count());
        vo.setUrgentTasks((int) pending.stream().filter(t -> Boolean.TRUE.equals(t.getUrgent())).count());
        vo.setTodo(pending.subList(0, Math.min(5, pending.size())));
        long untilMidnight = Duration.between(LocalDateTime.now(), LocalDate.now().plusDays(1).atStartOfDay()).toMinutes();
        vo.setDueTodayTasks((int) pending.stream().filter(t -> !Boolean.TRUE.equals(t.getTimeout())
                && t.getRemainingMinutes() != null && t.getRemainingMinutes() <= untilMidnight).count());
        vo.setReturnedItems((int) withoutDeadDrafts(quoteMapper.selectList(new LambdaQueryWrapper<SourcingQuoteDO>()
                        .select(SourcingQuoteDO::getInquiryItemId, SourcingQuoteDO::getStatus, SourcingQuoteDO::getSupplement,
                                SourcingQuoteDO::getReviewNote)
                        .eq(SourcingQuoteDO::getTenantId, tenantId())
                        .eq(SourcingQuoteDO::getQuotedBy, me)
                        .eq(SourcingQuoteDO::getStatus, InquiryConstants.QUOTE_DRAFT)
                        .isNotNull(SourcingQuoteDO::getReviewedAt)
                        .ne(SourcingQuoteDO::getReviewNote, "")
                        .isNull(SourcingQuoteDO::getDeletedAt)))
                .stream().map(SourcingQuoteDO::getInquiryItemId).distinct().count());

        LocalDate today = LocalDate.now();
        LocalDateTime monthStart = today.withDayOfMonth(1).atStartOfDay();
        LocalDate trendStart = today.minusDays(29);
        LocalDateTime from = monthStart.isBefore(trendStart.atStartOfDay()) ? monthStart : trendStart.atStartOfDay();
        List<SourcingQuoteDO> quotes = quoteMapper.selectList(new LambdaQueryWrapper<SourcingQuoteDO>()
                .select(SourcingQuoteDO::getInquiryItemId, SourcingQuoteDO::getNoStock, SourcingQuoteDO::getQuotedAt)
                .eq(SourcingQuoteDO::getTenantId, tenantId())
                .eq(SourcingQuoteDO::getQuotedBy, me)
                .in(SourcingQuoteDO::getStatus, WORK_STATUSES)
                .ge(SourcingQuoteDO::getQuotedAt, from)
                .isNull(SourcingQuoteDO::getDeletedAt));
        Set<Long> monthItems = new HashSet<>();
        int monthQuotes = 0;
        int monthNoStock = 0;
        Map<LocalDate, Set<Long>> byDay = new LinkedHashMap<>(64);
        for (int i = 0; i < 30; i++) {
            byDay.put(trendStart.plusDays(i), new HashSet<>());
        }
        for (SourcingQuoteDO q : quotes) {
            if (!q.getQuotedAt().isBefore(monthStart)) {
                monthItems.add(q.getInquiryItemId());
                if (Objects.equals(q.getNoStock(), 1)) {
                    monthNoStock++;
                } else {
                    monthQuotes++;
                }
            }
            Set<Long> day = byDay.get(q.getQuotedAt().toLocalDate());
            if (day != null) {
                day.add(q.getInquiryItemId());
            }
        }
        vo.setMonthQuotedItems(monthItems.size());
        vo.setMonthQuotes(monthQuotes);
        vo.setMonthNoStock(monthNoStock);
        vo.setTrend(byDay.entrySet().stream().map(e -> {
            QuoteBoardVO.DayCount d = new QuoteBoardVO.DayCount();
            d.setDate(e.getKey());
            d.setItems(e.getValue().size());
            return d;
        }).toList());
        vo.setTotalQuotedItems(quoteMapper.selectObjs(new QueryWrapper<SourcingQuoteDO>()
                        .select("COUNT(DISTINCT inquiry_item_id)")
                        .eq("tenant_id", tenantId())
                        .eq("quoted_by", me)
                        .in("status", WORK_STATUSES)
                        .isNull("deleted_at"))
                .stream().findFirst().map(o -> ((Number) o).intValue()).orElse(0));

        List<SourcingTaskAssigneeDO> done = assigneeMapper.selectList(new LambdaQueryWrapper<SourcingTaskAssigneeDO>()
                .eq(SourcingTaskAssigneeDO::getTenantId, tenantId())
                .eq(SourcingTaskAssigneeDO::getAssigneeId, me)
                .ge(SourcingTaskAssigneeDO::getSubmittedAt, monthStart)
                .isNull(SourcingTaskAssigneeDO::getDeletedAt));
        vo.setMonthCompletedTasks(done.size());
        if (!done.isEmpty()) {
            long minutes = done.stream()
                    .mapToLong(a -> Math.max(0, Duration.between(a.getAssignedAt(), a.getSubmittedAt()).toMinutes()))
                    .sum();
            vo.setMonthAvgHours(BigDecimal.valueOf(minutes)
                    .divide(BigDecimal.valueOf(60L * done.size()), 1, RoundingMode.HALF_UP));
        }
        return vo;
    }

    private MyTaskVO toVo(SourcingTaskDO t, SourcingTaskAssigneeDO mine, Long me, TaskTimeout limits, LocalDateTime now) {
        MyTaskVO vo = new MyTaskVO();
        vo.setId(t.getId());
        vo.setTaskCode(t.getTaskCode());
        vo.setBrand(t.getBrand());
        vo.setCategory(t.getCategory());
        vo.setItemCount(t.getItemCount());
        // 保存回价会软删旧记录再写新记录，所以连已删除的一起取最大更新时间
        SourcingQuoteDO last = quoteMapper.selectOne(new LambdaQueryWrapper<SourcingQuoteDO>()
                .select(SourcingQuoteDO::getUpdateTime)
                .eq(SourcingQuoteDO::getTaskId, t.getId())
                .eq(SourcingQuoteDO::getQuotedBy, me)
                .orderByDesc(SourcingQuoteDO::getUpdateTime)
                .last("LIMIT 1"));
        LocalDateTime quoted = last == null ? null : last.getUpdateTime();
        vo.setUpdateTime(quoted != null && (t.getUpdateTime() == null || quoted.isAfter(t.getUpdateTime())) ? quoted : t.getUpdateTime());
        List<SourcingQuoteDO> mineOpen = withoutDeadDrafts(quoteMapper.selectList(new LambdaQueryWrapper<SourcingQuoteDO>()
                        .select(SourcingQuoteDO::getInquiryItemId, SourcingQuoteDO::getStatus, SourcingQuoteDO::getSupplement,
                                SourcingQuoteDO::getReviewNote)
                        .eq(SourcingQuoteDO::getTaskId, t.getId())
                        .eq(SourcingQuoteDO::getQuotedBy, me)
                        .isNull(SourcingQuoteDO::getDeletedAt)));
        vo.setRejectedCount((int) mineOpen.stream()
                .filter(q -> q.getStatus() == InquiryConstants.QUOTE_DRAFT && StringUtils.hasText(q.getReviewNote()))
                .map(SourcingQuoteDO::getInquiryItemId).distinct().count());
        Map<Long, List<Integer>> myStatuses = mineOpen.stream()
                .collect(Collectors.groupingBy(SourcingQuoteDO::getInquiryItemId,
                        Collectors.mapping(SourcingQuoteDO::getStatus, Collectors.toList())));
        vo.setFilledCount(myStatuses.size());
        if (needsReview(me)) {
            applyReviewProgress(vo, myStatuses, t.getItemCount());
            if (t.getStatus() == InquiryConstants.TASK_DONE) {
                // 任务已回齐，只看本人补充的回价：没有被退回的就是审核中
                vo.setReviewing(vo.getPendingReviewCount() > 0
                        && myStatuses.values().stream().noneMatch(s -> s.contains(InquiryConstants.QUOTE_DRAFT)));
            }
        }
        vo.setStatus(t.getStatus());
        vo.setUrgent(Objects.equals(t.getUrgent(), 1));
        vo.setTimeout(limits.isTimeout(t, now));
        vo.setRemainingMinutes(limits.remainingMinutes(t, now));
        vo.setAssignedAt(mine == null ? null : mine.getAssignedAt());
        vo.setSelfSourcing(mine != null && Objects.equals(mine.getAssignMode(), InquiryConstants.ASSIGN_SELF));
        vo.setShared(assigneeMapper.selectCount(new LambdaQueryWrapper<SourcingTaskAssigneeDO>()
                .eq(SourcingTaskAssigneeDO::getTaskId, t.getId())
                .eq(SourcingTaskAssigneeDO::getActive, 1)) > 1);
        vo.setReturnReasonLabel(InquiryConstants.RETURN_REASONS.get(t.getReturnReason()));
        vo.setReturnNote(t.getReturnNote());
        if (t.getReturnedBy() != null) {
            vo.setReturnedByName(lookups.userNames(List.of(t.getReturnedBy())).get(t.getReturnedBy()));
        }
        return vo;
    }

    /**
     * 回价需审核的账号：待审核的型号数；本人已没有要做的型号（每个型号都已提交待审核或已通过，含无货）
     * 且至少一个待审核时归「审核中」。被退回的回价是草稿，算还要做
     */
    static void applyReviewProgress(MyTaskVO vo, Map<Long, List<Integer>> myStatuses, Integer itemCount) {
        int pending = 0;
        int settled = 0;
        for (List<Integer> statuses : myStatuses.values()) {
            if (statuses.contains(InquiryConstants.QUOTE_PENDING_REVIEW)) {
                pending++;
            }
            if (!statuses.contains(InquiryConstants.QUOTE_DRAFT) && (statuses.contains(InquiryConstants.QUOTE_PENDING_REVIEW)
                    || statuses.contains(InquiryConstants.QUOTE_SUBMITTED))) {
                settled++;
            }
        }
        vo.setPendingReviewCount(pending);
        vo.setReviewing(pending > 0 && itemCount != null && settled >= itemCount);
    }

    @Override
    public MyTaskDetailVO detail(Long taskId) {
        Long me = me();
        SourcingTaskDO task = myTask(taskId);
        SourcingTaskAssigneeDO mine = activeOf(me).stream().filter(a -> a.getTaskId().equals(taskId)).findFirst().orElse(null);
        List<InquiryItemDO> items = taskItems(taskId);
        Map<Long, List<SourcingQuoteDO>> quotes = quoteMapper.selectList(new LambdaQueryWrapper<SourcingQuoteDO>()
                        .eq(SourcingQuoteDO::getTaskId, taskId)
                        .eq(SourcingQuoteDO::getQuotedBy, me)
                        .isNull(SourcingQuoteDO::getDeletedAt)
                        .orderByAsc(SourcingQuoteDO::getId))
                .stream().collect(Collectors.groupingBy(SourcingQuoteDO::getInquiryItemId));
        boolean review = needsReview(me);
        Map<Long, String> reviewers = review ? lookups.userNames(quotes.values().stream().flatMap(List::stream)
                .map(SourcingQuoteDO::getReviewedBy).filter(Objects::nonNull).distinct().toList()) : Map.of();
        Map<Long, PostQuoteGate.State> quoted = postQuoteGate.of(items.stream().map(InquiryItemDO::getId).toList());
        Map<Long, String> usedBy = costQuoteUsage.quotationNos(quotes.values().stream().flatMap(List::stream)
                .filter(q -> Objects.equals(q.getSupplement(), 1)).map(SourcingQuoteDO::getId).toList());
        boolean mutable = !MigratedGuard.isMigrated(task.getMigrated());
        Map<Long, List<AttachmentVO>> files = attachmentService.list(AttachmentService.SOURCING_QUOTE,
                quotes.values().stream().flatMap(List::stream).map(SourcingQuoteDO::getId).toList());
        Map<Long, List<AttachmentVO>> photos = attachmentService.list(AttachmentService.SOURCING_PHOTO,
                items.stream().map(InquiryItemDO::getId).toList());
        CustomerInquiryDO inquiry = inquiryMapper.selectById(task.getCustomerInquiryId());
        Map<Long, List<PreviousQuoteVO>> previous = previousQuotes(task, items, me);
        List<MyTaskItemVO> rows = new ArrayList<>(items.size());
        // 无货原因字典只在有无货记录时才读
        java.util.function.Supplier<QuoteDictSnapshot.Dict> reasons = new java.util.function.Supplier<>() {
            private QuoteDictSnapshot.Dict dict;

            @Override
            public QuoteDictSnapshot.Dict get() {
                if (dict == null) {
                    dict = quoteDicts.noStockReasons();
                }
                return dict;
            }
        };
        for (InquiryItemDO i : items) {
            MyTaskItemVO vo = new MyTaskItemVO();
            vo.setItemRemark(Objects.requireNonNullElse(i.getRemark(), ""));
            PostQuoteGate.State state = quoted.get(i.getId());
            vo.setLocked(state != null);
            boolean canSupplement = state != null && state.allowed() && mutable && inquiry != null
                    && inquiry.getStatus() != InquiryConstants.STATUS_CANCELLED;
            vo.setSupplementAllowed(canSupplement);
            vo.setSupplementBlocked(state == null || state.allowed() ? "" : state.reason());
            vo.setCostManual(review ? null : Objects.equals(i.getCostManual(), 1));
            vo.setPhotos(photos.getOrDefault(i.getId(), List.of()));
            vo.setPhotoEditable(ItemPhotoService.editable(task, i, inquiry));
            vo.setQuoteStatus(i.getQuoteStatus());
            vo.setPrevious(previous.getOrDefault(i.getId(), List.of()));
            vo.setId(i.getId());
            vo.setModel(i.getConfirmedModel());
            vo.setOrderCode(i.getOrderCode());
            vo.setOriginalModel(i.getOriginalModel());
            vo.setQuantity(i.getQuantity());
            vo.setUnit(i.getUnit());
            vo.setDescription(i.getDescription());
            vo.setLifecycle(i.getLifecycle());
            vo.setReplacementModel(i.getReplacementModel());
            vo.setActualModel(i.getActualModel());
            vo.setActualModelBy(i.getActualModelBy());
            vo.setActualModelAt(i.getActualModelAt());
            vo.setArchiveStatus(i.getArchiveStatus());
            vo.setArchiveStatusName(com.zhul.erp.modules.product.candidate.constants.CandidateConstants.ARCHIVE_NAMES.get(i.getArchiveStatus()));
            vo.setProductId(i.getProductId());
            vo.setDifficulty(i.getDifficulty());
            vo.setInquiryScript(StringUtils.hasText(i.getInquiryScript()) ? i.getInquiryScript() : defaultScript(i));
            vo.setSearchKeywords(keywords(i));
            List<SourcingQuoteDO> own = quotes.getOrDefault(i.getId(), List.of());
            if (review) {
                own = applyReviewState(vo, own, reviewers, state != null);
            }
            vo.setQuotes(own.stream().map(q -> {
                MyQuoteVO qv = toQuoteVo(q);
                qv.setAttachments(files.getOrDefault(q.getId(), List.of()));
                qv.setUsedByQuotationNo(usedBy.get(q.getId()));
                qv.setDeletable(canSupplement && removable(q) && !usedBy.containsKey(q.getId()));
                if (Boolean.TRUE.equals(qv.getNoStock())) {
                    qv.setNoStockReasonName(reasons.get().label(q.getNoStockReason()));
                }
                return qv;
            }).toList());
            ItemPriceHistory.Summary history = priceHistory.summary(i, taskId);
            if (history != null) {
                vo.setHistoryKind(history.kind());
                vo.setHistoryPrice(history.price());
                vo.setHistoryDate(history.date());
            }
            rows.add(vo);
        }
        MyTaskDetailVO vo = new MyTaskDetailVO();
        vo.setTask(toVo(task, mine, me, TaskTimeout.of(settings, tenantId()), LocalDateTime.now()));
        applyBrief(vo.getTask(), lookups.briefs(List.of(task.getCustomerInquiryId()), lookups.isPartTime(me)).get(task.getCustomerInquiryId()));
        if (!items.isEmpty() && quoted.size() == items.size()) {
            vo.getTask().setEditable(false);
        }
        vo.setItems(rows);
        vo.setReviewRequired(review);
        return vo;
    }

    /**
     * 接手人看到的上一轮记录：型号上一轮的已提交记录、退回人留在其他型号上的记录，
     * 以及改派前的采购留下的记录（含只保存未提交的，audit BUS-030）。
     * 没被退回、改派过的任务没有，多人比价仍各自录入。兼职采购不返回价格。
     */
    private Map<Long, List<PreviousQuoteVO>> previousQuotes(SourcingTaskDO task, List<InquiryItemDO> items, Long me) {
        Map<Long, Integer> rounds = items.stream().collect(Collectors.toMap(InquiryItemDO::getId,
                i -> Objects.requireNonNullElse(i.getQuoteRound(), 0)));
        Set<Long> former = formerAssignees(task.getId());
        if (task.getReturnedBy() == null && former.isEmpty() && rounds.values().stream().allMatch(r -> r == 0)) {
            return Map.of();
        }
        List<SourcingQuoteDO> quotes = quoteMapper.selectList(new LambdaQueryWrapper<SourcingQuoteDO>()
                        .eq(SourcingQuoteDO::getTaskId, task.getId())
                        .in(SourcingQuoteDO::getStatus, InquiryConstants.QUOTE_SUBMITTED, InquiryConstants.QUOTE_DRAFT)
                        .ne(SourcingQuoteDO::getQuotedBy, me)
                        .isNull(SourcingQuoteDO::getDeletedAt)
                        .orderByAsc(SourcingQuoteDO::getId))
                .stream().filter(q -> rounds.containsKey(q.getInquiryItemId()) && (former.contains(q.getQuotedBy())
                        || q.getStatus() == InquiryConstants.QUOTE_SUBMITTED
                        && (Objects.requireNonNullElse(q.getQuoteRound(), 0) < rounds.get(q.getInquiryItemId())
                        || Objects.equals(q.getQuotedBy(), task.getReturnedBy())))).toList();
        Map<Long, String> names = lookups.userNames(quotes.stream().map(SourcingQuoteDO::getQuotedBy).distinct().toList());
        boolean hidePrice = lookups.isPartTime(me);
        QuoteDictSnapshot.Dict reasons = quoteDicts.noStockReasons();
        return quotes.stream().collect(Collectors.groupingBy(SourcingQuoteDO::getInquiryItemId, Collectors.mapping(q -> {
            PreviousQuoteVO vo = new PreviousQuoteVO();
            vo.setQuotedByName(names.get(q.getQuotedBy()));
            vo.setDraft(q.getStatus() == InquiryConstants.QUOTE_DRAFT);
            vo.setNoStock(Objects.equals(q.getNoStock(), 1));
            if (Objects.equals(q.getNoStock(), 1)) {
                vo.setNoStockReason(q.getNoStockReason());
                vo.setNoStockReasonName(reasons.label(q.getNoStockReason()));
            }
            vo.setChannel(q.getChannel());
            vo.setShopName(q.getShopName());
            vo.setNote(q.getNote());
            if (!hidePrice) {
                vo.setUnitPriceCny(q.getUnitPriceCny());
                vo.setCurrencyCode(q.getCurrencyCode());
            }
            return vo;
        }, Collectors.toList())));
    }

    /** 被改派掉的采购：分配过这个任务、现在已不在任务上的人 */
    private Set<Long> formerAssignees(Long taskId) {
        List<SourcingTaskAssigneeDO> all = assigneeMapper.selectList(new LambdaQueryWrapper<SourcingTaskAssigneeDO>()
                .select(SourcingTaskAssigneeDO::getAssigneeId, SourcingTaskAssigneeDO::getActive)
                .eq(SourcingTaskAssigneeDO::getTaskId, taskId));
        Set<Long> active = all.stream().filter(a -> Objects.equals(a.getActive(), 1))
                .map(SourcingTaskAssigneeDO::getAssigneeId).collect(Collectors.toSet());
        return all.stream().map(SourcingTaskAssigneeDO::getAssigneeId)
                .filter(id -> id != null && !active.contains(id)).collect(Collectors.toSet());
    }

    /**
     * 兼职采购的型号审核状态；返回要展示的记录：有草稿或待审核时只展示正在改的这一版，
     * 否则展示上次审核通过的版本（含作废的记录）。已报给客户的型号，补充的回价是另加的，原有的也要一起展示。
     */
    private static List<SourcingQuoteDO> applyReviewState(MyTaskItemVO vo, List<SourcingQuoteDO> mine, Map<Long, String> reviewers,
                                                          boolean quoted) {
        List<SourcingQuoteDO> working = mine.stream().filter(q -> q.getStatus() == InquiryConstants.QUOTE_DRAFT
                || q.getStatus() == InquiryConstants.QUOTE_PENDING_REVIEW).toList();
        SourcingQuoteDO rejected = working.stream()
                .filter(q -> q.getStatus() == InquiryConstants.QUOTE_DRAFT && StringUtils.hasText(q.getReviewNote()))
                .findFirst().orElse(null);
        SourcingQuoteDO approved = mine.stream().filter(q -> q.getStatus() == InquiryConstants.QUOTE_SUBMITTED).findFirst().orElse(null);
        SourcingQuoteDO basis = null;
        if (working.stream().anyMatch(q -> q.getStatus() == InquiryConstants.QUOTE_PENDING_REVIEW)) {
            vo.setReviewStatus(InquiryConstants.REVIEW_PENDING);
        } else if (rejected != null) {
            vo.setReviewStatus(InquiryConstants.REVIEW_REJECTED);
            vo.setReviewNote(rejected.getReviewNote());
            basis = rejected;
        } else if (approved != null) {
            vo.setReviewStatus(InquiryConstants.REVIEW_APPROVED);
            basis = approved;
        }
        if (basis != null) {
            vo.setReviewedByName(reviewers.get(basis.getReviewedBy()));
            vo.setReviewedAt(basis.getReviewedAt());
        }
        return working.isEmpty() || quoted && working.stream().allMatch(q -> Objects.equals(q.getSupplement(), 1)) ? mine : working;
    }

    /** 没有 AI 话术时的默认话术，沿用知识库的询价模版 */
    static String defaultScript(InquiryItemDO i) {
        String qty = i.getQuantity() + (StringUtils.hasText(i.getUnit()) ? i.getUnit() : "个");
        return "帮我查一下 " + i.getBrand() + " 的 " + i.getConfirmedModel() + "，要 " + qty + "，报不含税价，有货的话货期也说一下，谢谢。";
    }

    /** 货源搜索关键词；没有时退回到「精确型号」「品牌 + 型号」 */
    List<String> keywords(InquiryItemDO i) {
        List<String> list = new ArrayList<>();
        if (StringUtils.hasText(i.getSearchKeywords())) {
            try {
                list.addAll(objectMapper.readValue(i.getSearchKeywords(), new TypeReference<List<String>>() { }));
            } catch (JsonProcessingException e) {
                list.clear();
            }
        }
        if (list.isEmpty()) {
            list.add(i.getConfirmedModel());
            list.add(i.getBrand() + " " + i.getConfirmedModel());
        }
        return list;
    }

    private static MyQuoteVO toQuoteVo(SourcingQuoteDO q) {
        MyQuoteVO vo = new MyQuoteVO();
        vo.setId(q.getId());
        vo.setChannel(q.getChannel());
        vo.setShopName(q.getShopName());
        vo.setSupplierId(q.getSupplierId());
        vo.setUnitPrice(q.getUnitPrice());
        vo.setTaxIncluded(Objects.equals(q.getTaxIncluded(), 1));
        vo.setTaxRate(q.getTaxRate());
        vo.setItemCondition(q.getItemCondition());
        vo.setLeadTime(q.getLeadTime());
        vo.setNote(q.getNote());
        vo.setNoStock(Objects.equals(q.getNoStock(), 1));
        vo.setNoStockReason(q.getNoStockReason());
        vo.setFreeShipping(!Objects.equals(q.getFreeShipping(), 0));
        vo.setRecommended(Objects.equals(q.getRecommended(), 1));
        vo.setSupplement(Objects.equals(q.getSupplement(), 1));
        vo.setStatus(q.getStatus());
        vo.setReviewNote(q.getReviewNote());
        vo.setQuotedAt(q.getQuotedAt());
        return vo;
    }

    @Override
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public void saveQuotes(Long taskId, SaveQuotesRequest req) {
        Long me = me();
        SourcingTaskDO task = myTask(taskId);
        // 先锁询盘单行再写任何数据：多人比价同时提交时按同一顺序加锁，避免死锁
        progress.lock(task.getCustomerInquiryId());
        requireEditable(task, req.getItems().stream().map(ItemQuotesRequest::getItemId).toList());
        boolean submit = Boolean.TRUE.equals(req.getSubmit());
        List<QuoteDraft> drafts = new ArrayList<>();
        QuoteDictSnapshot.Dict reasons = null;
        for (ItemQuotesRequest item : req.getItems()) {
            if (Boolean.TRUE.equals(item.getNoStock())) {
                Integer reason = item.getNoStockReason() == null || item.getNoStockReason() == 0 ? null : item.getNoStockReason();
                if (reason == null && submit) {
                    throw new BizException("请选择无货原因");
                }
                if (reason != null) {
                    reasons = reasons == null ? quoteDicts.noStockReasons() : reasons;
                    if (!reasons.enabled().contains(reason)) {
                        throw new BizException("无货原因无效，请重新选择");
                    }
                }
                drafts.add(new QuoteDraft(item.getItemId(), true, InquiryConstants.CHANNEL_OTHER, "", null, null, false, null, 0, 0,
                        item.getNoStockNote(), false, true,
                        item.getNoStockAttachmentIds() == null ? List.of() : item.getNoStockAttachmentIds(), reason));
                continue;
            }
            for (QuoteEntryRequest q : item.getQuotes() == null ? List.<QuoteEntryRequest>of() : item.getQuotes()) {
                drafts.add(priced(item.getItemId(), q));
            }
        }
        List<Long> itemIds = req.getItems().stream().map(ItemQuotesRequest::getItemId).distinct().toList();
        boolean review = needsReview(me);
        // 本次涉及的型号，先清掉本人尚未提交的草稿；提交时连本人已提交的一起替换（修改回价），旧版本软删除并留痕。
        // 兼职采购提交时只替换草稿与待审核的记录，上次审核通过的版本保留到新版本审核通过（见 QuoteReviewServiceImpl）
        List<SourcingQuoteDO> replaced = submit && !review ? quoteMapper.selectList(new LambdaQueryWrapper<SourcingQuoteDO>()
                .eq(SourcingQuoteDO::getTaskId, taskId)
                .eq(SourcingQuoteDO::getQuotedBy, me)
                .eq(SourcingQuoteDO::getStatus, InquiryConstants.QUOTE_SUBMITTED)
                .in(SourcingQuoteDO::getInquiryItemId, itemIds)
                .isNull(SourcingQuoteDO::getDeletedAt)) : List.of();
        quoteMapper.update(new SourcingQuoteDO(), new LambdaUpdateWrapper<SourcingQuoteDO>()
                .eq(SourcingQuoteDO::getTaskId, taskId)
                .eq(SourcingQuoteDO::getQuotedBy, me)
                .in(SourcingQuoteDO::getStatus, !submit ? List.of(InquiryConstants.QUOTE_DRAFT)
                        : review ? List.of(InquiryConstants.QUOTE_DRAFT, InquiryConstants.QUOTE_PENDING_REVIEW)
                        : List.of(InquiryConstants.QUOTE_DRAFT, InquiryConstants.QUOTE_SUBMITTED))
                .in(SourcingQuoteDO::getInquiryItemId, itemIds)
                .isNull(SourcingQuoteDO::getDeletedAt)
                .set(SourcingQuoteDO::getDeletedAt, LocalDateTime.now()));
        writeQuotes(task, me, drafts, submit, InquiryConstants.ENTRY_ONLINE, null);
        updateLifecycles(task, req.getItems());
        updateActualModels(task, req.getItems());
        if (submit) {
            afterSubmit(task, me, itemIds);
            if (!replaced.isEmpty()) {
                QuoteDictSnapshot dicts = quoteDicts.snapshot();
                logService.recordOperateLog("我的询价任务", "修改回价",
                        Map.of("taskCode", task.getTaskCode(), "quotes", summaries(replaced, dicts)),
                        Map.of("taskCode", task.getTaskCode(), "quotes", summaries(quoteMapper.selectList(new LambdaQueryWrapper<SourcingQuoteDO>()
                                .eq(SourcingQuoteDO::getTaskId, taskId)
                                .eq(SourcingQuoteDO::getQuotedBy, me)
                                .eq(SourcingQuoteDO::getStatus, InquiryConstants.QUOTE_SUBMITTED)
                                .in(SourcingQuoteDO::getInquiryItemId, itemIds)
                                .isNull(SourcingQuoteDO::getDeletedAt)), dicts)));
            }
        }
    }

    private static QuoteDraft priced(Long itemId, QuoteEntryRequest q) {
        return new QuoteDraft(itemId, false, q.getChannel(), q.getShopName(), q.getSupplierId(), q.getUnitPrice(),
                Boolean.TRUE.equals(q.getTaxIncluded()), q.getTaxRate(), q.getItemCondition(), q.getLeadTime(), q.getNote(),
                Boolean.TRUE.equals(q.getRecommended()), !Boolean.FALSE.equals(q.getFreeShipping()),
                q.getAttachmentIds() == null ? List.of() : q.getAttachmentIds());
    }

    /**
     * 报价后补充新渠道价。事务边界：先锁询盘单，新记录、推荐标记、型号的回价状态与成本价同一事务；
     * 不改原有回价的内容，不改询盘、任务、报价单状态，也不改任务的提交时间（影响询价时效）。
     */
    @Override
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public void supplement(Long taskId, Long itemId, SupplementQuotesRequest req) {
        Long me = me();
        SourcingTaskDO task = lockForSupplement(taskId);
        InquiryItemDO item = supplementItem(task, itemId);
        List<QuoteDraft> drafts = req.getQuotes().stream().map(q -> priced(itemId, q)).toList();
        if (drafts.stream().filter(QuoteDraft::recommended).count() > 1) {
            throw new BizException(item.getConfirmedModel() + " 只能标一条推荐报价");
        }
        boolean review = needsReview(me);
        Map<Long, BigDecimal> before = costChanges.before(List.of(itemId));
        List<Long> reworked = List.of();
        if (review) {
            // 被退回的那份由这次提交替换；报给客户前留下的草稿、待审核回价已经不能再审，一并清掉
            reworked = quoteMapper.selectList(new LambdaQueryWrapper<SourcingQuoteDO>()
                            .select(SourcingQuoteDO::getId)
                            .eq(SourcingQuoteDO::getTaskId, taskId)
                            .eq(SourcingQuoteDO::getInquiryItemId, itemId)
                            .eq(SourcingQuoteDO::getQuotedBy, me)
                            .and(w -> w.eq(SourcingQuoteDO::getStatus, InquiryConstants.QUOTE_DRAFT)
                                    .or(x -> x.eq(SourcingQuoteDO::getStatus, InquiryConstants.QUOTE_PENDING_REVIEW)
                                            .eq(SourcingQuoteDO::getSupplement, 0)))
                            .isNull(SourcingQuoteDO::getDeletedAt))
                    .stream().map(SourcingQuoteDO::getId).toList();
            softDelete(reworked);
        } else if (drafts.stream().anyMatch(QuoteDraft::recommended)) {
            clearRecommended(taskId, itemId, me);
        }
        List<Long> ids = insertQuotes(task, me, drafts, true, InquiryConstants.ENTRY_ONLINE, null, reworked);
        productArchiver.sync(List.of(itemId));
        if (!review) {
            refreshSupplemented(task, item);
            costChanges.notifyChanged(task.getCustomerInquiryId(), before);
        }
        List<String> lines = summaries(quoteMapper.selectBatchIds(ids), quoteDicts.snapshot());
        logService.recordOperateLog("我的询价任务", "报价后补充", null, Map.of("taskCode", task.getTaskCode(), "quotes", lines));
        trail.record(task, task.getStatus(), task.getStatus(), "报价后补充", item.getConfirmedModel() + "，" + ids.size() + " 条"
                + (review ? "，待审核" : ""));
    }

    /** 删除本人补充的记录；删掉的是推荐报价时，在本人其余有效记录里按自动推荐规则重选 */
    @Override
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public void removeSupplement(Long taskId, Long itemId, Long quoteId) {
        Long me = me();
        SourcingTaskDO task = lockForSupplement(taskId);
        InquiryItemDO item = supplementItem(task, itemId);
        // 锁住这条记录再查引用，避免业务员正在取用
        SourcingQuoteDO q = quoteMapper.lockById(quoteId);
        if (q == null || !Objects.equals(q.getTaskId(), taskId) || !Objects.equals(q.getInquiryItemId(), itemId)
                || !Objects.equals(q.getQuotedBy(), me) || !removable(q)) {
            throw new BizException("只能删除自己在报价后补充的记录");
        }
        String usedBy = costQuoteUsage.quotationNos(List.of(quoteId)).get(quoteId);
        if (usedBy != null) {
            throw new BizException("报价单 " + usedBy + " 已取用这条回价，不能删除");
        }
        if (itemMapper.exists(new LambdaQueryWrapper<InquiryItemDO>()
                .eq(InquiryItemDO::getSelectedQuoteId, quoteId)
                .ne(InquiryItemDO::getId, itemId)
                .isNull(InquiryItemDO::getDeletedAt))) {
            throw new BizException("其他询盘已复用这条回价，不能删除");
        }
        Map<Long, BigDecimal> before = costChanges.before(List.of(itemId));
        softDelete(List.of(quoteId));
        if (Objects.equals(q.getRecommended(), 1)) {
            SourcingQuoteDO pick = PriceHistoryServiceImpl.pickDefault(quoteMapper.selectList(new LambdaQueryWrapper<SourcingQuoteDO>()
                    .eq(SourcingQuoteDO::getTaskId, taskId)
                    .eq(SourcingQuoteDO::getInquiryItemId, itemId)
                    .eq(SourcingQuoteDO::getQuotedBy, me)
                    .eq(SourcingQuoteDO::getStatus, InquiryConstants.QUOTE_SUBMITTED)
                    .isNull(SourcingQuoteDO::getDeletedAt)));
            if (pick != null) {
                quoteMapper.update(null, new LambdaUpdateWrapper<SourcingQuoteDO>()
                        .eq(SourcingQuoteDO::getId, pick.getId())
                        .set(SourcingQuoteDO::getRecommended, 1)
                        .set(SourcingQuoteDO::getUpdateTime, LocalDateTime.now()));
            }
        }
        if (q.getStatus() == InquiryConstants.QUOTE_SUBMITTED) {
            refreshSupplemented(task, item);
            costChanges.notifyChanged(task.getCustomerInquiryId(), before);
        }
        logService.recordOperateLog("我的询价任务", "删除补充的回价",
                Map.of("taskCode", task.getTaskCode(), "quotes", summaries(List.of(q), quoteDicts.snapshot())), null);
        trail.record(task, task.getStatus(), task.getStatus(), "删除补充的回价", item.getConfirmedModel());
    }

    /** 重算型号的回价状态与成本价；没回价就报出去的型号因此有了价格时，同步询盘的已回价数量 */
    private void refreshSupplemented(SourcingTaskDO task, InquiryItemDO item) {
        progress.refreshItems(List.of(item.getId()));
        if (Objects.equals(item.getQuoteStatus(), InquiryConstants.ITEM_PENDING)) {
            progress.refreshInquiry(task.getCustomerInquiryId());
        }
    }

    /** 审核时作废的留痕，不能删 */
    private static boolean removable(SourcingQuoteDO q) {
        return Objects.equals(q.getSupplement(), 1) && q.getDeletedAt() == null && q.getStatus() != InquiryConstants.QUOTE_VOIDED;
    }

    /** 本人的任务，锁询盘单后确认没有取消、不是历史迁移 */
    private SourcingTaskDO lockForSupplement(Long taskId) {
        SourcingTaskDO task = myTask(taskId);
        MigratedGuard.requireEditable(task.getMigrated());
        progress.lock(task.getCustomerInquiryId());
        CustomerInquiryDO inquiry = inquiryMapper.selectById(task.getCustomerInquiryId());
        if (inquiry == null || inquiry.getStatus() == InquiryConstants.STATUS_CANCELLED) {
            throw new BizException("询盘单已取消，不能再补充报价");
        }
        return task;
    }

    private InquiryItemDO supplementItem(SourcingTaskDO task, Long itemId) {
        InquiryItemDO item = itemMapper.selectById(itemId);
        if (item == null || item.getDeletedAt() != null || !Objects.equals(item.getSourcingTaskId(), task.getId())) {
            throw new BizException("型号不在这个询价任务里");
        }
        PostQuoteGate.State state = postQuoteGate.of(List.of(itemId)).get(itemId);
        if (state == null) {
            throw new BizException(item.getConfirmedModel() + " 还没报给客户，请直接修改回价");
        }
        if (!state.allowed()) {
            throw new BizException(item.getConfirmedModel() + " " + state.reason());
        }
        return item;
    }

    private void softDelete(List<Long> quoteIds) {
        if (quoteIds.isEmpty()) {
            return;
        }
        LocalDateTime now = LocalDateTime.now();
        quoteMapper.update(null, new LambdaUpdateWrapper<SourcingQuoteDO>()
                .in(SourcingQuoteDO::getId, quoteIds)
                .set(SourcingQuoteDO::getDeletedAt, now)
                .set(SourcingQuoteDO::getUpdateTime, now));
    }

    /** 取消本人在该型号上原有的推荐标记：推荐只能有一条，回价内容不动 */
    private void clearRecommended(Long taskId, Long itemId, Long quotedBy) {
        quoteMapper.update(null, new LambdaUpdateWrapper<SourcingQuoteDO>()
                .eq(SourcingQuoteDO::getTaskId, taskId)
                .eq(SourcingQuoteDO::getInquiryItemId, itemId)
                .eq(SourcingQuoteDO::getQuotedBy, quotedBy)
                .eq(SourcingQuoteDO::getRecommended, 1)
                .isNull(SourcingQuoteDO::getDeletedAt)
                .set(SourcingQuoteDO::getRecommended, 0)
                .set(SourcingQuoteDO::getUpdateTime, LocalDateTime.now()));
    }

    private static int taxRateOf(QuoteDraft d) {
        return d.taxRate() == null ? InquiryConstants.DEFAULT_TAX_RATE : d.taxRate();
    }

    /** 不含税价 = 含税价 ÷ (1 + 税率%)，中间按 10 位小数计算，最终两位小数 HALF_UP */
    static BigDecimal excludeTax(BigDecimal taxedPrice, int ratePercent) {
        BigDecimal divisor = BigDecimal.ONE.add(BigDecimal.valueOf(ratePercent).movePointLeft(2));
        return taxedPrice.divide(divisor, 10, RoundingMode.HALF_UP).setScale(2, RoundingMode.HALF_UP);
    }

    /** 询盘单已取消后整单只读；型号已报给客户（出现在已发送及之后的报价单中）后该型号只读 */
    private void requireEditable(SourcingTaskDO task, List<Long> itemIds) {
        CustomerInquiryDO inquiry = inquiryMapper.selectById(task.getCustomerInquiryId());
        if (inquiry != null && inquiry.getStatus() == InquiryConstants.STATUS_CANCELLED) {
            throw new BizException("询盘单已取消，回价不能再修改");
        }
        Set<Long> locked = quotationLocks.lockedItemIds(itemIds);
        if (!locked.isEmpty()) {
            String models = itemMapper.selectBatchIds(locked).stream().map(InquiryItemDO::getConfirmedModel).collect(Collectors.joining("、"));
            throw new BizException(models + " 已报给客户，回价不能再修改");
        }
    }

    @Override
    public PastePreviewVO pastePreview(Long taskId, String text) {
        myTask(taskId);
        List<InquiryItemDO> items = taskItems(taskId);
        Set<Long> locked = quotationLocks.lockedItemIds(items.stream().map(InquiryItemDO::getId).toList());
        QuoteTextParser.Result r = QuoteTextParser.parse(text, items.stream()
                .map(i -> new QuoteTextParser.Model(i.getId(), i.getConfirmedModel())).toList(), quoteDicts.snapshot());
        PastePreviewVO vo = new PastePreviewVO();
        vo.setCommon(r.common());
        vo.setRows(r.lines().stream().map(l -> {
            PastePreviewVO.Row row = new PastePreviewVO.Row();
            row.setRaw(l.raw());
            row.setItemId(l.itemId());
            row.setModel(l.model());
            row.setUnitPrice(l.unitPrice());
            row.setTaxIncluded(l.taxIncluded());
            row.setTaxRate(l.taxRate());
            row.setItemCondition(l.condition());
            row.setLeadTime(l.leadTime());
            row.setNote(l.note());
            row.setStatus(l.status().name());
            row.setLocked(l.itemId() != null && locked.contains(l.itemId()));
            return row;
        }).toList());
        return vo;
    }

    /** 留痕用的简要内容：型号、渠道、店铺、单价、货况、货期、是否推荐 / 无货 */
    private static List<String> summaries(List<SourcingQuoteDO> quotes, QuoteDictSnapshot dicts) {
        return quotes.stream().map(q -> Objects.equals(q.getNoStock(), 1)
                ? q.getModel() + " 无货 " + q.getNote()
                : String.join(" ", q.getModel(), InquiryConstants.CHANNELS.getOrDefault(q.getChannel(), ""), q.getShopName(),
                        "CNY " + q.getUnitPriceCny() + (Objects.equals(q.getTaxIncluded(), 1) ? "（含税价 CNY " + q.getUnitPrice() + "，税率 " + q.getTaxRate().stripTrailingZeros().toPlainString() + "%）" : ""),
                        dicts.conditions().label(q.getItemCondition()), dicts.leadTimes().label(q.getLeadTime()),
                        Objects.equals(q.getRecommended(), 1) ? "推荐" : "").trim()).toList();
    }

    @Override
    public void writeQuotes(SourcingTaskDO task, Long quotedBy, List<QuoteDraft> drafts, boolean submit, int entryMode, Long importId) {
        MigratedGuard.requireEditable(task.getMigrated());
        // 在线录入、本人导入、代导入都经过这里：调用方已锁询盘单，在锁内统一检查询盘取消与已报客户只读（BUS-015）
        requireEditable(task, drafts.stream().map(QuoteDraft::itemId).distinct().toList());
        insertQuotes(task, quotedBy, drafts, submit, entryMode, importId, null);
    }

    /**
     * 校验并写入询价记录，返回新记录 ID。
     *
     * @param reworked 不为 null 表示报价后补充：不自动推荐，附件只能是新上传的或来自这几条被替换的退回记录，
     *                 避免把已报给客户的回价上的附件移走
     */
    private List<Long> insertQuotes(SourcingTaskDO task, Long quotedBy, List<QuoteDraft> drafts, boolean submit, int entryMode,
                                    Long importId, List<Long> reworked) {
        boolean supplement = reworked != null;
        Map<Long, InquiryItemDO> items = taskItems(task.getId()).stream().collect(Collectors.toMap(InquiryItemDO::getId, i -> i));
        QuoteDictSnapshot dicts = quoteDicts.snapshot();
        LocalDateTime now = LocalDateTime.now();
        // 兼职采购不标推荐，推荐由审核人选定
        boolean review = needsReview(quotedBy);
        java.util.Set<QuoteDraft> recommended = review || supplement && drafts.stream().noneMatch(QuoteDraft::recommended)
                ? java.util.Set.of() : recommendedDrafts(drafts, items);
        String batch = java.util.UUID.randomUUID().toString();
        List<Long> inserted = new java.util.ArrayList<>();
        // 附件只能是新上传的，或本人在本任务的回价（含刚被新版本替换掉的）上原有的
        List<Long> ownQuoteIds = supplement ? reworked : drafts.stream().anyMatch(d -> !d.attachmentIds().isEmpty())
                ? quoteMapper.selectList(new LambdaQueryWrapper<SourcingQuoteDO>()
                        .select(SourcingQuoteDO::getId)
                        .eq(SourcingQuoteDO::getTaskId, task.getId())
                        .eq(SourcingQuoteDO::getQuotedBy, quotedBy)).stream().map(SourcingQuoteDO::getId).toList()
                : List.of();
        for (QuoteDraft d : drafts) {
            InquiryItemDO item = items.get(d.itemId());
            if (item == null) {
                throw new BizException("型号不属于这个询价任务，请刷新后再试");
            }
            if (!d.noStock()) {
                if (d.unitPrice() == null) {
                    throw new BizException(item.getConfirmedModel() + " 请填写单价，或勾选无货");
                }
                if (d.unitPrice().signum() < 0) {
                    throw new BizException("单价不能为负");
                }
                if (d.channel() == null || !InquiryConstants.CHANNELS.containsKey(d.channel())) {
                    throw new BizException(item.getConfirmedModel() + " 请选择渠道");
                }
                if (!dicts.conditions().acceptable(d.itemCondition())) {
                    throw new BizException(item.getConfirmedModel() + " 的货况不在可选值内，请从下拉中选择");
                }
                if (!dicts.leadTimes().acceptable(d.leadTime())) {
                    throw new BizException(item.getConfirmedModel() + " 的货期不在可选值内，请从下拉中选择");
                }
                if (d.taxIncluded() && !dicts.taxRates().enabled().contains(taxRateOf(d))) {
                    throw new BizException(item.getConfirmedModel() + " 的税率不在可选值内，请从下拉中选择");
                }
            }
            SupplierDO supplier = null;
            if (!d.noStock() && Objects.equals(d.channel(), InquiryConstants.CHANNEL_SUPPLIER)) {
                supplier = d.supplierId() == null ? null : supplierMapper.selectById(d.supplierId());
                if (supplier == null || supplier.getDeletedAt() != null || !Objects.equals(supplier.getTenantId(), task.getTenantId())) {
                    throw new BizException(item.getConfirmedModel() + " 渠道为供应商时，请从供应商列表中选择");
                }
            }
            SourcingQuoteDO q = new SourcingQuoteDO();
            q.setTenantId(task.getTenantId());
            q.setInquiryItemId(item.getId());
            q.setTaskId(task.getId());
            q.setCustomerInquiryId(task.getCustomerInquiryId());
            q.setBrand(item.getBrand());
            q.setBrandKey(item.getBrandKey());
            q.setModel(item.getConfirmedModel());
            q.setModelKey(item.getModelKey());
            q.setChannel(d.channel() == null ? InquiryConstants.CHANNEL_OTHER : d.channel());
            // 供应商渠道以供应商主数据的名称为准，避免手填的名称对不上
            q.setShopName(supplier != null ? text(supplier.getName(), 128) : text(d.shopName(), 128));
            q.setSupplierId(supplier != null ? supplier.getId() : null);
            q.setNoStock(d.noStock() ? 1 : 0);
            q.setNoStockReason(d.noStock() ? d.noStockReason() : null);
            q.setCurrencyCode(InquiryConstants.BASE_CURRENCY);
            if (!d.noStock()) {
                BigDecimal price = d.unitPrice().setScale(2, RoundingMode.HALF_UP);
                q.setUnitPrice(price);
                q.setExchangeRate(BigDecimal.ONE.setScale(6, RoundingMode.HALF_UP));
                // 本位币单价一律存不含税价：比价、采购成本价、询价记录最低价都按它
                q.setUnitPriceCny(d.taxIncluded() ? excludeTax(price, taxRateOf(d)) : price);
            }
            boolean taxed = !d.noStock() && d.taxIncluded();
            q.setTaxIncluded(taxed ? 1 : 0);
            q.setTaxRate(taxed ? BigDecimal.valueOf(taxRateOf(d)).setScale(2, RoundingMode.HALF_UP) : BigDecimal.ZERO.setScale(2));
            q.setItemCondition(d.noStock() || d.itemCondition() == null ? 0 : d.itemCondition());
            q.setLeadTime(d.noStock() || d.leadTime() == null ? 0 : d.leadTime());
            q.setFreeShipping(d.noStock() || d.freeShipping() ? 1 : 0);
            q.setNote(text(d.note(), 300));
            q.setRecommended(recommended.contains(d) ? 1 : 0);
            q.setQuotedBy(quotedBy);
            q.setQuotedAt(submit ? now : null);
            q.setStatus(submit ? submittedStatus(review) : InquiryConstants.QUOTE_DRAFT);
            q.setEntryMode(entryMode);
            q.setImportId(importId);
            q.setSubmitBatch(batch);
            q.setQuoteRound(Objects.requireNonNullElse(item.getQuoteRound(), 0));
            q.setSupplement(supplement ? 1 : 0);
            quoteMapper.insert(q);
            inserted.add(q.getId());
            if (!d.attachmentIds().isEmpty()) {
                attachmentService.reassign(AttachmentService.SOURCING_QUOTE, d.attachmentIds(), ownQuoteIds, q.getId());
            }
            // 回价图片进素材库「供方实拍」；被替换的旧回价上的图片随之移走
            media.indexSourcingQuote(q.getId(), q.getTenantId(), q.getBrand(), q.getModel());
            ownQuoteIds.forEach(old -> media.indexSourcingQuote(old, q.getTenantId(), q.getBrand(), q.getModel()));
        }
        if (submit && !review && !inserted.isEmpty()) {
            events.publishEvent(new SourcingQuoteEvent(task.getTenantId(), task.getId(), inserted, false));
        }
        return inserted;
    }

    /**
     * 每个型号本次的推荐报价：采购标了的用标的（最多一条）；都没标时按全新原装最低、其次最低价自动推荐。
     * 用对象身份比较，同样内容的两条也能区分。
     */
    private static java.util.Set<QuoteDraft> recommendedDrafts(List<QuoteDraft> drafts, Map<Long, InquiryItemDO> items) {
        java.util.Set<QuoteDraft> result = java.util.Collections.newSetFromMap(new java.util.IdentityHashMap<>());
        Map<Long, List<QuoteDraft>> byItem = drafts.stream().filter(d -> !d.noStock() && d.unitPrice() != null)
                .collect(Collectors.groupingBy(QuoteDraft::itemId, java.util.LinkedHashMap::new, Collectors.toList()));
        for (Map.Entry<Long, List<QuoteDraft>> e : byItem.entrySet()) {
            List<QuoteDraft> flagged = e.getValue().stream().filter(QuoteDraft::recommended).toList();
            if (flagged.size() > 1) {
                InquiryItemDO item = items.get(e.getKey());
                throw new BizException((item == null ? "" : item.getConfirmedModel() + " ") + "只能标一条推荐报价");
            }
            // 按不含税价比较，含税报价先换算
            Comparator<QuoteDraft> cheapest = Comparator.comparing(d -> d.taxIncluded() ? excludeTax(d.unitPrice(), taxRateOf(d)) : d.unitPrice());
            QuoteDraft pick = !flagged.isEmpty() ? flagged.get(0) : e.getValue().stream()
                    .filter(d -> Objects.equals(d.itemCondition(), InquiryConstants.CONDITION_NEW)).min(cheapest)
                    .orElseGet(() -> e.getValue().stream().min(cheapest).orElse(null));
            if (pick != null) {
                result.add(pick);
            }
        }
        return result;
    }

    /** 采购询价时顺手核实的生产状态写回型号明细；停产时记录替代型号，其余状态清空替代型号 */
    private void updateLifecycles(SourcingTaskDO task, List<ItemQuotesRequest> reqItems) {
        Map<Long, InquiryItemDO> items = taskItems(task.getId()).stream().collect(Collectors.toMap(InquiryItemDO::getId, i -> i));
        QuoteDictSnapshot.Dict lifecycles = null;
        for (ItemQuotesRequest r : reqItems) {
            InquiryItemDO item = items.get(r.getItemId());
            if (r.getLifecycle() == null || item == null) {
                continue;
            }
            if (lifecycles == null) {
                lifecycles = quoteDicts.snapshot().lifecycles();
            }
            if (!lifecycles.enabled().contains(r.getLifecycle())) {
                throw new BizException(item.getConfirmedModel() + " 的生产状态不在可选值内，请从下拉中选择");
            }
            String replacement = r.getLifecycle() == InquiryConstants.LIFECYCLE_DISCONTINUED
                    ? text(r.getReplacementModel(), 128) : "";
            if (Objects.equals(item.getLifecycle(), r.getLifecycle()) && Objects.equals(item.getReplacementModel(), replacement)) {
                continue;
            }
            // 只改这两列：InquiryItemDO 的所属任务、选定价格按「总是更新」配置，用半空对象 updateById 会把它们写成 NULL
            itemMapper.update(null, new LambdaUpdateWrapper<InquiryItemDO>()
                    .eq(InquiryItemDO::getId, item.getId())
                    .set(InquiryItemDO::getLifecycle, r.getLifecycle())
                    .set(InquiryItemDO::getReplacementModel, replacement)
                    .set(InquiryItemDO::getUpdateTime, LocalDateTime.now()));
        }
    }

    @Override
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public MyTaskItemVO saveActualModel(Long taskId, Long itemId, String actualModel) {
        SourcingTaskDO task = myTask(taskId);
        MigratedGuard.requireEditable(task.getMigrated());
        progress.lock(task.getCustomerInquiryId());
        CustomerInquiryDO inquiry = inquiryMapper.selectById(task.getCustomerInquiryId());
        if (inquiry != null && inquiry.getStatus() == InquiryConstants.STATUS_CANCELLED) {
            throw new BizException("询盘单已取消，不能修改");
        }
        if (taskItems(taskId).stream().noneMatch(i -> i.getId().equals(itemId))) {
            throw new BizException("型号不在这个询价任务里");
        }
        ItemQuotesRequest r = new ItemQuotesRequest();
        r.setItemId(itemId);
        r.setActualModel(actualModel == null ? "" : actualModel);
        updateActualModels(task, List.of(r));
        InquiryItemDO item = itemMapper.selectById(itemId);
        MyTaskItemVO vo = new MyTaskItemVO();
        vo.setId(item.getId());
        vo.setItemRemark(Objects.requireNonNullElse(item.getRemark(), ""));
        vo.setModel(item.getConfirmedModel());
        vo.setActualModel(item.getActualModel());
        vo.setActualModelBy(item.getActualModelBy());
        vo.setActualModelAt(item.getActualModelAt());
        vo.setArchiveStatus(item.getArchiveStatus());
        vo.setArchiveStatusName(com.zhul.erp.modules.product.candidate.constants.CandidateConstants.ARCHIVE_NAMES.get(item.getArchiveStatus()));
        vo.setProductId(item.getProductId());
        return vo;
    }

    /** 采购回填的真实型号写回型号明细：经 {@link ActualModels} 记录修改人、重新建档并同步下游单据 */
    private void updateActualModels(SourcingTaskDO task, List<ItemQuotesRequest> reqItems) {
        Map<Long, String> values = new HashMap<>();
        for (ItemQuotesRequest r : reqItems) {
            if (r.getActualModel() != null) {
                values.put(r.getItemId(), r.getActualModel());
            }
        }
        if (values.isEmpty()) {
            return;
        }
        actualModels.save(taskItems(task.getId()), values);
    }

    /** 调用方须已在同一事务内 {@code progress.lock} 询盘单 */
    @Override
    public void afterSubmit(SourcingTaskDO task, Long quotedBy, List<Long> itemIds) {
        // 本人在这些型号上的草稿随提交一并转为已提交，并记下型号当前的询价轮次
        for (InquiryItemDO item : itemMapper.selectBatchIds(itemIds)) {
            quoteMapper.update(new SourcingQuoteDO(), new LambdaUpdateWrapper<SourcingQuoteDO>()
                    .eq(SourcingQuoteDO::getTaskId, task.getId())
                    .eq(SourcingQuoteDO::getQuotedBy, quotedBy)
                    .eq(SourcingQuoteDO::getStatus, InquiryConstants.QUOTE_DRAFT)
                    .eq(SourcingQuoteDO::getInquiryItemId, item.getId())
                    .isNull(SourcingQuoteDO::getDeletedAt)
                    .set(SourcingQuoteDO::getStatus, submittedStatus(needsReview(quotedBy)))
                    .set(SourcingQuoteDO::getReviewNote, "")
                    .set(SourcingQuoteDO::getQuoteRound, Objects.requireNonNullElse(item.getQuoteRound(), 0))
                    .set(SourcingQuoteDO::getQuotedAt, LocalDateTime.now()));
        }
        progress.refreshItems(itemIds);
        // 有货回价提升商品候选的可信度
        productArchiver.sync(itemIds);
        progress.refreshTask(task.getId());
        progress.refreshInquiry(task.getCustomerInquiryId());
        assigneeMapper.update(new SourcingTaskAssigneeDO(), new LambdaUpdateWrapper<SourcingTaskAssigneeDO>()
                .eq(SourcingTaskAssigneeDO::getTaskId, task.getId())
                .eq(SourcingTaskAssigneeDO::getAssigneeId, quotedBy)
                .eq(SourcingTaskAssigneeDO::getActive, 1)
                .set(SourcingTaskAssigneeDO::getSubmittedAt, LocalDateTime.now()));
    }

    /**
     * 按型号退回：待询价的型号一定交出，无货、有价的型号按 itemIds 一起交出；已报给客户的型号不能交出。
     * 交出的型号开始新一轮，上一轮记录保留。只有自己在询价时任务回到待分配池（超时重新计时、不触发规则分配）；
     * 多人比价时只退出自己，任务回到询价中由其他人继续。原因为「型号存疑」时给询盘单打上待核实标记。
     * 事务边界：先锁询盘单，型号、转出记录、分配、任务、询盘状态同一事务；不改报价单，草稿成本价由业务员重新取。
     */
    @Override
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public void returnTask(Long taskId, ReturnTaskRequest req) {
        Long me = me();
        SourcingTaskDO task = myTask(taskId);
        MigratedGuard.requireEditable(task.getMigrated());
        if (task.getStatus() != InquiryConstants.TASK_SOURCING && task.getStatus() != InquiryConstants.TASK_DONE) {
            throw new BizException("只有询价中或已回价的任务可以退回");
        }
        if (!InquiryConstants.RETURN_REASONS.containsKey(req.getReason())) {
            throw new BizException("请选择退回原因");
        }
        progress.lock(task.getCustomerInquiryId());
        CustomerInquiryDO inquiry = inquiryMapper.selectById(task.getCustomerInquiryId());
        if (inquiry == null || inquiry.getStatus() == InquiryConstants.STATUS_CANCELLED) {
            throw new BizException("询盘单已取消，不能退回");
        }
        if (hasPendingReview(taskId)) {
            throw new BizException("这个任务还有回价在等审核，审核后再退回");
        }
        List<InquiryItemDO> items = taskItems(taskId);
        Set<Long> selected = req.getItemIds() == null ? Set.of() : new HashSet<>(req.getItemIds());
        Set<Long> known = items.stream().map(InquiryItemDO::getId).collect(Collectors.toSet());
        if (!known.containsAll(selected)) {
            throw new BizException("型号不属于这个询价任务，请刷新后再试");
        }
        Set<Long> locked = quotationLocks.lockedItemIds(known);
        List<String> lockedSelected = items.stream().filter(i -> selected.contains(i.getId()) && locked.contains(i.getId()))
                .map(InquiryItemDO::getConfirmedModel).toList();
        if (!lockedSelected.isEmpty()) {
            throw new BizException(String.join("、", lockedSelected) + " 已报给客户，不能交出");
        }
        List<InquiryItemDO> handed = items.stream().filter(i -> !locked.contains(i.getId())
                && !Objects.equals(i.getPriceSource(), InquiryConstants.PRICE_SOURCE_HISTORY)
                && (Objects.equals(i.getQuoteStatus(), InquiryConstants.ITEM_PENDING) || selected.contains(i.getId()))).toList();
        if (handed.isEmpty()) {
            throw new BizException("没有可以交出的型号");
        }
        for (InquiryItemDO i : handed) {
            int round = Objects.requireNonNullElse(i.getQuoteRound(), 0);
            SourcingItemHandoffDO h = new SourcingItemHandoffDO();
            h.setTenantId(task.getTenantId());
            h.setInquiryItemId(i.getId());
            h.setTaskId(taskId);
            h.setFromUserId(me);
            h.setQuoteRound(round);
            h.setReason(req.getReason());
            handoffMapper.insert(h);
            itemMapper.update(null, new LambdaUpdateWrapper<InquiryItemDO>()
                    .eq(InquiryItemDO::getId, i.getId())
                    .set(InquiryItemDO::getQuoteRound, round + 1)
                    .set(InquiryItemDO::getUpdateTime, LocalDateTime.now()));
        }
        progress.refreshItems(handed.stream().map(InquiryItemDO::getId).toList());

        long others = assigneeMapper.selectCount(new LambdaQueryWrapper<SourcingTaskAssigneeDO>()
                .eq(SourcingTaskAssigneeDO::getTaskId, taskId)
                .eq(SourcingTaskAssigneeDO::getActive, 1)
                .ne(SourcingTaskAssigneeDO::getAssigneeId, me));
        assigneeMapper.update(new SourcingTaskAssigneeDO(), new LambdaUpdateWrapper<SourcingTaskAssigneeDO>()
                .eq(SourcingTaskAssigneeDO::getTaskId, taskId)
                .eq(SourcingTaskAssigneeDO::getAssigneeId, me)
                .eq(SourcingTaskAssigneeDO::getActive, 1)
                .set(SourcingTaskAssigneeDO::getActive, 0));
        LocalDateTime now = LocalDateTime.now();
        // 只有自己在询价、原因为型号存疑时进入「已退回」，等业务员核实型号后再回到待分配（12-04 反馈第 3 条）
        boolean awaitVerify = others == 0 && req.getReason() == InquiryConstants.RETURN_MODEL_DOUBT;
        LambdaUpdateWrapper<SourcingTaskDO> update = new LambdaUpdateWrapper<SourcingTaskDO>()
                .eq(SourcingTaskDO::getId, taskId)
                .set(SourcingTaskDO::getAwaitingVerify, awaitVerify ? 1 : 0)
                .set(SourcingTaskDO::getReturnReason, req.getReason())
                .set(SourcingTaskDO::getReturnNote, text(req.getNote(), 300))
                .set(SourcingTaskDO::getReturnedBy, me)
                .set(SourcingTaskDO::getReturnedAt, now)
                .set(SourcingTaskDO::getSalesHandling, 0)
                .set(SourcingTaskDO::getCompletedAt, null)
                .set(SourcingTaskDO::getUpdateTime, now);
        if (others == 0) {
            update.set(SourcingTaskDO::getStatus, InquiryConstants.TASK_UNASSIGNED)
                    .set(SourcingTaskDO::getFirstAssignedAt, null)
                    .set(SourcingTaskDO::getPoolEnteredAt, now)
                    .set(SourcingTaskDO::getDeferUntil, null)
                    .set(SourcingTaskDO::getDeferReason, "")
                    .set(SourcingTaskDO::getDeferBy, null)
                    .set(SourcingTaskDO::getDeferTime, null);
        } else {
            update.set(SourcingTaskDO::getStatus, InquiryConstants.TASK_SOURCING);
        }
        taskMapper.update(null, update);
        int to = awaitVerify ? com.zhul.erp.modules.inquiry.sourcing.support.TaskTrail.RETURNED
                : others == 0 ? InquiryConstants.TASK_UNASSIGNED : InquiryConstants.TASK_SOURCING;
        String reasonName = InquiryConstants.RETURN_REASONS.get(req.getReason());
        trail.record(task, task.getStatus(), to, others == 0 ? "退回：" + reasonName : "退出比价：" + reasonName,
                text(req.getNote(), 300));
        backToSourcingIfOpen(task.getCustomerInquiryId());
        if (others == 0 && !awaitVerify) {
            notices.pool(task.getCustomerInquiryId());
        }
        if (req.getReason() == InquiryConstants.RETURN_MODEL_DOUBT) {
            notices.modelDoubt(task, inquiry, handed, req.getNote());
            CustomerInquiryDO patch = new CustomerInquiryDO();
            patch.setId(task.getCustomerInquiryId());
            patch.setNeedsReview(1);
            inquiryMapper.updateById(patch);
        }
        logService.recordOperateLog("我的询价", "按型号退回", null, Map.of("taskCode", task.getTaskCode(),
                "reason", InquiryConstants.RETURN_REASONS.get(req.getReason()), "items", handed.size()));
    }

    @Override
    public ReturnPreviewVO returnPreview(Long taskId) {
        Long me = me();
        SourcingTaskDO task = myTask(taskId);
        List<InquiryItemDO> items = taskItems(taskId);
        Set<Long> ids = items.stream().map(InquiryItemDO::getId).collect(Collectors.toCollection(LinkedHashSet::new));
        Map<Long, List<QuotationDO>> locking = quotationLocks.quotationsByItem(ids, QuotationConstants.ITEM_LOCKING_STATUSES);
        Map<Long, List<SourcingQuoteDO>> mine = mySubmitted(taskId, me);
        boolean hidePrice = lookups.isPartTime(me);
        Map<Long, SourcingQuoteDO> selected = new HashMap<>();
        List<Long> selectedIds = items.stream().map(InquiryItemDO::getSelectedQuoteId).filter(Objects::nonNull).toList();
        if (!hidePrice && !selectedIds.isEmpty()) {
            quoteMapper.selectBatchIds(selectedIds).forEach(q -> selected.put(q.getId(), q));
        }
        List<ReturnPreviewVO.Row> rows = new ArrayList<>(items.size());
        for (InquiryItemDO i : items) {
            ReturnPreviewVO.Row r = new ReturnPreviewVO.Row();
            List<QuotationDO> locks = locking.get(i.getId());
            r.setItemId(i.getId());
            r.setModel(i.getConfirmedModel());
            r.setQuantity(i.getQuantity());
            r.setQuoteStatus(i.getQuoteStatus());
            r.setLocked(locks != null);
            r.setLockedQuotationNo(locks == null ? null : locks.get(0).getQuotationNo());
            r.setMust(locks == null && Objects.equals(i.getQuoteStatus(), InquiryConstants.ITEM_PENDING));
            r.setCheckedChannels(mine.getOrDefault(i.getId(), List.of()).stream()
                    // 无货记录没有渠道，只有说明
                    .map(q -> Objects.equals(q.getNoStock(), 1) ? q.getNote() : InquiryConstants.CHANNELS.get(q.getChannel()))
                    .filter(StringUtils::hasText).distinct()
                    .collect(Collectors.joining("、")));
            SourcingQuoteDO cost = selected.get(i.getSelectedQuoteId());
            if (cost != null) {
                r.setUnitPriceCny(cost.getUnitPriceCny());
                r.setCurrencyCode(cost.getCurrencyCode());
            }
            rows.add(r);
        }
        List<Long> open = ids.stream().filter(id -> !locking.containsKey(id)).toList();
        Map<Long, String> models = items.stream().collect(Collectors.toMap(InquiryItemDO::getId, InquiryItemDO::getConfirmedModel));
        Map<String, List<String>> drafts = new LinkedHashMap<>();
        quotationLocks.quotationsByItem(open, List.of(QuotationConstants.STATUS_DRAFT)).forEach((itemId, qs) -> qs.forEach(q ->
                drafts.computeIfAbsent(q.getQuotationNo(), k -> new ArrayList<>()).add(models.get(itemId))));
        ReturnPreviewVO vo = new ReturnPreviewVO();
        vo.setPendingReview(hasPendingReview(task.getId()));
        vo.setOthersActive(assigneeMapper.selectCount(new LambdaQueryWrapper<SourcingTaskAssigneeDO>()
                .eq(SourcingTaskAssigneeDO::getTaskId, taskId)
                .eq(SourcingTaskAssigneeDO::getActive, 1)
                .ne(SourcingTaskAssigneeDO::getAssigneeId, me)) > 0);
        vo.setRows(rows);
        vo.setDrafts(drafts.entrySet().stream().map(e -> new WithdrawPreviewVO.DraftQuotation(e.getKey(), e.getValue())).toList());
        return vo;
    }

    private boolean hasPendingReview(Long taskId) {
        return quoteMapper.selectCount(new LambdaQueryWrapper<SourcingQuoteDO>()
                .eq(SourcingQuoteDO::getTaskId, taskId)
                .eq(SourcingQuoteDO::getStatus, InquiryConstants.QUOTE_PENDING_REVIEW)
                .isNull(SourcingQuoteDO::getDeletedAt)) > 0;
    }

    /** 重算询盘进度；还有待询价的型号时，可报价的询盘回到询价中 */
    private void backToSourcingIfOpen(Long inquiryId) {
        progress.refreshInquiry(inquiryId);
        CustomerInquiryDO after = inquiryMapper.selectById(inquiryId);
        if (after.getStatus() == InquiryConstants.STATUS_READY_TO_QUOTE && after.getPricedItemCount() < after.getTotalItemCount()) {
            CustomerInquiryDO patch = new CustomerInquiryDO();
            patch.setId(after.getId());
            patch.setStatus(InquiryConstants.STATUS_SOURCING);
            inquiryMapper.updateById(patch);
        }
    }

    /** 本人在这个任务里已提交（含待审核）的回价，按型号分组 */
    private Map<Long, List<SourcingQuoteDO>> mySubmitted(Long taskId, Long me) {
        return quoteMapper.selectList(new LambdaQueryWrapper<SourcingQuoteDO>()
                        .eq(SourcingQuoteDO::getTaskId, taskId)
                        .eq(SourcingQuoteDO::getQuotedBy, me)
                        .in(SourcingQuoteDO::getStatus, InquiryConstants.QUOTE_SUBMITTED, InquiryConstants.QUOTE_PENDING_REVIEW)
                        .isNull(SourcingQuoteDO::getDeletedAt))
                .stream().collect(Collectors.groupingBy(SourcingQuoteDO::getInquiryItemId));
    }

    @Override
    public WithdrawPreviewVO withdrawPreview(Long taskId) {
        SourcingTaskDO task = myTask(taskId);
        Map<Long, InquiryItemDO> items = taskItems(task.getId()).stream().collect(Collectors.toMap(InquiryItemDO::getId, i -> i));
        Set<Long> mine = new LinkedHashSet<>(mySubmitted(taskId, me()).keySet());
        mine.retainAll(items.keySet());
        Map<Long, List<QuotationDO>> locking = quotationLocks.quotationsByItem(mine, QuotationConstants.ITEM_LOCKING_STATUSES);
        List<Long> open = mine.stream().filter(id -> !locking.containsKey(id)).toList();
        Map<String, List<String>> drafts = new LinkedHashMap<>();
        quotationLocks.quotationsByItem(open, List.of(QuotationConstants.STATUS_DRAFT)).forEach((itemId, qs) -> qs.forEach(q ->
                drafts.computeIfAbsent(q.getQuotationNo(), k -> new ArrayList<>()).add(items.get(itemId).getConfirmedModel())));
        WithdrawPreviewVO vo = new WithdrawPreviewVO();
        vo.setModels(open.stream().map(id -> items.get(id).getConfirmedModel()).toList());
        vo.setLocked(locking.entrySet().stream().map(e -> new WithdrawPreviewVO.Locked(items.get(e.getKey()).getConfirmedModel(),
                e.getValue().get(0).getQuotationNo())).toList());
        vo.setDrafts(drafts.entrySet().stream().map(e -> new WithdrawPreviewVO.DraftQuotation(e.getKey(), e.getValue())).toList());
        return vo;
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void withdraw(Long taskId) {
        Long me = me();
        SourcingTaskDO task = myTask(taskId);
        if (task.getStatus() != InquiryConstants.TASK_DONE) {
            throw new BizException("只有已回价的任务可以撤回回价");
        }
        progress.lock(task.getCustomerInquiryId());
        CustomerInquiryDO inquiry = inquiryMapper.selectById(task.getCustomerInquiryId());
        if (inquiry == null || inquiry.getStatus() == InquiryConstants.STATUS_CANCELLED) {
            throw new BizException("询盘单已取消，回价不能再撤回");
        }
        Set<Long> taskItemIds = taskItems(taskId).stream().map(InquiryItemDO::getId).collect(Collectors.toSet());
        Map<Long, List<SourcingQuoteDO>> mine = mySubmitted(taskId, me);
        mine.keySet().retainAll(taskItemIds);
        Set<Long> locked = quotationLocks.lockedItemIds(mine.keySet());
        List<Long> open = mine.keySet().stream().filter(id -> !locked.contains(id)).toList();
        if (open.isEmpty()) {
            throw new BizException(mine.isEmpty() ? "这个任务里没有你提交的回价" : "型号都已报给客户，回价不能撤回");
        }
        List<Long> quoteIds = open.stream().flatMap(id -> mine.get(id).stream()).map(SourcingQuoteDO::getId).toList();
        quoteMapper.update(new SourcingQuoteDO(), new LambdaUpdateWrapper<SourcingQuoteDO>()
                .in(SourcingQuoteDO::getId, quoteIds)
                .set(SourcingQuoteDO::getStatus, InquiryConstants.QUOTE_DRAFT)
                .set(SourcingQuoteDO::getUpdateTime, LocalDateTime.now()));
        progress.refreshItems(open);
        events.publishEvent(new SourcingQuoteEvent(task.getTenantId(), taskId, quoteIds, true));
        boolean pending = itemMapper.selectCount(new LambdaQueryWrapper<InquiryItemDO>()
                .eq(InquiryItemDO::getSourcingTaskId, taskId)
                .eq(InquiryItemDO::getQuoteStatus, InquiryConstants.ITEM_PENDING)
                .isNull(InquiryItemDO::getDeletedAt)) > 0;
        if (pending) {
            taskMapper.update(null, new LambdaUpdateWrapper<SourcingTaskDO>()
                    .eq(SourcingTaskDO::getId, taskId)
                    .set(SourcingTaskDO::getStatus, InquiryConstants.TASK_SOURCING)
                    .set(SourcingTaskDO::getCompletedAt, null)
                    .set(SourcingTaskDO::getUpdateTime, LocalDateTime.now()));
            if (task.getStatus() == InquiryConstants.TASK_DONE) {
                trail.record(task, InquiryConstants.TASK_DONE, InquiryConstants.TASK_SOURCING, "撤回回价", "");
            }
        }
        backToSourcingIfOpen(task.getCustomerInquiryId());
        logService.recordOperateLog("我的询价", "撤回回价", null, Map.of("taskCode", task.getTaskCode(),
                "items", open.size()));
    }

    @Override
    public com.zhul.erp.modules.inquiry.sourcing.dto.TaskNameplatesVO nameplates(Long taskId) {
        return taskNameplates.of(myTask(taskId));
    }

    @Override
    public com.zhul.erp.framework.storage.FileStorageService.FileLink nameplateLink(Long taskId, Long attachmentId, boolean download) {
        return taskNameplates.link(myTask(taskId), attachmentId, download);
    }

    @Override
    public SourcingTaskDO myTask(Long taskId) {
        Long me = me();
        SourcingTaskDO task = taskId == null ? null : taskMapper.selectById(taskId);
        boolean mine = task != null && task.getDeletedAt() == null && Objects.equals(task.getTenantId(), tenantId())
                && activeOf(me).stream().anyMatch(a -> a.getTaskId().equals(taskId));
        if (!mine || task.getStatus() == InquiryConstants.TASK_CANCELLED) {
            throw new BizException("询价任务不存在");
        }
        return task;
    }

    private List<SourcingTaskAssigneeDO> activeOf(Long me) {
        return assigneeMapper.selectList(new LambdaQueryWrapper<SourcingTaskAssigneeDO>()
                .eq(SourcingTaskAssigneeDO::getTenantId, tenantId())
                .eq(SourcingTaskAssigneeDO::getAssigneeId, me)
                .eq(SourcingTaskAssigneeDO::getActive, 1)
                .isNull(SourcingTaskAssigneeDO::getDeletedAt));
    }

    List<InquiryItemDO> taskItems(Long taskId) {
        return itemMapper.selectList(new LambdaQueryWrapper<InquiryItemDO>()
                .eq(InquiryItemDO::getSourcingTaskId, taskId)
                .isNull(InquiryItemDO::getDeletedAt)
                .orderByAsc(InquiryItemDO::getLineNo));
    }

    /** 兼职采购的回价须经采购负责人审核 */
    private boolean needsReview(Long quotedBy) {
        return lookups.isPartTime(quotedBy);
    }

    private static int submittedStatus(boolean review) {
        return review ? InquiryConstants.QUOTE_PENDING_REVIEW : InquiryConstants.QUOTE_SUBMITTED;
    }

    private Long me() {
        Long me = currentUser.resolve();
        if (me == null) {
            throw new BizException("当前账号没有对应的用户");
        }
        return me;
    }

    private static String text(String s, int max) {
        if (s == null) {
            return "";
        }
        String t = s.trim();
        return t.length() > max ? t.substring(0, max) : t;
    }

    private static int tenantId() {
        Integer t = TenantContext.getTenantId();
        return t == null ? 0 : t;
    }


    private static void applyBrief(MyTaskVO vo, InquiryLookups.InquiryBrief b) {
        if (b == null) {
            return;
        }
        vo.setSalesId(b.salesId());
        vo.setSalesName(b.salesName());
        vo.setLevel(b.level());
        vo.setCustomerType(b.customerType());
        vo.setCustomerName(b.customerName());
        vo.setQuoteDeadline(b.quoteDeadline());
        vo.setEditable(b.inquiryStatus() == null || b.inquiryStatus() != InquiryConstants.STATUS_CANCELLED);
    }
}
