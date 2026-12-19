package com.zhul.erp.modules.lead.controller;

import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.common.result.Result;
import com.zhul.erp.framework.storage.FileStorageService.FileLink;
import com.zhul.erp.modules.lead.dto.LeadAccuracyVO;
import com.zhul.erp.modules.lead.dto.LeadActionRequests;
import com.zhul.erp.modules.lead.dto.LeadConfirmRequest;
import com.zhul.erp.modules.lead.dto.LeadPageQuery;
import com.zhul.erp.modules.lead.dto.LeadPendingVO;
import com.zhul.erp.modules.lead.dto.LeadVO;
import com.zhul.erp.modules.lead.service.LeadActionService;
import com.zhul.erp.modules.lead.service.LeadQueryService;
import com.zhul.erp.modules.lead.support.MailHtml;
import com.zhul.erp.modules.lead.service.LeadTranslateService;
import com.zhul.erp.modules.lead.service.LeadUndoService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/** 线索管理（spec crm/lead-intake）：能进菜单就能处理自己范围内的线索；分配、准确率要「分配线索」权限 */
@RestController
@RequestMapping("/api/v1/crm/leads")
@RequiredArgsConstructor
public class LeadController {

    private static final String MENU = "@perm.canAccessMenu('/crm/leads')";
    private static final String ASSIGN = MENU + " and @perm.has('crm:lead:assign')";

    private final LeadQueryService queries;
    private final LeadActionService actions;
    private final LeadTranslateService translations;
    private final LeadUndoService undoes;

    @PostMapping("/page")
    @PreAuthorize(MENU)
    public Result<PageResult<LeadVO>> page(@RequestBody LeadPageQuery q) {
        return Result.ok(queries.page(q));
    }

    @GetMapping("/pending-count")
    @PreAuthorize(MENU)
    public Result<LeadPendingVO> pendingCount(@RequestParam(defaultValue = "false") boolean mine) {
        return Result.ok(queries.pendingCount(mine));
    }

    @GetMapping("/accuracy")
    @PreAuthorize(ASSIGN)
    public Result<List<LeadAccuracyVO>> accuracy(@RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                                 @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return Result.ok(queries.accuracy(from, to));
    }

    @GetMapping("/{id}")
    @PreAuthorize(MENU)
    public Result<LeadVO.Detail> detail(@PathVariable Long id) {
        return Result.ok(queries.detail(id));
    }

    @GetMapping("/{id}/attachments/{index}/link")
    @PreAuthorize(MENU)
    public Result<FileLink> attachmentLink(@PathVariable Long id, @PathVariable int index,
                                           @RequestParam(defaultValue = "false") boolean download) {
        return Result.ok(queries.attachmentLink(id, index, download));
    }

    /** 原邮件：清理后的网页正文，外部图片地址在 data-src 里 */
    @GetMapping("/{id}/mail-html")
    @PreAuthorize(MENU)
    public Result<MailHtml.Result> mailHtml(@PathVariable Long id) {
        return Result.ok(queries.mailHtml(id));
    }

    /** 补填联系方式后重新匹配客户，只返回结果 */
    @PostMapping("/{id}/match")
    @PreAuthorize(MENU)
    public Result<LeadVO.Match> match(@PathVariable Long id, @Valid @RequestBody LeadActionRequests.Match req) {
        return Result.ok(queries.rematch(id, req));
    }

    @PostMapping("/{id}/confirm")
    @PreAuthorize(MENU)
    public Result<LeadVO> confirm(@PathVariable Long id, @Valid @RequestBody LeadConfirmRequest req) {
        actions.confirm(id, req);
        return Result.ok(queries.handled(id));
    }

    @PostMapping("/{id}/assign")
    @PreAuthorize(ASSIGN)
    public Result<Void> assign(@PathVariable Long id, @Valid @RequestBody LeadActionRequests.Assign req) {
        actions.assign(id, req.ownerId());
        return Result.ok();
    }

    @PostMapping("/ignore")
    @PreAuthorize(MENU)
    public Result<Map<String, Integer>> ignore(@Valid @RequestBody LeadActionRequests.Ignore req) {
        return Result.ok(Map.of("count", actions.ignore(req.ids(), req.reason(), req.note())));
    }

    /** 撤销刚才的批量忽略：回到「建议忽略」 */
    @PostMapping("/ignore/undo")
    @PreAuthorize(MENU)
    public Result<Void> undoIgnore(@Valid @RequestBody LeadActionRequests.Undo req) {
        actions.undoIgnore(req.ids());
        return Result.ok();
    }

    @PostMapping("/{id}/restore")
    @PreAuthorize(MENU)
    public Result<Void> restore(@PathVariable Long id) {
        actions.restore(id);
        return Result.ok();
    }

    /** 撤销自动处理；stopped 为因撤销太多自动关闭的类别名称，没关闭时为空串 */
    @PostMapping("/{id}/auto-undo")
    @PreAuthorize(MENU)
    public Result<Map<String, String>> undoAuto(@PathVariable Long id) {
        String stopped = undoes.undo(id);
        return Result.ok(Map.of("stopped", stopped == null ? "" : stopped));
    }

    /** 邮件译成中文：已有译文直接返回，否则提交翻译，页面轮询详情 */
    @PostMapping("/{id}/translate")
    @PreAuthorize(MENU)
    public Result<LeadVO.Translation> translate(@PathVariable Long id) {
        return Result.ok(translations.translate(id));
    }

    @PostMapping("/{id}/recognize")
    @PreAuthorize(MENU)
    public Result<Void> recognize(@PathVariable Long id) {
        actions.recognizeAgain(id);
        return Result.ok();
    }
}
