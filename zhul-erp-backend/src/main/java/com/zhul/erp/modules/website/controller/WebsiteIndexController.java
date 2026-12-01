package com.zhul.erp.modules.website.controller;

import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.common.result.Result;
import com.zhul.erp.modules.listing.constants.ListingConstants;
import com.zhul.erp.modules.website.constants.IndexConstants;
import com.zhul.erp.modules.website.constants.WebsiteConstants;
import com.zhul.erp.modules.website.dto.IndexBatchResultVO;
import com.zhul.erp.modules.website.dto.IndexIdsRequest;
import com.zhul.erp.modules.website.dto.IndexImportRequest;
import com.zhul.erp.modules.website.dto.IndexQuery;
import com.zhul.erp.modules.website.dto.IndexRecordVO;
import com.zhul.erp.modules.website.dto.IndexRemarkRequest;
import com.zhul.erp.modules.website.dto.IndexSettingRequest;
import com.zhul.erp.modules.website.dto.IndexSettingVO;
import com.zhul.erp.modules.website.dto.SiteJobVO;
import com.zhul.erp.modules.website.service.IndexImportService;
import com.zhul.erp.modules.website.service.IndexRecordService;
import com.zhul.erp.modules.website.service.IndexSettingService;
import com.zhul.erp.modules.website.service.SiteImportService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 收录任务（openspec website-index-tracking）：查看需要「收录任务」菜单；状态操作、重新推送、备注需要「处理收录任务」；
 * 收录设置、导入追踪表、补生成需要站点管理的「修改站点」。只能看到本公司站点的记录（租户拦截器）。
 */
@RestController
@RequestMapping("/api/v1/website-index")
@RequiredArgsConstructor
public class WebsiteIndexController {

    private static final String VIEW = "@perm.canAccessMenu('" + IndexConstants.MENU + "')";
    private static final String EDIT = VIEW + " and @perm.has('" + IndexConstants.PERM_EDIT + "')";
    private static final String SITE_VIEW = "@perm.canAccessMenu('" + WebsiteConstants.MENU + "')";
    private static final String SITE_EDIT = SITE_VIEW + " and @perm.has('" + WebsiteConstants.PERM_EDIT + "')";
    /** 发品详情里看一个商品的收录情况 */
    private static final String PRODUCT_VIEW = VIEW + " or @perm.canAccessMenu('" + ListingConstants.MENU + "')";

    private final IndexRecordService records;
    private final IndexSettingService settings;
    private final IndexImportService imports;
    private final SiteImportService siteJobs;

    @PostMapping("/page")
    @PreAuthorize(VIEW)
    public Result<PageResult<IndexRecordVO>> page(@RequestBody IndexQuery query) {
        return Result.ok(records.page(query));
    }

    /** 各页签的条数，以及今天 Google 已提交条数（key：today） */
    @PostMapping("/counts")
    @PreAuthorize(VIEW)
    public Result<Map<String, Long>> counts(@RequestBody IndexQuery query) {
        Map<String, Long> out = new LinkedHashMap<>(records.counts(query));
        out.put("today", records.todaySubmitted(query.getSiteId()));
        return Result.ok(out);
    }

    /** 本公司的站点（筛选用，只给 id 和名称） */
    @GetMapping("/sites")
    @PreAuthorize(VIEW)
    public Result<List<Map<String, Object>>> sites() {
        return Result.ok(records.siteOptions());
    }

    @GetMapping("/products/{productId}")
    @PreAuthorize(PRODUCT_VIEW)
    public Result<List<IndexRecordVO>> product(@PathVariable Long productId) {
        return Result.ok(records.ofProduct(productId));
    }

    @PostMapping("/submit")
    @PreAuthorize(EDIT)
    public Result<IndexBatchResultVO> submit(@Valid @RequestBody IndexIdsRequest req) {
        return Result.ok(records.submit(req.getIds()));
    }

    @PostMapping("/indexed")
    @PreAuthorize(EDIT)
    public Result<IndexBatchResultVO> indexed(@Valid @RequestBody IndexIdsRequest req) {
        return Result.ok(records.indexed(req.getIds()));
    }

    @PostMapping("/repush")
    @PreAuthorize(EDIT)
    public Result<IndexBatchResultVO> repush(@Valid @RequestBody IndexIdsRequest req) {
        return Result.ok(records.repush(req.getIds()));
    }

    @PostMapping("/{id}/undo")
    @PreAuthorize(EDIT)
    public Result<Void> undo(@PathVariable Long id) {
        records.undo(id);
        return Result.ok();
    }

    @PutMapping("/{id}/remark")
    @PreAuthorize(EDIT)
    public Result<Void> remark(@PathVariable Long id, @Valid @RequestBody IndexRemarkRequest req) {
        records.remark(id, req.getRemark());
        return Result.ok();
    }

    // ================================================================ 站点管理里的收录设置

    @GetMapping("/sites/{siteId}/setting")
    @PreAuthorize(SITE_VIEW)
    public Result<IndexSettingVO> setting(@PathVariable Long siteId) {
        return Result.ok(withStats(settings.view(siteId)));
    }

    @PutMapping("/sites/{siteId}/setting")
    @PreAuthorize(SITE_EDIT)
    public Result<IndexSettingVO> saveSetting(@PathVariable Long siteId, @Valid @RequestBody IndexSettingRequest req) {
        return Result.ok(withStats(settings.save(siteId, req)));
    }

    @PostMapping("/sites/{siteId}/import/preview")
    @PreAuthorize(SITE_EDIT)
    public Result<IndexImportService.Preview> importPreview(@PathVariable Long siteId, @Valid @RequestBody IndexImportRequest req) {
        return Result.ok(imports.preview(siteId, req.getEngine(), req.getContent()));
    }

    @PostMapping("/import/confirm")
    @PreAuthorize(SITE_EDIT)
    public Result<IndexImportService.Preview> importConfirm(@RequestParam String token) {
        return Result.ok(imports.confirm(token));
    }

    /** 按站点地图补生成收录记录（异步，用 /api/v1/websites/jobs/{jobId} 查结果） */
    @PostMapping("/sites/{siteId}/backfill")
    @PreAuthorize(SITE_EDIT)
    public Result<SiteJobVO> backfill(@PathVariable Long siteId) {
        return Result.ok(siteJobs.startUrls(siteId));
    }

    private IndexSettingVO withStats(IndexSettingVO v) {
        v.setStats(records.stats(v.getSiteId()));
        return v;
    }
}
