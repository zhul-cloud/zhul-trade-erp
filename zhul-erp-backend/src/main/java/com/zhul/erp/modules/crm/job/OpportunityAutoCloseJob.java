package com.zhul.erp.modules.crm.job;

import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.framework.tenant.TenantScope;
import com.zhul.erp.modules.crm.entity.OpportunityDO;
import com.zhul.erp.modules.crm.repository.OpportunityMapper;
import com.zhul.erp.modules.crm.service.OpportunityService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.time.LocalDate;
import java.util.List;

/**
 * 商机超期自动结束（12-04 反馈第 6 条，openspec feedback-1204-batch3）：每天 01:30 先提醒首次接触满 17 天的，
 * 再把满 20 天还在进行中的结束为输单 / 无效（原因「超期未确认」）。
 * <p>
 * 不在应用启动时运行：上线当晚才第一次处理。{@code zhul.opportunity.auto-close-since} 设了日期时，
 * 只处理首次接触在这天及以后的商机（历史商机不动）；留空处理全部。
 * 定时任务没有租户上下文：平台范围查出租户，再逐个租户 {@link TenantContext#runAs}，一个租户失败不影响其他租户。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class OpportunityAutoCloseJob {

    private final OpportunityMapper opportunityMapper;
    private final OpportunityService opportunityService;

    @Value("${zhul.opportunity.auto-close-since:}")
    private String since;

    @Scheduled(cron = "${zhul.opportunity.auto-close-cron:0 30 1 * * *}", zone = "Asia/Shanghai")
    public void nightly() {
        run(LocalDate.now());
    }

    public void run(LocalDate today) {
        LocalDate from = StringUtils.hasText(since) ? LocalDate.parse(since.trim()) : null;
        List<Object> tenants = TenantScope.platform(() -> opportunityMapper.selectObjs(
                new QueryWrapper<OpportunityDO>().select("DISTINCT tenant_id").isNull("closed_at").isNull("deleted_at")));
        for (Object t : tenants) {
            int tenantId = ((Number) t).intValue();
            try {
                TenantContext.runAs(tenantId, () -> {
                    opportunityService.remindDue(today);
                    int closed = opportunityService.autoCloseDue(today, from);
                    log.info("商机超期自动结束，tenantId={}，结束 {} 条", tenantId, closed);
                });
            } catch (RuntimeException e) {
                log.error("商机超期自动结束失败，tenantId={}", tenantId, e);
            }
        }
    }
}
