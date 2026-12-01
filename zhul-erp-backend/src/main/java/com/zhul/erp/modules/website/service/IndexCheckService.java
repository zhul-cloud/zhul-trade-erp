package com.zhul.erp.modules.website.service;

import com.zhul.erp.modules.website.constants.IndexConstants;
import com.zhul.erp.modules.website.constants.WebsiteConstants;
import com.zhul.erp.modules.website.dto.IndexEngineSetting;
import com.zhul.erp.modules.website.entity.WebsiteIndexRecordDO;
import com.zhul.erp.modules.website.entity.WebsiteSiteDO;
import com.zhul.erp.modules.website.repository.WebsiteSiteMapper;
import com.zhul.erp.modules.website.support.GscClient;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Objects;

/**
 * Google 自动查收录（规格「Google 自动查收录」，design 第 3 条）：一个站点一次，按最近检查时间从早到晚最多查 200 条，
 * 两次请求间隔 1 秒（每分钟不超过 60 次）。查到已收录的自动标为已收录（确认人「自动检查」）；没收录的记下检查时间和说明。
 * 出错（密钥无效、没有权限、资源不存在、配额用完）时停止这个站点当天的查询，错误写进收录设置。
 * 需在站点所属公司的租户上下文里调用；每条结果单独写入，不开长事务。
 */
@Slf4j
@Service
public class IndexCheckService {

    /** 一次查询的结果：查了几条、新收录几条、错误（没有为 null） */
    public record Outcome(int checked, int indexed, String error) {
    }

    private final WebsiteSiteMapper siteMapper;
    private final IndexSettingService settings;
    private final IndexRecordService records;
    private final SiteSecrets secrets;
    private final GscClient gsc;
    private final long intervalMs;

    public IndexCheckService(WebsiteSiteMapper siteMapper, IndexSettingService settings, IndexRecordService records,
                             SiteSecrets secrets, GscClient gsc,
                             @Value("${zhul.website.gsc-interval-ms:" + IndexConstants.CHECK_INTERVAL_MS + "}") long intervalMs) {
        this.siteMapper = siteMapper;
        this.settings = settings;
        this.records = records;
        this.secrets = secrets;
        this.gsc = gsc;
        this.intervalMs = intervalMs;
    }

    /** 查一个站点；没有配置服务账号、站点停用或不跟踪 Google 时返回 null */
    public Outcome checkSite(Long siteId) {
        WebsiteSiteDO site = siteMapper.selectById(siteId);
        if (site == null || site.getDeletedAt() != null || !Objects.equals(site.getStatus(), WebsiteConstants.STATUS_ENABLED)) {
            return null;
        }
        IndexEngineSetting g = settings.effective(site).get(IndexConstants.GOOGLE);
        String key = secrets.plain(siteId).get(IndexConstants.SECRET_GSC);
        if (!Boolean.TRUE.equals(g.getEnabled()) || !StringUtils.hasText(key)) {
            return null;
        }
        if (!StringUtils.hasText(g.getGscProperty())) {
            return finish(site, 0, 0, "没有填写 Search Console 资源");
        }
        List<WebsiteIndexRecordDO> todo = records.checkCandidates(siteId, IndexConstants.DAILY_CHECK_LIMIT);
        if (todo.isEmpty()) {
            return finish(site, 0, 0, null);
        }
        int checked = 0;
        int indexed = 0;
        try {
            String token = gsc.token(key);
            for (WebsiteIndexRecordDO r : todo) {
                if (checked > 0) {
                    pause();
                }
                GscClient.Inspection res = gsc.inspect(token, g.getGscProperty(), r.getUrl());
                checked++;
                if (records.applyCheck(r, res.indexed(), res.note(), LocalDateTime.now())) {
                    indexed++;
                }
            }
        } catch (GscClient.GscException e) {
            log.warn("Google 自动查收录停止，siteId={}，状态码={}，已查={}", siteId, e.status(), checked);
            return finish(site, checked, indexed, e.getMessage());
        }
        return finish(site, checked, indexed, null);
    }

    private Outcome finish(WebsiteSiteDO site, int checked, int indexed, String error) {
        String note = "查了 " + checked + " 条，新收录 " + indexed + " 条";
        settings.recordRun(site, note, error);
        log.info("Google 自动查收录，siteId={}，{}", site.getId(), note);
        return new Outcome(checked, indexed, error);
    }

    private void pause() {
        if (intervalMs <= 0) {
            return;
        }
        try {
            Thread.sleep(intervalMs);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new GscClient.GscException(503, "查询被中断");
        }
    }
}
