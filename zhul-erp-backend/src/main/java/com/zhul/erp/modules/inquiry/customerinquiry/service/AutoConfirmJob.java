package com.zhul.erp.modules.inquiry.customerinquiry.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.framework.tenant.TenantScope;
import com.zhul.erp.modules.inquiry.constants.InquiryConstants;
import com.zhul.erp.modules.inquiry.customerinquiry.entity.CustomerInquiryDO;
import com.zhul.erp.modules.inquiry.customerinquiry.repository.CustomerInquiryMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.util.List;

/** 到了自动确认时间还没确认的询盘：每分钟检查一次，逐条独立事务，一条失败不影响其他（spec inquiry/inquiry-intake「到时自动确认」） */
@Slf4j
@Component
@RequiredArgsConstructor
public class AutoConfirmJob {

    private final CustomerInquiryMapper inquiryMapper;
    private final CustomerInquiryService service;

    @Scheduled(fixedDelayString = "${zhul.inquiry.auto-confirm-check-interval-ms:60000}")
    public void confirmDue() {
        // 跨租户的后台任务：只在平台范围查到期询盘，再按询盘所在租户处理，让租户拦截器照常追加租户条件
        List<CustomerInquiryDO> due = TenantScope.platform(() -> inquiryMapper.selectList(new LambdaQueryWrapper<CustomerInquiryDO>()
                .select(CustomerInquiryDO::getId, CustomerInquiryDO::getTenantId)
                .eq(CustomerInquiryDO::getStatus, InquiryConstants.STATUS_PENDING_CONFIRM)
                .le(CustomerInquiryDO::getAutoConfirmAt, LocalDateTime.now())
                .isNull(CustomerInquiryDO::getDeletedAt)
                .orderByAsc(CustomerInquiryDO::getAutoConfirmAt)
                .last("LIMIT 200")));
        for (CustomerInquiryDO i : due) {
            TenantContext.runAs(i.getTenantId(), () -> confirmOne(i.getId()));
        }
    }

    private void confirmOne(Long id) {
        try {
            service.autoConfirm(id);
        } catch (BizException e) {
            // 校验没通过：已写入的型号随事务回滚，改为提醒负责人
            tryRun(id, () -> service.remindUnconfirmed(id, e.getMessage()));
        } catch (RuntimeException e) {
            log.error("询盘自动确认失败，10 分钟后重试，inquiryId={}", id, e);
            tryRun(id, () -> service.postponeAutoConfirm(id));
        }
    }

    private static void tryRun(Long id, Runnable r) {
        try {
            r.run();
        } catch (RuntimeException e) {
            log.error("询盘自动确认的后续处理失败，inquiryId={}", id, e);
        }
    }
}
