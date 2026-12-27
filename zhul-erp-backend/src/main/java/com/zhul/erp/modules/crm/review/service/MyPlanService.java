package com.zhul.erp.modules.crm.review.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.modules.crm.review.constants.ReviewConstants;
import com.zhul.erp.modules.crm.review.dto.DailyReviewVO;
import com.zhul.erp.modules.crm.review.dto.MyDayVO;
import com.zhul.erp.modules.crm.review.dto.MyPlanVO;
import com.zhul.erp.modules.crm.review.entity.ReviewMemberDO;
import com.zhul.erp.modules.crm.review.entity.ReviewPlanDO;
import com.zhul.erp.modules.crm.review.repository.ReviewPlanMapper;
import com.zhul.erp.modules.crm.review.support.ReviewJson;
import com.zhul.erp.modules.crm.review.support.ReviewParams;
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
    private final FocusService focus;
    private final FocusGuide guide;

    /** 还没到 8:00 或刚打开开关就来看的，当场生成今天重点 */
    public void prepare() {
        Long me = currentUser.resolve();
        ReviewMemberDO m = me == null ? null : focus.member(me);
        LocalDateTime now = LocalDateTime.now().withNano(0);
        ReviewParams params = settings.params();
        if (m != null && !now.toLocalDate().equals(m.getFocusDate()) && FocusService.due(params, now, true)) {
            focus.generate(m, now, params);
        }
    }

    @Transactional(rollbackFor = Exception.class)
    public MyDayVO day() {
        Long me = currentUser.resolve();
        return new MyDayVO(me != null && focus.member(me) != null, list());
    }

    /** 日期已到、没有结束的，加上今天做完的；打开时顺便把系统能判断的标为做了 */
    @Transactional(rollbackFor = Exception.class)
    public List<MyPlanVO> list() {
        Long me = currentUser.resolve();
        if (me == null) {
            return List.of();
        }
        LocalDate today = LocalDate.now();
        // 数据库的时间四舍五入到秒，刚保存的聊天可能落在下一秒：多算 1 秒，保存后立刻刷新也能看到「做了」
        LocalDateTime now = LocalDateTime.now().plusSeconds(1);
        ReviewMemberDO member = focus.member(me);
        LocalDateTime since = member == null ? null : member.getFocusSince();
        List<ReviewPlanDO> rows = planMapper.selectList(new LambdaQueryWrapper<ReviewPlanDO>()
                .eq(ReviewPlanDO::getExecutorId, me).isNull(ReviewPlanDO::getDeletedAt)
                // 系统挑选和自己提的只属于当天；关掉「今天重点」后不再显示
                .and(w -> w.in(ReviewPlanDO::getKind, ReviewConstants.KIND_PLAN, ReviewConstants.KIND_JOIN)
                        .or(member != null, d -> d.eq(ReviewPlanDO::getPlanDate, today)))
                .and(w -> w.nested(o -> o.in(ReviewPlanDO::getStatus, ReviewConstants.PLAN_OPEN).le(ReviewPlanDO::getPlanDate, today))
                        .or(d -> d.eq(ReviewPlanDO::getStatus, ReviewConstants.PLAN_DONE)
                                .ge(ReviewPlanDO::getDoneAt, today.atStartOfDay()))));
        rows.forEach(p -> judge.refresh(p, now, now, since));
        Map<Long, String> names = settings.names(rows.stream().map(ReviewPlanDO::getAssignedBy).toList());
        Map<Long, DailyReviewVO.Customer> customers = queries.customers(rows.stream()
                .flatMap(p -> json.readIds(p.getCustomerIds()).stream()).toList());
        Map<Long, MyPlanVO.Focus> guides = member == null ? Map.of() : guide.of(me,
                rows.stream().filter(p -> p.getKind() != ReviewConstants.KIND_JOIN).toList(), now);
        return rows.stream()
                .sorted(Comparator.comparing((ReviewPlanDO p) -> p.getStatus() == ReviewConstants.PLAN_DONE)
                        // 负责人定的在前，其次自己提的，最后系统挑的
                        .thenComparing(p -> member == null ? 0 : p.getKind() == ReviewConstants.KIND_WISH ? 1
                                : p.getKind() == ReviewConstants.KIND_PICK ? 2 : 0)
                        .thenComparing(ReviewPlanDO::getPlanDate).thenComparing(ReviewPlanDO::getId))
                .map(p -> {
                    boolean done = p.getStatus() == ReviewConstants.PLAN_DONE;
                    MyPlanVO vo = new MyPlanVO();
                    vo.setId(p.getId());
                    vo.setType(p.getType());
                    vo.setTypeName(ReviewConstants.TYPE_NAMES.get(p.getType()));
                    vo.setContent(p.getContent());
                    vo.setCustomers(json.readIds(p.getCustomerIds()).stream().map(customers::get).filter(Objects::nonNull).toList());
                    vo.setPlanDate(p.getPlanDate());
                    vo.setDayNo(p.getDayNo());
                    vo.setAssignedByName(names.get(p.getAssignedBy()));
                    vo.setJoined(p.getKind() == ReviewConstants.KIND_JOIN);
                    vo.setDone(done);
                    vo.setBasis(p.getBasis());
                    vo.setHint(done ? "" : judge.undoneHint(p, now));
                    vo.setDoneAt(p.getDoneAt());
                    vo.setCanFinish(!done && byHand(p));
                    vo.setFocus(guides.get(p.getId()));
                    return vo;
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
