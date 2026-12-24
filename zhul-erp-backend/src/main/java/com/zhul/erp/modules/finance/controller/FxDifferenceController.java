package com.zhul.erp.modules.finance.controller;

import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.common.result.Result;
import com.zhul.erp.modules.finance.dto.BatchConfirmFxDifferenceRequest;
import com.zhul.erp.modules.finance.dto.ConfirmFxDifferenceRequest;
import com.zhul.erp.modules.finance.dto.FxDifferenceQuery;
import com.zhul.erp.modules.finance.dto.FxDifferenceVO;
import com.zhul.erp.modules.finance.service.FxDifferenceService;
import com.zhul.erp.modules.system.doclog.DocAttachRequest;
import com.zhul.erp.modules.system.doclog.DocRemarkRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** 汇兑差异单（spec finance/fx-difference）；查看权限同「结汇管理」，没有新建、修改金额、作废的入口 */
@RestController
@RequestMapping("/api/v1/finance/fx-differences")
@RequiredArgsConstructor
public class FxDifferenceController {

    private static final String MENU = "@perm.canAccessMenu('/finance/fx-settlements')";
    private static final String CONFIRM = MENU + " and @perm.has('finance:fx:confirm')";

    private final FxDifferenceService service;

    @GetMapping
    @PreAuthorize(MENU)
    public Result<PageResult<FxDifferenceVO>> page(FxDifferenceQuery q) {
        return Result.ok(service.page(q));
    }

    /** 待确认张数（「汇兑差异」页签上的数字） */
    @GetMapping("/pending-count")
    @PreAuthorize(MENU)
    public Result<Long> pendingCount() {
        return Result.ok(service.pendingCount());
    }

    @GetMapping("/{id}")
    @PreAuthorize(MENU)
    public Result<FxDifferenceVO> detail(@PathVariable Long id) {
        return Result.ok(service.detail(id));
    }

    @PostMapping("/{id}/confirm")
    @PreAuthorize(CONFIRM)
    public Result<FxDifferenceVO> confirm(@PathVariable Long id, @Valid @RequestBody ConfirmFxDifferenceRequest req) {
        return Result.ok(service.confirm(id, req.getNote()));
    }

    @PostMapping("/confirm")
    @PreAuthorize(CONFIRM)
    public Result<Integer> confirmBatch(@Valid @RequestBody BatchConfirmFxDifferenceRequest req) {
        return Result.ok(service.confirmBatch(req.getIds()));
    }

    @PostMapping("/{id}/remark")
    @PreAuthorize(CONFIRM)
    public Result<FxDifferenceVO> remark(@PathVariable Long id, @Valid @RequestBody DocRemarkRequest req) {
        return Result.ok(service.remark(id, req.getRemark()));
    }

    @PostMapping("/{id}/attachments")
    @PreAuthorize(CONFIRM)
    public Result<FxDifferenceVO> attach(@PathVariable Long id, @Valid @RequestBody DocAttachRequest req) {
        return Result.ok(service.attach(id, req.getIds()));
    }

    @DeleteMapping("/{id}/attachments/{attachmentId}")
    @PreAuthorize(CONFIRM)
    public Result<FxDifferenceVO> removeAttachment(@PathVariable Long id, @PathVariable Long attachmentId) {
        return Result.ok(service.removeAttachment(id, attachmentId));
    }
}
