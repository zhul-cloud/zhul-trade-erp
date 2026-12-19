package com.zhul.erp.modules.lead.controller;

import com.zhul.erp.common.result.Result;
import com.zhul.erp.modules.lead.constants.LeadAutoClass;
import com.zhul.erp.modules.lead.dto.LeadActionRequests;
import com.zhul.erp.modules.lead.dto.LeadAutoVO;
import com.zhul.erp.modules.lead.service.LeadAutoSettings;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** 线索自动处理的开关（openspec lead-auto-process）：能进线索管理的都能看，有「收信设置」权限的才能改 */
@RestController
@RequestMapping("/api/v1/crm/lead-auto")
@RequiredArgsConstructor
public class LeadAutoController {

    private static final String SETTER = "@perm.has('crm:lead:mailbox')";

    private final LeadAutoSettings settings;

    @GetMapping
    @PreAuthorize(SETTER + " or @perm.canAccessMenu('/crm/leads')")
    public Result<List<LeadAutoVO>> list() {
        return Result.ok(settings.list());
    }

    @PutMapping("/{code}/enabled")
    @PreAuthorize(SETTER)
    public Result<Void> enabled(@PathVariable int code, @Valid @RequestBody LeadActionRequests.Switch req) {
        settings.setEnabled(LeadAutoClass.of(code), req.on());
        return Result.ok();
    }

    /** 开启门槛：on 为「无限制」，否则「达标才能开」 */
    @PutMapping("/{code}/unlimited")
    @PreAuthorize(SETTER)
    public Result<Void> unlimited(@PathVariable int code, @Valid @RequestBody LeadActionRequests.Switch req) {
        settings.setUnlimited(LeadAutoClass.of(code), req.on());
        return Result.ok();
    }
}
