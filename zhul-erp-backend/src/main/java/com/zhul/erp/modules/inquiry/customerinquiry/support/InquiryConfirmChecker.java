package com.zhul.erp.modules.inquiry.customerinquiry.support;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.modules.inquiry.constants.InquiryConstants;
import com.zhul.erp.modules.inquiry.customerinquiry.entity.CustomerInquiryDO;
import com.zhul.erp.modules.inquiry.customerinquiry.repository.CustomerInquiryMapper;
import com.zhul.erp.modules.system.notification.constants.NotificationNode;
import com.zhul.erp.modules.system.notification.support.NotificationTodoChecker;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.Set;
import java.util.stream.Collectors;

/** 「询盘到时未确认」是否已处理：询盘离开「待确认」就算处理了 */
@Component
@RequiredArgsConstructor
public class InquiryConfirmChecker implements NotificationTodoChecker {

    private final CustomerInquiryMapper inquiryMapper;

    @Override
    public Set<NotificationNode> nodes() {
        return Set.of(NotificationNode.INQUIRY_UNCONFIRMED);
    }

    @Override
    public Set<Long> open(NotificationNode node, Long recipientId, Collection<Long> bizIds) {
        return inquiryMapper.selectList(new LambdaQueryWrapper<CustomerInquiryDO>()
                        .select(CustomerInquiryDO::getId)
                        .in(CustomerInquiryDO::getId, bizIds)
                        .eq(CustomerInquiryDO::getStatus, InquiryConstants.STATUS_PENDING_CONFIRM)
                        .isNull(CustomerInquiryDO::getDeletedAt))
                .stream().map(CustomerInquiryDO::getId).collect(Collectors.toSet());
    }
}
