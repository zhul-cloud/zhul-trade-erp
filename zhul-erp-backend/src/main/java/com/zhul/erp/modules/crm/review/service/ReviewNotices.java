package com.zhul.erp.modules.crm.review.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.modules.crm.review.constants.ReviewConstants;
import com.zhul.erp.modules.crm.review.entity.DailyReviewDO;
import com.zhul.erp.modules.crm.review.repository.DailyReviewMapper;
import com.zhul.erp.modules.system.notification.constants.NotificationNode;
import com.zhul.erp.modules.system.notification.support.Notice;
import com.zhul.erp.modules.system.notification.support.Notifier;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/** 每日复盘的两种通知（spec system/notification） */
@Component
@RequiredArgsConstructor
public class ReviewNotices {

    private final Notifier notifier;
    private final ReviewAccess access;
    private final DailyReviewMapper reviewMapper;
    private final ReviewQueryService queries;

    /** 当天生成后告诉主持人，每人每天一条；一分钟后补生成的并进同一条 */
    public void ready(LocalDate date) {
        List<DailyReviewDO> reviews = reviewMapper.selectList(new LambdaQueryWrapper<DailyReviewDO>()
                .eq(DailyReviewDO::getReviewDate, date).eq(DailyReviewDO::getStatus, ReviewConstants.STATUS_PENDING)
                .isNull(DailyReviewDO::getDeletedAt));
        Map<Long, Integer> needs = queries.needs(reviews);
        access.hosts().forEach((user, scope) -> {
            List<DailyReviewDO> mine = reviews.stream().filter(r -> scope.canSee(r.getOwnerId())).toList();
            if (!mine.isEmpty()) {
                int need = mine.stream().mapToInt(r -> needs.getOrDefault(r.getId(), 0)).sum();
                notifier.send(Notice.of(NotificationNode.REVIEW_READY, "", ReviewConstants.PATH).merge(date)
                        .ids(mine.stream().map(DailyReviewDO::getId).toList())
                        .content(need == 0 ? "没有需要处理的条目" : need + " 条需要处理").to(user));
            }
        });
    }

    /** 明日计划生效后告诉业务员；安排人是自己时 Notifier 不发 */
    public void planned(DailyReviewDO r, int plans) {
        notifier.send(Notice.of(NotificationNode.REVIEW_PLAN, "", "/sales/followup").merge(r.getId()).count(plans).to(r.getOwnerId()));
    }
}
