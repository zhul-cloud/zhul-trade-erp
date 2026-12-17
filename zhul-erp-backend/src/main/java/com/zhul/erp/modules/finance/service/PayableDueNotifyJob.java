package com.zhul.erp.modules.finance.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.framework.tenant.TenantScope;
import com.zhul.erp.modules.finance.constants.FinanceConstants;
import com.zhul.erp.modules.finance.entity.PayableDO;
import com.zhul.erp.modules.finance.entity.PayableInstallmentDO;
import com.zhul.erp.modules.finance.repository.PayableInstallmentMapper;
import com.zhul.erp.modules.finance.repository.PayableMapper;
import com.zhul.erp.modules.finance.support.PayableDueNotices;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * 每天 9:00：到期还没付的应付通知财务（spec system/notification「付款通知」）。
 * 没付清的每天更新同一条待办（逾期后标紧急），不新增；付款作废后重新欠款的会再次通知。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class PayableDueNotifyJob {

    private final PayableMapper payableMapper;
    private final PayableInstallmentMapper installmentMapper;
    private final PayableDueNotices notices;

    @Scheduled(cron = "${zhul.notification.payable-due-cron:0 0 9 * * *}", zone = "Asia/Shanghai")
    public void daily() {
        run(LocalDate.now());
    }

    public void run(LocalDate today) {
        List<Object> tenants = TenantScope.platform(() -> payableMapper.selectObjs(new QueryWrapper<PayableDO>()
                .select("DISTINCT tenant_id")
                .in("status", FinanceConstants.STATUS_UNPAID, FinanceConstants.STATUS_PARTIAL)
                .le("next_due_date", today)
                .isNull("deleted_at")));
        for (Object t : tenants) {
            int tenantId = ((Number) t).intValue();
            try {
                TenantContext.runAs(tenantId, () -> notifyTenant(today));
            } catch (RuntimeException e) {
                log.error("应付到期提醒失败，tenantId={}", tenantId, e);
            }
        }
    }

    /** 一个租户；调用方负责设置租户上下文 */
    void notifyTenant(LocalDate today) {
        // 最早到期的最后发，排在通知列表最上面
        List<PayableDO> due = payableMapper.selectList(new LambdaQueryWrapper<PayableDO>()
                .in(PayableDO::getStatus, FinanceConstants.STATUS_UNPAID, FinanceConstants.STATUS_PARTIAL)
                .le(PayableDO::getNextDueDate, today)
                .isNull(PayableDO::getDeletedAt)
                .orderByDesc(PayableDO::getNextDueDate)
                .orderByDesc(PayableDO::getId));
        if (due.isEmpty()) {
            return;
        }
        Map<Long, List<PayableInstallmentDO>> plans = installmentMapper.selectList(new LambdaQueryWrapper<PayableInstallmentDO>()
                        .in(PayableInstallmentDO::getPayableId, due.stream().map(PayableDO::getId).toList())
                        .isNull(PayableInstallmentDO::getDeletedAt))
                .stream().collect(Collectors.groupingBy(PayableInstallmentDO::getPayableId));
        due.forEach(p -> notices.send(p, plans.getOrDefault(p.getId(), List.of()), today));
    }
}
