package com.zhul.erp.modules.crm.review.controller;

import com.zhul.erp.common.result.Result;
import com.zhul.erp.modules.crm.review.dto.DailyReviewVO;
import com.zhul.erp.modules.crm.review.dto.MyDayVO;
import com.zhul.erp.modules.crm.review.dto.MyPlanVO;
import com.zhul.erp.modules.crm.review.dto.ReviewDayVO;
import com.zhul.erp.modules.crm.review.dto.ReviewRequests;
import com.zhul.erp.modules.crm.review.dto.ReviewSettingVO;
import com.zhul.erp.modules.crm.review.service.FocusService;
import com.zhul.erp.modules.crm.review.service.MyPlanService;
import com.zhul.erp.modules.crm.review.service.ReviewAiService;
import com.zhul.erp.modules.crm.review.service.ReviewQueryService;
import com.zhul.erp.modules.crm.review.service.ReviewService;
import com.zhul.erp.modules.crm.review.service.ReviewSettingService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/** 每日复盘（openspec daily-review）：有菜单就能看自己的；处理要「主持复盘」；设置要「复盘设置」 */
@RestController
@RequestMapping("/api/v1/daily-reviews")
@RequiredArgsConstructor
public class DailyReviewController {

    private static final String VIEW = "@perm.canAccessMenu('/crm/daily-review')";
    private static final String HOST = "@perm.has('crm:daily-review:host')";
    private static final String SETTING = "@perm.has('crm:daily-review:setting')";
    private static final String MINE = VIEW + " or @perm.canAccessMenu('/sales/followup')";

    private final ReviewQueryService queries;
    private final ReviewService reviews;
    private final ReviewAiService ai;
    private final ReviewSettingService settings;
    private final MyPlanService myPlans;
    private final FocusService focus;

    @GetMapping
    @PreAuthorize(VIEW)
    public Result<ReviewDayVO> day(@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
        return Result.ok(queries.day(date));
    }

    @GetMapping("/{id:\\d+}")
    @PreAuthorize(VIEW)
    public Result<DailyReviewVO> detail(@PathVariable Long id) {
        return Result.ok(queries.detail(id));
    }

    @GetMapping("/pending-count")
    @PreAuthorize(VIEW)
    public Result<Map<String, Long>> pendingCount() {
        return Result.ok(Map.of("total", queries.pendingCount()));
    }

    @PostMapping("/{id}/refresh")
    @PreAuthorize(HOST)
    public Result<DailyReviewVO> refresh(@PathVariable Long id) {
        reviews.refresh(id);
        ai.submit(id);
        return Result.ok(queries.detail(id));
    }

    @PostMapping("/{id}/ai-retry")
    @PreAuthorize(HOST)
    public Result<DailyReviewVO> retry(@PathVariable Long id) {
        reviews.checkRetry(id);
        ai.submit(id);
        return Result.ok(queries.detail(id));
    }

    @PostMapping("/{id}/complete")
    @PreAuthorize(HOST)
    public Result<Void> complete(@PathVariable Long id) {
        reviews.complete(id);
        return Result.ok();
    }

    @PostMapping("/{id}/reopen")
    @PreAuthorize(HOST)
    public Result<Void> reopen(@PathVariable Long id) {
        reviews.reopen(id);
        return Result.ok();
    }

    // ---------------------------------------------------------------- 条目

    @PostMapping("/items/{itemId}/decision")
    @PreAuthorize(HOST)
    public Result<Void> decide(@PathVariable Long itemId, @Valid @RequestBody ReviewRequests.Decision req) {
        reviews.decide(itemId, req);
        return Result.ok();
    }

    @DeleteMapping("/items/{itemId}/decision")
    @PreAuthorize(HOST)
    public Result<Void> undo(@PathVariable Long itemId) {
        reviews.undo(itemId);
        return Result.ok();
    }

    @PutMapping("/items/{itemId}/judge")
    @PreAuthorize(HOST)
    public Result<Void> judge(@PathVariable Long itemId, @Valid @RequestBody ReviewRequests.Judge req) {
        reviews.judge(itemId, req.done());
        return Result.ok();
    }

    // ---------------------------------------------------------------- 明日计划

    @PostMapping("/{id}/plans")
    @PreAuthorize(HOST)
    public Result<Void> addPlan(@PathVariable Long id, @Valid @RequestBody ReviewRequests.Plan req) {
        reviews.addPlan(id, req);
        return Result.ok();
    }

    @PutMapping("/plans/{planId}")
    @PreAuthorize(HOST)
    public Result<Void> updatePlan(@PathVariable Long planId, @Valid @RequestBody ReviewRequests.Plan req) {
        reviews.updatePlan(planId, req);
        return Result.ok();
    }

    @DeleteMapping("/plans/{planId}")
    @PreAuthorize(HOST)
    public Result<Void> removePlan(@PathVariable Long planId) {
        reviews.removePlan(planId);
        return Result.ok();
    }

    // ---------------------------------------------------------------- 今日待办的复盘安排（只有自己的）

    @GetMapping("/my-plans")
    @PreAuthorize(MINE)
    public Result<List<MyPlanVO>> myPlans() {
        return Result.ok(myPlans.list());
    }

    @PostMapping("/my-plans/{planId}/finish")
    @PreAuthorize(MINE)
    public Result<Void> finish(@PathVariable Long planId) {
        myPlans.finish(planId);
        return Result.ok();
    }

    /** 打开「今天重点」的人的今日待办；没打开时 on 为 false，plans 与 my-plans 相同 */
    @GetMapping("/my-day")
    @PreAuthorize(MINE)
    public Result<MyDayVO> myDay() {
        myPlans.prepare();
        return Result.ok(myPlans.day());
    }

    @PutMapping("/my-plans/{planId}/skip")
    @PreAuthorize(MINE)
    public Result<Void> skip(@PathVariable Long planId, @Valid @RequestBody ReviewRequests.Skip req) {
        focus.skip(planId, req);
        return Result.ok();
    }

    @DeleteMapping("/my-plans/{planId}/skip")
    @PreAuthorize(MINE)
    public Result<Void> cancelSkip(@PathVariable Long planId) {
        focus.skip(planId, null);
        return Result.ok();
    }

    /** 明天想跟：整份替换，只能改自己的复盘 */
    @PutMapping("/{id}/wishes")
    @PreAuthorize(VIEW)
    public Result<Void> wishes(@PathVariable Long id, @Valid @RequestBody ReviewRequests.Wishes req) {
        reviews.saveWishes(id, req.items());
        return Result.ok();
    }

    // ---------------------------------------------------------------- 设置

    @GetMapping("/setting")
    @PreAuthorize(SETTING)
    public Result<ReviewSettingVO> setting() {
        return Result.ok(settings.get());
    }

    @PutMapping("/setting")
    @PreAuthorize(SETTING)
    public Result<Void> saveSetting(@Valid @RequestBody ReviewRequests.Setting req) {
        settings.save(req);
        return Result.ok();
    }
}
