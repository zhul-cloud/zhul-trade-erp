package com.zhul.erp.modules.website.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.framework.tenant.TenantScope;
import com.zhul.erp.modules.website.constants.IndexConstants;
import com.zhul.erp.modules.website.entity.WebsiteSiteSecretDO;
import com.zhul.erp.modules.website.repository.WebsiteSiteSecretMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * 每天 09:00 对配置了 Search Console 服务账号的站点自动查收录：在平台范围找出这些站点，
 * 再按站点所属公司逐个执行（TenantContext.runAs）。一个站点出错不影响其他站点。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class IndexCheckJob {

    private final WebsiteSiteSecretMapper secretMapper;
    private final IndexCheckService checker;

    @Scheduled(cron = "0 0 9 * * *", zone = "Asia/Shanghai")
    public void run() {
        List<WebsiteSiteSecretDO> sites = TenantScope.platform(() -> secretMapper.selectList(new LambdaQueryWrapper<WebsiteSiteSecretDO>()
                .select(WebsiteSiteSecretDO::getTenantId, WebsiteSiteSecretDO::getSiteId)
                .eq(WebsiteSiteSecretDO::getSecretType, IndexConstants.SECRET_GSC)));
        for (WebsiteSiteSecretDO s : sites) {
            try {
                TenantContext.runAs(s.getTenantId(), () -> checker.checkSite(s.getSiteId()));
            } catch (RuntimeException e) {
                log.warn("Google 自动查收录出错，siteId={}，原因={}", s.getSiteId(), e.getMessage());
            }
        }
    }
}
