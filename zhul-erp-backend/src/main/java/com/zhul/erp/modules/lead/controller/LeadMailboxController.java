package com.zhul.erp.modules.lead.controller;

import com.zhul.erp.common.result.Result;
import com.zhul.erp.modules.lead.dto.LeadMailboxRequest;
import com.zhul.erp.modules.lead.dto.LeadMailboxVO;
import com.zhul.erp.modules.lead.dto.LeadReceiveRules;
import com.zhul.erp.modules.lead.service.LeadMailboxService;
import com.zhul.erp.modules.lead.service.LeadReceiveRuleService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

/** 线索管理 → 收信设置（spec crm/lead-intake「收信邮箱设置」）；任何接口都不返回专用密码 */
@RestController
@RequestMapping("/api/v1/crm/lead-mailboxes")
@RequiredArgsConstructor
@PreAuthorize("@perm.has('crm:lead:mailbox')")
public class LeadMailboxController {

    private static final String RULE_EDITOR = "@perm.has('crm:lead:mailbox') or (@perm.canAccessMenu('/crm/leads') and @perm.has('crm:lead:assign'))";

    private final LeadMailboxService service;
    private final LeadReceiveRuleService rules;

    /** 线索分配人也能看收信状态（页头提示异常），不能改 */
    @GetMapping
    @PreAuthorize("@perm.has('crm:lead:mailbox') or (@perm.canAccessMenu('/crm/leads') and @perm.has('crm:lead:assign'))")
    public Result<List<LeadMailboxVO>> list() {
        return Result.ok(service.list());
    }

    @PostMapping("/test")
    public Result<Void> test(@Valid @RequestBody LeadMailboxRequest req) {
        service.test(req);
        return Result.ok();
    }

    @PostMapping
    public Result<Map<String, Long>> create(@Valid @RequestBody LeadMailboxRequest req) {
        return Result.ok(Map.of("id", service.create(req)));
    }

    @PutMapping("/{id}")
    public Result<Void> update(@PathVariable Long id, @Valid @RequestBody LeadMailboxRequest req) {
        service.update(id, req);
        return Result.ok();
    }

    @PostMapping("/{id}/enable")
    public Result<Void> enable(@PathVariable Long id) {
        service.enable(id);
        return Result.ok();
    }

    @PostMapping("/{id}/disable")
    public Result<Void> disable(@PathVariable Long id) {
        service.disable(id);
        return Result.ok();
    }

    /** 收件规则、本公司邮件开关与近 7 天没收的平台邮件 */
    @GetMapping("/rules")
    public Result<LeadReceiveRules> rules() {
        return Result.ok(rules.get());
    }

    /** 线索分配人也能在线索里为发件人加规则、改规则 */
    @PostMapping("/rules")
    @PreAuthorize(RULE_EDITOR)
    public Result<Map<String, Long>> createRule(@Valid @RequestBody LeadReceiveRules.SaveRequest req) {
        return Result.ok(Map.of("id", rules.create(req)));
    }

    @PutMapping("/rules/{id}")
    @PreAuthorize(RULE_EDITOR)
    public Result<Void> updateRule(@PathVariable Long id, @Valid @RequestBody LeadReceiveRules.SaveRequest req) {
        rules.update(id, req);
        return Result.ok();
    }

    @PostMapping("/rules/{id}/enable")
    public Result<Void> enableRule(@PathVariable Long id) {
        rules.setEnabled(id, true);
        return Result.ok();
    }

    @PostMapping("/rules/{id}/disable")
    public Result<Void> disableRule(@PathVariable Long id) {
        rules.setEnabled(id, false);
        return Result.ok();
    }

    /** 本公司的邮件不收 */
    @PutMapping("/rules/company")
    public Result<Void> blockCompany(@Valid @RequestBody LeadReceiveRules.CompanyRequest req) {
        rules.setBlockCompany(req.block());
        return Result.ok();
    }

    /** 把没收的平台地址加为平台通知 */
    @PostMapping("/platform-senders")
    public Result<Void> addPlatformSender(@Valid @RequestBody LeadReceiveRules.AddRequest req) {
        rules.addPlatformSender(req.address());
        return Result.ok();
    }
}
