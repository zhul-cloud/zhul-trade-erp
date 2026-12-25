package com.zhul.erp.modules.crm.review.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.modules.crm.review.constants.ReviewConstants;
import com.zhul.erp.modules.crm.review.dto.DailyReviewVO;
import com.zhul.erp.modules.crm.review.dto.MyPlanVO;
import com.zhul.erp.modules.crm.review.entity.ReviewPlanDO;
import com.zhul.erp.modules.crm.review.repository.ReviewPlanMapper;
import com.zhul.erp.modules.crm.review.support.ReviewJson;
import com.zhul.erp.modules.inquiry.support.CurrentUserResolver;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/** 今日待办的「复盘安排」（spec crm/customer-followup）：只看自己的，不碰客户的下一步（design D7） */
@Service
@RequiredArgsConstructor
public class MyPlanService {

    private final ReviewPlanMapper planMapper;
    private final PlanJudge judge;
    private final ReviewSettingService settings;
    private final ReviewQueryService queries;
    private final ReviewJson json;
    private final CurrentUserResolver currentUser;

    /** 日期已到、没有结束的，加上今天做完的；打开时顺便把系统能判断的标为做了 */
    @Transactional(rollbackFor = Exception.class)
    public List<MyPlanVO> list() {
        Long me = currentUser.resolve();
        if (me == null) {
            return List.of();
        }
        LocalDate today = LocalDate.now();
        List<ReviewPlanDO> rows = planMapper.selectList(new LambdaQueryWrapper<ReviewPlanDO>()
                .eq(ReviewPlanDO::getExecutorId, me).isNull(ReviewPlanDO::getDeletedAt)
                .and(w -> w.nested(o -> o.in(ReviewPlanDO::getStatus, ReviewConstants.PLAN_OPEN).le(ReviewPlanDO::getPlanDate, today))
                        .or(d -> d.eq(ReviewPlanDO::getStatus, ReviewConstants.PLAN_DONE)
                                .ge(ReviewPlanDO::getDoneAt, today.atStartOfDay()))));
        rows.forEach(p -> judge.refresh(p, LocalDateTime.now()));
        Map<Long, String> names = settings.names(rows.stream().map(ReviewPlanDO::getAssignedBy).toList());
        Map<Long, DailyReviewVO.Customer> customers = queries.customers(rows.stream()
                .flatMap(p -> json.readIds(p.getCustomerIds()).stream()).toList());
        return rows.stream()
                .sorted(Comparator.comparing((ReviewPlanDO p) -> p.getStatus() == ReviewConstants.PLAN_DONE)
                        .thenComparing(ReviewPlanDO::getPlanDate).thenComparing(ReviewPlanDO::getId))
                .map(p -> {
                    boolean done = p.getStatus() == ReviewConstants.PLAN_DONE;
                    boolean joined = p.getKind() == ReviewConstants.KIND_JOIN;
                    return new MyPlanVO(p.getId(), p.getType(), ReviewConstants.TYPE_NAMES.get(p.getType()), p.getContent(),
                            json.readIds(p.getCustomerIds()).stream().map(customers::get).filter(Objects::nonNull).toList(),
                            p.getPlanDate(), p.getDayNo(), names.get(p.getAssignedBy()), joined, done, p.getBasis(), done ? "" : judge.undoneHint(p, LocalDateTime.now()), p.getDoneAt(),
                            !done && byHand(p));
                }).toList();
    }

    /** 「其他」和「我来介入」由本人点「做完了」；重复点不报错 */
    @Transactional(rollbackFor = Exception.class)
    public void finish(Long id) {
        ReviewPlanDO p = planMapper.selectOne(new LambdaQueryWrapper<ReviewPlanDO>().eq(ReviewPlanDO::getId, id)
                .isNull(ReviewPlanDO::getDeletedAt).last("FOR UPDATE"));
        if (p == null || !Objects.equals(p.getExecutorId(), currentUser.resolve()) || p.getStatus() == ReviewConstants.PLAN_DRAFT) {
            throw new BizException("这件安排不存在");
        }
        if (p.getStatus() == ReviewConstants.PLAN_DONE) {
            return;
        }
        if (!byHand(p)) {
            throw new BizException("这件由系统判断，做完后会自动标为已完成");
        }
        if (!ReviewConstants.PLAN_OPEN.contains(p.getStatus())) {
            throw new BizException("这件安排已经结束");
        }
        p.setStatus(ReviewConstants.PLAN_DONE);
        p.setJudgedBy(0);
        p.setBasis("本人标为做完");
        p.setDoneAt(LocalDateTime.now());
        planMapper.updateById(p);
    }

    private static boolean byHand(ReviewPlanDO p) {
        return p.getKind() == ReviewConstants.KIND_JOIN || p.getType() == ReviewConstants.TYPE_OTHER;
    }
}
