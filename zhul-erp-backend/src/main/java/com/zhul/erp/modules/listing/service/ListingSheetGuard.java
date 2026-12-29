package com.zhul.erp.modules.listing.service;

import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.framework.tenant.TenantScope;
import com.zhul.erp.modules.listing.constants.ListingConstants;
import com.zhul.erp.modules.listing.entity.ListingSheetDO;
import com.zhul.erp.modules.listing.entity.ListingTaskDO;
import com.zhul.erp.modules.listing.repository.ListingSheetMapper;
import com.zhul.erp.modules.listing.repository.ListingTaskMapper;
import com.zhul.erp.modules.product.content.support.MarketingChangedEvent;
import com.zhul.erp.modules.product.entity.ProductDO;
import com.zhul.erp.modules.product.repository.ProductMapper;
import com.zhul.erp.modules.product.support.ProductCategoryChangedEvent;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Map;

/**
 * 审核后资料变化时退回发品单，并放回超时没提交的任务（spec product/listing-sheet「发品单审核」「照单发品」）。
 * 营销内容写入、品类修改在发布方的事务里同步处理；型号、品牌的直接修改没有事件，由每 10 分钟的复查补上，领取和提交时还会再比对。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ListingSheetGuard {

    private final ListingSheetMapper sheetMapper;
    private final ListingTaskMapper taskMapper;
    private final ProductMapper productMapper;
    private final ListingSheetStore store;
    private final ListingSheetService sheets;

    @EventListener
    public void on(MarketingChangedEvent e) {
        if (e.productIds() == null || e.productIds().isEmpty()) {
            return;
        }
        if (e.tenantId() == null) {
            shared(e.productIds());
        } else {
            TenantContext.runAs(e.tenantId(), () -> check(e.productIds()));
        }
    }

    @EventListener
    public void on(ProductCategoryChangedEvent e) {
        if (!e.productIds().isEmpty()) {
            shared(e.productIds());
        }
    }

    /** 商品资料是共享的：逐个公司处理 */
    private void shared(Collection<Long> productIds) {
        for (Integer tenantId : TenantScope.platform(() -> sheetMapper.tenantsOfProducts(productIds))) {
            TenantContext.runAs(tenantId, () -> check(productIds));
        }
    }

    /** productIds 为空表示全部 */
    private void check(Collection<Long> productIds) {
        for (ListingSheetDO s : store.approved()) {
            ListingTaskDO t = taskMapper.selectById(s.getTaskId());
            if (productIds != null && !productIds.contains(t.getProductId())) {
                continue;
            }
            ProductDO p = productMapper.selectById(t.getProductId());
            String reason = p == null || p.getDeletedAt() != null ? "商品已删除" : sheets.stale(t, s, p);
            if (reason != null) {
                store.reopen(s, reason);
            }
        }
    }

    /** 没有登录上下文：先跨公司查出要处理的公司，再逐个按所属租户处理，一家失败不影响其他 */
    @Scheduled(fixedDelay = 600_000L, initialDelay = 120_000L)
    public void tick() {
        List<Integer> tenants = TenantScope.platform(sheetMapper::tenantsWithApproved);
        for (Integer tenantId : tenants) {
            try {
                TenantContext.runAs(tenantId, () -> {
                    check(null);
                    release(tenantId);
                });
            } catch (RuntimeException e) {
                log.error("发品单复查失败，tenantId={}", tenantId, e);
            }
        }
    }

    private void release(Integer tenantId) {
        LocalDateTime before = LocalDateTime.now().minusHours(ListingConstants.CLAIM_HOURS);
        for (Map<String, Object> row : sheetMapper.expiredClaims(tenantId, before)) {
            ListingSheetDO s = store.find(((Number) row.get("task_id")).longValue());
            if (s != null && store.update(s, w -> ListingSheetStore.release(w.lt(ListingSheetDO::getClaimedAt, before))) > 0) {
                log.info("发品任务领取超时放回，taskId={}", s.getTaskId());
            }
        }
    }
}
