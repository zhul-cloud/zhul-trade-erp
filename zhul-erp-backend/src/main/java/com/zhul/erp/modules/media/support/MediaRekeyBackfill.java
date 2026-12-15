package com.zhul.erp.modules.media.support;

import com.zhul.erp.framework.tenant.TenantScope;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/** 启动时把素材库已有的行改归到规范型号（BUS-125）。规范化规则在 Java 里，迁移脚本不好复刻 */
@Component
@RequiredArgsConstructor
public class MediaRekeyBackfill {

    private final MediaRekey rekey;

    @EventListener(ApplicationReadyEvent.class)
    public void backfill() {
        // 跨租户的后台任务：按各行自己的租户对上同一份素材，不由租户拦截器追加当前租户条件
        TenantScope.platform(() -> {
            rekey.rekeyAll();
        });
    }
}
