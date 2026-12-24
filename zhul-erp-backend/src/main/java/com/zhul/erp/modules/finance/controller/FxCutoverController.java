package com.zhul.erp.modules.finance.controller;

import com.zhul.erp.common.result.Result;
import com.zhul.erp.modules.finance.dto.FxCutoverVO;
import com.zhul.erp.modules.finance.service.FxCutoverService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** 汇兑差异启用切换：仅平台账号，权限沿用「数据初始化」；没有页面，上线时由平台按公司调用一次 */
@RestController
@RequestMapping("/api/v1/system/fx-cutover")
@RequiredArgsConstructor
public class FxCutoverController {

    private static final String PERM = "@perm.has('tenant:list:init')";

    private final FxCutoverService service;

    @GetMapping("/{tenantId}/preview")
    @PreAuthorize(PERM)
    public Result<FxCutoverVO> preview(@PathVariable Integer tenantId) {
        return Result.ok(service.preview(tenantId));
    }

    @PostMapping("/{tenantId}/execute")
    @PreAuthorize(PERM)
    public Result<FxCutoverVO> execute(@PathVariable Integer tenantId) {
        return Result.ok(service.execute(tenantId));
    }

    @PostMapping("/{tenantId}/revert")
    @PreAuthorize(PERM)
    public Result<Integer> revert(@PathVariable Integer tenantId) {
        return Result.ok(service.revert(tenantId));
    }
}
