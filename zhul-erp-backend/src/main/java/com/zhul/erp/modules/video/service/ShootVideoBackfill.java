package com.zhul.erp.modules.video.service;

import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.framework.tenant.TenantScope;
import com.zhul.erp.modules.video.repository.ShootPhotoMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.Map;

/**
 * 营销实拍进入视频任务的补齐（openspec shoot-to-video）：启动时把已完成实拍任务的营销实拍同步到视频任务。
 * 上线时为历史拍摄补建或追加视频任务；之后个别同步失败时也在下次启动补上。同步幂等，每个商品一个事务，失败只记日志。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ShootVideoBackfill implements ApplicationRunner {

    private final ShootPhotoMapper shootPhotos;
    private final ShootVideoSync sync;
    private final TransactionTemplate tx;

    @Override
    public void run(ApplicationArguments args) {
        // 跨租户的后台任务：先在平台范围查出各公司的商品，再按各自的租户同步
        Map<Integer, List<Long>> byTenant = TenantScope.platform(() -> ShootVideoSync.group(shootPhotos.doneProducts()));
        int[] changed = {0};
        for (Map.Entry<Integer, List<Long>> e : byTenant.entrySet()) {
            for (Long productId : e.getValue()) {
                try {
                    TenantContext.runAs(e.getKey(), () -> {
                        Integer n = tx.execute(s -> sync.syncProduct(productId));
                        changed[0] += n == null ? 0 : n;
                    });
                } catch (RuntimeException ex) {
                    log.warn("营销实拍同步到视频任务失败，下次启动重试，tenantId={}，productId={}", e.getKey(), productId, ex);
                }
            }
        }
        if (changed[0] > 0) {
            log.info("营销实拍补齐到视频任务完成：加入或移出 {} 张", changed[0]);
        }
    }
}
