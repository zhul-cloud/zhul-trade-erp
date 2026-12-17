package com.zhul.erp.modules.lead.support;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.modules.lead.constants.LeadConstants;
import com.zhul.erp.modules.lead.entity.LeadDO;
import com.zhul.erp.modules.lead.entity.LeadMailboxDO;
import com.zhul.erp.modules.lead.repository.LeadMailboxMapper;
import com.zhul.erp.modules.lead.repository.LeadMapper;
import com.zhul.erp.modules.system.notification.constants.NotificationNode;
import com.zhul.erp.modules.system.notification.support.NotificationTodoChecker;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.Set;
import java.util.stream.Collectors;

/** 线索待办是否已处理：处理完、换了负责人或已分配的线索不再待办；邮箱恢复收信或停用后不再异常 */
@Component
@RequiredArgsConstructor
public class LeadNotificationChecker implements NotificationTodoChecker {

    private final LeadMapper leadMapper;
    private final LeadMailboxMapper mailboxMapper;

    @Override
    public Set<NotificationNode> nodes() {
        return Set.of(NotificationNode.LEAD_PENDING, NotificationNode.LEAD_UNASSIGNED, NotificationNode.LEAD_MAILBOX_ERROR);
    }

    @Override
    public Set<Long> open(NotificationNode node, Long recipientId, Collection<Long> bizIds) {
        if (node == NotificationNode.LEAD_MAILBOX_ERROR) {
            return mailboxMapper.selectList(new LambdaQueryWrapper<LeadMailboxDO>()
                            .select(LeadMailboxDO::getId)
                            .in(LeadMailboxDO::getId, bizIds)
                            .eq(LeadMailboxDO::getStatus, LeadConstants.MAILBOX_ENABLED)
                            .ge(LeadMailboxDO::getFailCount, LeadConstants.MAILBOX_ALERT_FAILS)
                            .isNull(LeadMailboxDO::getDeletedAt))
                    .stream().map(LeadMailboxDO::getId).collect(Collectors.toSet());
        }
        return leadMapper.selectList(new LambdaQueryWrapper<LeadDO>()
                        .select(LeadDO::getId)
                        .in(LeadDO::getId, bizIds)
                        .in(LeadDO::getStatus, LeadConstants.STATUS_RECOGNIZING, LeadConstants.STATUS_PENDING)
                        .eq(LeadDO::getSuggestIgnore, 0)
                        .eq(LeadDO::getOwnerId, node == NotificationNode.LEAD_PENDING ? recipientId : 0L)
                        .isNull(LeadDO::getDeletedAt))
                .stream().map(LeadDO::getId).collect(Collectors.toSet());
    }
}
