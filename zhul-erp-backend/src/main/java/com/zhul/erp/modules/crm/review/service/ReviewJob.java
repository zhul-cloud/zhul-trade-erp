package com.zhul.erp.modules.crm.review.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.framework.tenant.TenantScope;
import com.zhul.erp.modules.crm.review.entity.DailyReviewDO;
import com.zhul.erp.modules.crm.review.entity.ReviewMemberDO;
import com.zhul.erp.modules.crm.review.entity.ReviewSettingDO;
import com.zhul.erp.modules.crm.review.repository.DailyReviewMapper;
import com.zhul.erp.modules.crm.review.repository.ReviewSettingMapper;
import com.zhul.erp.modules.crm.review.support.ReviewParams;
import com.zhul.erp.modules.system.entity.UserBasicDO;
import com.zhul.erp.modules.system.repository.UserBasicMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 每分钟检查一次：到了各公司自己的截止时间、当天是复盘日、还没有生成的，逐人生成（design D4）。
 * 停机后当天内恢复会补上，过了当天不补。没有登录上下文：平台范围查出设置，再逐个公司执行；
 * 一个公司、一个人失败不影响其他，下一分钟重试。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ReviewJob {

    private final ReviewSettingMapper settingMapper;
    private final ReviewSettingService settings;
    private final DailyReviewMapper reviewMapper;
    private final UserBasicMapper userMapper;
    private final ReviewGenerator generator;
    private final ReviewAiService ai;
    private final ReviewNotices notices;
    private final FocusService focus;

    @Scheduled(fixedDelay = 60_000L, initialDelay = 60_000L)
    public void tick() {
        run(LocalDateTime.now());
    }

    public void run(LocalDateTime now) {
        List<ReviewSettingDO> rows = TenantScope.platform(() -> settingMapper.selectList(
                new LambdaQueryWrapper<ReviewSettingDO>().isNull(ReviewSettingDO::getDeletedAt)));
        for (ReviewSettingDO s : rows) {
            ReviewParams params = ReviewParams.of(s);
            LocalDate today = now.toLocalDate();
            boolean focusDue = FocusService.due(params, now, false);
            if (!focusDue && (!params.isReviewDay(today) || now.isBefore(params.cutoffAt(today)))) {
                continue;
            }
            try {
                TenantContext.runAs(s.getTenantId(), () -> {
                    if (focusDue) {
                        focuses(now, params);
                    } else {
                        tenant(today, params);
                    }
                });
            } catch (RuntimeException e) {
                log.error("每日复盘生成失败，tenantId={}", s.getTenantId(), e);
            }
        }
    }

    /** 今天重点：逐人生成，已经生成过的跳过 */
    private void focuses(LocalDateTime now, ReviewParams params) {
        List<ReviewMemberDO> todo = settings.members().stream().filter(m -> m.getFocusOn() == 1)
                .filter(m -> m.getFocusDate() == null || m.getFocusDate().isBefore(now.toLocalDate())).toList();
        Set<Long> active = active(todo);
        for (ReviewMemberDO m : todo) {
            if (!active.contains(m.getUserId())) {
                continue;
            }
            try {
                focus.generate(m, now, params);
            } catch (RuntimeException e) {
                log.error("今天重点生成失败，下一分钟重试，userId={}", m.getUserId(), e);
            }
        }
    }

    /** 其中账号仍启用的 */
    private Set<Long> active(List<ReviewMemberDO> members) {
        return members.isEmpty() ? Set.of() : userMapper.selectList(new LambdaQueryWrapper<UserBasicDO>().select(UserBasicDO::getId)
                        .in(UserBasicDO::getId, members.stream().map(m -> m.getUserId().intValue()).toList())
                        .eq(UserBasicDO::getStatus, 1)).stream().map(u -> u.getId().longValue()).collect(Collectors.toSet());
    }

    private void tenant(LocalDate today, ReviewParams params) {
        Set<Long> done = reviewMapper.selectList(new LambdaQueryWrapper<DailyReviewDO>().select(DailyReviewDO::getOwnerId)
                        .eq(DailyReviewDO::getReviewDate, today)).stream().map(DailyReviewDO::getOwnerId).collect(Collectors.toSet());
        // 截止之后才加入的从下一个截止时间开始
        List<ReviewMemberDO> todo = settings.members().stream().filter(m -> !done.contains(m.getUserId()))
                .filter(m -> !m.getJoinedAt().isAfter(params.cutoffAt(today))).toList();
        if (todo.isEmpty()) {
            return;
        }
        Set<Long> active = active(todo);
        List<DailyReviewDO> generated = new ArrayList<>();
        for (ReviewMemberDO m : todo) {
            if (!active.contains(m.getUserId())) {
                continue;
            }
            try {
                generated.add(generator.generate(m, today, params));
            } catch (DuplicateKeyException e) {
                log.info("复盘已由另一次检查生成，ownerId={}", m.getUserId());
            } catch (RuntimeException e) {
                log.error("复盘生成失败，下一分钟重试，ownerId={}", m.getUserId(), e);
            }
        }
        for (DailyReviewDO r : generated) {
            // 复盘已提交；AI 慢或失败不影响复盘可见
            ai.submit(r.getId());
        }
        if (!generated.isEmpty()) {
            notices.ready(today);
            log.info("每日复盘已生成，tenantId={}，{} 份", TenantContext.getTenantId(), generated.size());
        }
    }
}
