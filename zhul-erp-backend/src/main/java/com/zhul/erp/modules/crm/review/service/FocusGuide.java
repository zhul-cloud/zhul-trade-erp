package com.zhul.erp.modules.crm.review.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.crm.followup.constants.FollowupConstants;
import com.zhul.erp.modules.crm.followup.dto.EvidenceRow;
import com.zhul.erp.modules.crm.followup.dto.SopCardVO;
import com.zhul.erp.modules.crm.followup.entity.CustomerFollowupDO;
import com.zhul.erp.modules.crm.followup.entity.FollowupItemDO;
import com.zhul.erp.modules.crm.followup.repository.CustomerFollowupMapper;
import com.zhul.erp.modules.crm.followup.repository.FollowupItemMapper;
import com.zhul.erp.modules.crm.followup.service.FollowupService;
import com.zhul.erp.modules.crm.followup.support.Cadence;
import com.zhul.erp.modules.crm.followup.support.FollowupEvidence;
import com.zhul.erp.modules.crm.followup.support.FollowupSettings;
import com.zhul.erp.modules.crm.followup.support.FollowupSync;
import com.zhul.erp.modules.crm.review.constants.ReviewConstants;
import com.zhul.erp.modules.crm.review.dto.ItemEvidence;
import com.zhul.erp.modules.crm.review.dto.MyPlanVO;
import com.zhul.erp.modules.crm.review.entity.ChatReviewDO;
import com.zhul.erp.modules.crm.review.entity.ReviewItemDO;
import com.zhul.erp.modules.crm.review.entity.ReviewPlanDO;
import com.zhul.erp.modules.crm.review.repository.ChatReviewMapper;
import com.zhul.erp.modules.crm.review.repository.ReviewItemMapper;
import com.zhul.erp.modules.crm.review.support.ReviewJson;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.time.LocalDateTime;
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

/** 重点客户的说明（spec crm/sales-day「重点客户的说明」）：为什么是今天、怎么聊、现在到哪一步。一次查一批 */
@Component
@RequiredArgsConstructor
class FocusGuide {

    private final FollowupItemMapper followupMapper;
    private final CustomerFollowupMapper recordMapper;
    private final ReviewItemMapper reviewItemMapper;
    private final ChatReviewMapper chatReviewMapper;
    private final FollowupService followups;
    private final FollowupSync sync;
    private final FollowupSettings settings;
    private final FollowupEvidence evidence;
    private final PlanJudge judge;
    private final ReviewJson json;

    /** 计划 → 说明 */
    Map<Long, MyPlanVO.Focus> of(Long me, List<ReviewPlanDO> plans, LocalDateTime now) {
        Set<Long> customers = plans.stream().flatMap(p -> json.readIds(p.getCustomerIds()).stream()).collect(Collectors.toSet());
        Map<Long, FollowupItemDO> targets = targets(customers);
        Map<Long, CustomerFollowupDO> lasts = lasts(targets.values());
        Map<String, SopCardVO.Blocker> blockers = followups.blockerVos(FollowupConstants.BOARD_SALES).stream()
                .collect(Collectors.toMap(SopCardVO.Blocker::getCode, Function.identity(), (a, b) -> a));
        Map<String, Map<String, String>> actions = sync.defaultActions();
        FollowupSettings.Params params = settings.params(TenantContext.getTenantId());
        Map<Long, ItemEvidence> sources = sources(plans);
        Map<Long, List<ChatReviewDO>> coached = customers.isEmpty() ? Map.of() : chatReviewMapper.selectList(
                new LambdaQueryWrapper<ChatReviewDO>().eq(ChatReviewDO::getUploaderId, me).in(ChatReviewDO::getCustomerId, customers)
                        .isNull(ChatReviewDO::getDeletedAt).orderByDesc(ChatReviewDO::getId)
                        .ge(ChatReviewDO::getCreateTime, earliest(plans, now)))
                .stream().collect(Collectors.groupingBy(ChatReviewDO::getCustomerId));
        Set<Long> confirmed = confirmed(coached.values().stream().flatMap(List::stream).map(ChatReviewDO::getUploadId).toList());
        List<EvidenceRow> chats = evidence.find(customers, List.of(me), null, now, now).stream()
                .filter(e -> e.getType() == FollowupEvidence.CHAT).toList();

        Map<Long, MyPlanVO.Focus> out = new HashMap<>();
        for (ReviewPlanDO p : plans) {
            List<Long> ids = json.readIds(p.getCustomerIds());
            Long c = ids.isEmpty() ? 0L : ids.get(0);
            MyPlanVO.Focus f = new MyPlanVO.Focus();
            f.setSource(p.getSource());
            ItemEvidence why = p.getDetail() != null ? json.evidence(p.getDetail()) : sources.get(p.getItemId());
            if (why != null) {
                f.setReason(why.getText());
                f.setDoc(why.getDocs().isEmpty() ? null : why.getDocs().get(0));
                f.setOverdue(f.getDoc() != null && f.getDoc().getOverdueDays() != null);
            }
            FollowupItemDO t = targets.get(c);
            if (t != null) {
                SopCardVO.Blocker b = blockers.get(t.getBlockerCode());
                f.setBlockerName(b == null ? null : b.getName());
                f.setHow(b != null && !b.getPlaybook().isEmpty() ? b.getPlaybook().get(0)
                        : Cadence.action(t.getStageGroup(), t.getStageCode(), t.getCadenceFrom() == null ? now.toLocalDate() : t.getCadenceFrom(),
                                now.toLocalDate(), params, actions));
                CustomerFollowupDO last = lasts.get(t.getLastFollowupId());
                f.setLastNext(last == null || last.getNextAction() == null || last.getNextAction().isBlank() ? null : last.getNextAction());
            }
            state(f, p, c, coached.getOrDefault(c, List.of()), confirmed, chats, now);
            out.put(p.getId(), f);
        }
        return out;
    }

