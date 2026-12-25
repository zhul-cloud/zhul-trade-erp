package com.zhul.erp.modules.crm.review.support;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.modules.crm.review.constants.ReviewConstants;
import com.zhul.erp.modules.crm.review.entity.DailyReviewDO;
import com.zhul.erp.modules.crm.review.repository.DailyReviewMapper;
import com.zhul.erp.modules.system.notification.constants.NotificationNode;
import com.zhul.erp.modules.system.notification.support.NotificationTodoChecker;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.Set;
import java.util.stream.Collectors;

/** 「待复盘」通知是否已处理：没完成、且是最近一次生成的才算待办，下一次生成后旧的自动标为已处理 */
@Component
@RequiredArgsConstructor
public class ReviewNotificationChecker implements NotificationTodoChecker {

    private final DailyReviewMapper reviewMapper;

    @Override
    public Set<NotificationNode> nodes() {
        return Set.of(NotificationNode.REVIEW_READY);
    }

    @Override
    public Set<Long> open(NotificationNode node, Long recipientId, Collection<Long> bizIds) {
        DailyReviewDO latest = reviewMapper.selectOne(new LambdaQueryWrapper<DailyReviewDO>().select(DailyReviewDO::getReviewDate)
                .isNull(DailyReviewDO::getDeletedAt).orderByDesc(DailyReviewDO::getReviewDate).last("LIMIT 1"));
        return latest == null ? Set.of() : reviewMapper.selectList(new LambdaQueryWrapper<DailyReviewDO>()
                        .select(DailyReviewDO::getId).in(DailyReviewDO::getId, bizIds)
                        .eq(DailyReviewDO::getReviewDate, latest.getReviewDate())
                        .eq(DailyReviewDO::getStatus, ReviewConstants.STATUS_PENDING).isNull(DailyReviewDO::getDeletedAt))
                .stream().map(DailyReviewDO::getId).collect(Collectors.toSet());
    }
}
