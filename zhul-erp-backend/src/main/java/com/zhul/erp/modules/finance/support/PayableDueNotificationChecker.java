package com.zhul.erp.modules.finance.support;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.modules.finance.entity.PayableDO;
import com.zhul.erp.modules.finance.entity.PayableInstallmentDO;
import com.zhul.erp.modules.finance.repository.PayableInstallmentMapper;
import com.zhul.erp.modules.finance.repository.PayableMapper;
import com.zhul.erp.modules.system.notification.constants.NotificationNode;
import com.zhul.erp.modules.system.notification.support.NotificationTodoChecker;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

/** 应付到期：涉及的期次都付清，或应付单已付清、关闭，就算处理了 */
@Component
@RequiredArgsConstructor
public class PayableDueNotificationChecker implements NotificationTodoChecker {

    private final PayableMapper payableMapper;
    private final PayableInstallmentMapper installmentMapper;

    @Override
    public Set<NotificationNode> nodes() {
        return Set.of(NotificationNode.PAYABLE_DUE);
    }

    @Override
    public Set<Long> open(NotificationNode node, Long recipientId, Collection<Long> bizIds) {
        List<PayableInstallmentDO> left = installmentMapper.selectList(new LambdaQueryWrapper<PayableInstallmentDO>()
                        .in(PayableInstallmentDO::getId, bizIds)
                        .isNull(PayableInstallmentDO::getDeletedAt))
                .stream().filter(i -> PayableDueNotices.left(i).signum() > 0).toList();
        if (left.isEmpty()) {
            return Set.of();
        }
        Set<Long> payables = payableMapper.selectBatchIds(left.stream().map(PayableInstallmentDO::getPayableId).distinct().toList())
                .stream().filter(PayableDueNotices::payable).map(PayableDO::getId).collect(Collectors.toSet());
        return left.stream().filter(i -> payables.contains(i.getPayableId())).map(PayableInstallmentDO::getId)
                .collect(Collectors.toSet());
    }
}