    /** 现在到哪一步：凭据、口头记录、以前的聊天、今天不联系、结果页 */
    private void state(MyPlanVO.Focus f, ReviewPlanDO p, Long customer, List<ChatReviewDO> coached, Set<Long> confirmed,
                       List<EvidenceRow> chats, LocalDateTime now) {
        boolean done = p.getStatus() == ReviewConstants.PLAN_DONE;
        f.setEvidenceType(done ? p.getEvidenceType() : FollowupEvidence.NONE);
        if (!done && p.getSkipReason() > 0) {
            f.setSkipReason(p.getSkipReason());
            f.setSkipText(ReviewGenerator.skipText(p));
            f.setSkipUntil(p.getSkipUntil());
            f.setSkipNote(p.getSkipNote());
        }
        if (p.getEffectiveAt() == null) {
            return;
        }
        coached.stream().filter(x -> !x.getCreateTime().isBefore(p.getEffectiveAt())).findFirst()
                .ifPresent(x -> f.setCoach(new MyPlanVO.Coach(x.getUploadId(), x.getStatus(), confirmed.contains(x.getUploadId()))));
        if (!done) {
            f.setOral(judge.oral(p, now));
            LocalDate from = p.getEffectiveAt().toLocalDate();
            chats.stream().filter(e -> e.getCustomerId().equals(customer) && !e.getAt().isBefore(p.getEffectiveAt())
                            && e.getDay().isBefore(from))
                    .map(EvidenceRow::getDay).max(LocalDate::compareTo).ifPresent(f::setOldChatDay);
        }
    }

    private static LocalDateTime earliest(List<ReviewPlanDO> plans, LocalDateTime now) {
        return plans.stream().map(ReviewPlanDO::getEffectiveAt).filter(Objects::nonNull).min(LocalDateTime::compareTo).orElse(now);
    }

    /** 每位客户商机成交板块里最靠后的一张：PI 先于报价，报价先于询盘和商机 */
    private Map<Long, FollowupItemDO> targets(Set<Long> customers) {
        return customers.isEmpty() ? Map.of() : followupMapper.selectList(new LambdaQueryWrapper<FollowupItemDO>()
                        .in(FollowupItemDO::getCustomerId, customers).eq(FollowupItemDO::getBoard, FollowupConstants.BOARD_SALES)
                        .isNull(FollowupItemDO::getClosedAt).isNull(FollowupItemDO::getDeletedAt)).stream()
                .collect(Collectors.toMap(FollowupItemDO::getCustomerId, Function.identity(),
                        (a, b) -> Comparator.comparing(FollowupItemDO::getTargetType).thenComparing(FollowupItemDO::getId).compare(a, b) >= 0 ? a : b));
    }

    private Map<Long, CustomerFollowupDO> lasts(Collection<FollowupItemDO> items) {
        List<Long> ids = items.stream().map(FollowupItemDO::getLastFollowupId).filter(i -> i != null && i > 0).distinct().toList();
        return ids.isEmpty() ? Map.of() : recordMapper.selectBatchIds(ids).stream()
                .collect(Collectors.toMap(CustomerFollowupDO::getId, Function.identity()));
    }

    /** 负责人定的计划：来源条目的依据 */
    private Map<Long, ItemEvidence> sources(List<ReviewPlanDO> plans) {
        List<Long> ids = plans.stream().map(ReviewPlanDO::getItemId).filter(i -> i > 0).distinct().toList();
        return ids.isEmpty() ? Map.of() : reviewItemMapper.selectBatchIds(ids).stream()
                .collect(Collectors.toMap(ReviewItemDO::getId, i -> json.evidence(i.getEvidence())));
    }

    private Set<Long> confirmed(List<Long> uploads) {
        return uploads.isEmpty() ? Set.of() : recordMapper.selectList(new LambdaQueryWrapper<CustomerFollowupDO>()
                        .select(CustomerFollowupDO::getChatUploadId).in(CustomerFollowupDO::getChatUploadId, uploads)
                        .isNull(CustomerFollowupDO::getDeletedAt)).stream()
                .map(CustomerFollowupDO::getChatUploadId).collect(Collectors.toCollection(HashSet::new));
    }
}
