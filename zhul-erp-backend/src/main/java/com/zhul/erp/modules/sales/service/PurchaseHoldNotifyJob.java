package com.zhul.erp.modules.sales.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.framework.tenant.TenantScope;
import com.zhul.erp.modules.sales.constants.SalesConstants;
import com.zhul.erp.modules.sales.entity.SalesOrderDO;
import com.zhul.erp.modules.sales.repository.SalesOrderMapper;
import com.zhul.erp.modules.sales.support.PurchaseHold;
import com.zhul.erp.modules.system.notification.constants.NotificationNode;
import com.zhul.erp.modules.system.notification.support.Notice;
import com.zhul.erp.modules.system.notification.support.Notifier;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.util.List;

/** 暂不采购提醒（spec sales/sales-order）：满 7 天还没放行也没取消的，通知业务员，之后每 7 天一次 */
@Slf4j
@Component
@RequiredArgsConstructor
public class PurchaseHoldNotifyJob {

    private static final int EVERY_DAYS = 7;

    private final SalesOrderMapper orderMapper;
    private final Notifier notifier;

    @Scheduled(cron = "${zhul.notification.purchase-hold-cron:0 5 9 * * *}", zone = "Asia/Shanghai")
    public void daily() {
        run(LocalDate.now());
    }

    public void run(LocalDate today) {
        List<Object> tenants = TenantScope.platform(() -> orderMapper.selectObjs(new QueryWrapper<SalesOrderDO>()
                .select("DISTINCT tenant_id")
                .eq("purchase_hold", 1)
                .eq("status", SalesConstants.SO_ACTIVE)
                .isNull("deleted_at")));
        for (Object t : tenants) {
            int tenantId = ((Number) t).intValue();
            try {
                TenantContext.runAs(tenantId, () -> notifyTenant(today));
            } catch (RuntimeException e) {
                log.error("暂不采购提醒失败，tenantId={}", tenantId, e);
            }
        }
    }

    /** 一个租户；调用方负责设置租户上下文 */
    private void notifyTenant(LocalDate today) {
        orderMapper.selectList(new LambdaQueryWrapper<SalesOrderDO>()
                        .eq(SalesOrderDO::getPurchaseHold, 1)
                        .eq(SalesOrderDO::getStatus, SalesConstants.SO_ACTIVE)
                        .lt(SalesOrderDO::getCreateTime, today.minusDays(EVERY_DAYS - 1L).atStartOfDay())
                        .isNull(SalesOrderDO::getDeletedAt))
                .stream().filter(o -> PurchaseHold.days(o, today) % EVERY_DAYS == 0)
                .forEach(o -> notifier.send(Notice.of(NotificationNode.SO_HOLD_DUE, o.getSoNo(), "/sales/orders/" + o.getId())
                        .merge(o.getId())
                        .count(PurchaseHold.days(o, today))
                        .content("请跟进收款，或取消订单")
                        .to(o.getOwnerId())));
    }
}
