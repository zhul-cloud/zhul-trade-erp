package com.zhul.erp.modules.inquiry.sourcing.controller;

import com.zhul.erp.modules.inquiry.sourcing.dto.ReturnPreviewVO;
import com.zhul.erp.modules.inquiry.sourcing.dto.SalesPendingVO;
import com.zhul.erp.modules.inquiry.sourcing.dto.TaskIdsRequest;
import com.zhul.erp.modules.inquiry.sourcing.service.SourcingTaskService;

import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.common.result.Result;
import com.zhul.erp.modules.attachment.dto.AttachmentVO;
import com.zhul.erp.modules.inquiry.sourcing.dto.ActualModelRequest;
import com.zhul.erp.modules.inquiry.sourcing.dto.ItemPhotosRequest;
import com.zhul.erp.modules.inquiry.sourcing.service.ItemPhotoService;
import com.zhul.erp.modules.inquiry.sourcing.dto.ImportConfirmRequest;
import com.zhul.erp.modules.inquiry.sourcing.dto.ImportFileVO;
import com.zhul.erp.modules.inquiry.sourcing.dto.MyTaskDetailVO;
import com.zhul.erp.modules.inquiry.sourcing.dto.MyTaskItemVO;
import com.zhul.erp.modules.inquiry.sourcing.dto.MyTaskVO;
import com.zhul.erp.modules.inquiry.sourcing.dto.PasteAiRequest;
import com.zhul.erp.modules.inquiry.sourcing.dto.PasteAiVO;
import com.zhul.erp.modules.inquiry.sourcing.dto.PastePreviewRequest;
import com.zhul.erp.modules.inquiry.sourcing.dto.PastePreviewVO;
import com.zhul.erp.modules.inquiry.sourcing.dto.ReturnTaskRequest;
import com.zhul.erp.modules.inquiry.sourcing.dto.SaveQuotesRequest;
import com.zhul.erp.modules.inquiry.sourcing.dto.SupplementQuotesRequest;
import com.zhul.erp.modules.inquiry.sourcing.service.impl.ItemPriceHistory;
import com.zhul.erp.modules.inquiry.sourcing.service.MyTaskService;
import com.zhul.erp.modules.inquiry.sourcing.service.QuoteAiService;
import com.zhul.erp.modules.inquiry.sourcing.service.SourcingExcelService;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import com.zhul.erp.modules.inquiry.sourcing.dto.TaskNameplatesVO;
import com.zhul.erp.framework.storage.FileStorageService.FileLink;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import com.zhul.erp.modules.inquiry.sourcing.dto.WithdrawPreviewVO;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.List;

/** 我的询价任务（采购与兼职采购）：只操作分配给自己的任务 */
@RestController
@RequestMapping("/api/v1/inquiry/my-tasks")
@RequiredArgsConstructor
@PreAuthorize("@perm.canAccessMenu('/inquiry/my-tasks')")
public class MyTaskController {

    private final MyTaskService myTaskService;
    private final SourcingTaskService sourcingTaskService;
    private final SourcingExcelService excelService;
    private final QuoteAiService quoteAiService;
    private final ItemPhotoService itemPhotoService;

    @GetMapping
    public Result<List<MyTaskVO>> list(@RequestParam(defaultValue = "false") boolean done,
                                       @RequestParam(required = false) String keyword) {
        return Result.ok(myTaskService.myTasks(done, keyword));
    }

    /** 已回价：分页 */
    @GetMapping("/done")
    public Result<PageResult<MyTaskVO>> done(@RequestParam(required = false) String keyword,
                                             @RequestParam(defaultValue = "1") int page,
                                             @RequestParam(defaultValue = "20") int pageSize) {
        return Result.ok(myTaskService.doneTasks(keyword, page, pageSize));
    }

    @GetMapping("/{id}/items/{itemId}/history")
    public Result<ItemPriceHistory.Detail> itemHistory(@PathVariable Long id, @PathVariable Long itemId) {
        return Result.ok(myTaskService.itemHistory(id, itemId));
    }

    @GetMapping("/{id}")
    public Result<MyTaskDetailVO> detail(@PathVariable Long id) {
        return Result.ok(myTaskService.detail(id));
    }

    /** 任务里能看到的铭牌图片 */
    @GetMapping("/{id}/nameplates")
    public Result<TaskNameplatesVO> nameplates(@PathVariable Long id) {
        return Result.ok(myTaskService.nameplates(id));
    }

    /** 铭牌图片的临时访问链接：download=true 时强制下载，否则预览 */
    @GetMapping("/{id}/nameplates/{attachmentId}/url")
    public Result<FileLink> nameplateUrl(@PathVariable Long id, @PathVariable Long attachmentId,
                                         @RequestParam(defaultValue = "false") boolean download) {
        return Result.ok(myTaskService.nameplateLink(id, attachmentId, download));
    }

    @PutMapping("/{id}/quotes")
    public Result<Void> saveQuotes(@PathVariable Long id, @Valid @RequestBody SaveQuotesRequest req) {
        myTaskService.saveQuotes(id, req);
        return Result.ok();
    }

    /** 型号报给客户后补充新渠道价 */
    @PostMapping("/{id}/items/{itemId}/supplements")
    public Result<Void> supplement(@PathVariable Long id, @PathVariable Long itemId, @Valid @RequestBody SupplementQuotesRequest req) {
        myTaskService.supplement(id, itemId, req);
        return Result.ok();
    }

    @DeleteMapping("/{id}/items/{itemId}/supplements/{quoteId}")
    public Result<Void> removeSupplement(@PathVariable Long id, @PathVariable Long itemId, @PathVariable Long quoteId) {
        myTaskService.removeSupplement(id, itemId, quoteId);
        return Result.ok();
    }

    @PostMapping("/{id}/paste-preview")
    public Result<PastePreviewVO> pastePreview(@PathVariable Long id, @Valid @RequestBody PastePreviewRequest req) {
        return Result.ok(myTaskService.pastePreview(id, req.getText()));
    }

    /** 租户是否开启了 AI：没开启时粘贴报价只有「按规则识别」 */
    @GetMapping("/paste-ai/enabled")
    public Result<Boolean> pasteAiEnabled() {
        return Result.ok(quoteAiService.enabled());
    }

    /** AI 识别粘贴的报价：异步，返回识别任务 id，前端轮询结果 */
    @PostMapping("/{id}/paste-ai")
    public Result<PasteAiVO> pasteAi(@PathVariable Long id, @Valid @RequestBody PasteAiRequest req) {
        return Result.ok(quoteAiService.start(id, req.getText()));
    }

    @GetMapping("/{id}/paste-ai/{aiTaskId}")
    public Result<PasteAiVO> pasteAiResult(@PathVariable Long id, @PathVariable Long aiTaskId) {
        return Result.ok(quoteAiService.result(id, aiTaskId));
    }

    @PostMapping("/{id}/paste-ai/{aiTaskId}/cancel")
    public Result<Void> pasteAiCancel(@PathVariable Long id, @PathVariable Long aiTaskId) {
        quoteAiService.cancel(id, aiTaskId);
        return Result.ok();
    }

    /** 采购回填真实型号（离开输入框即保存，不受报价锁定限制） */
    @PutMapping("/{id}/items/{itemId}/actual-model")
    public Result<MyTaskItemVO> saveActualModel(@PathVariable Long id, @PathVariable Long itemId,
                                               @Valid @RequestBody ActualModelRequest req) {
        return Result.ok(myTaskService.saveActualModel(id, itemId, req.getActualModel()));
    }

    /** 给已回价的型号补传实物图，已报给客户后也可以；返回该型号的全部实物图 */
    @PostMapping("/{id}/items/{itemId}/photos")
    public Result<List<AttachmentVO>> addPhotos(@PathVariable Long id, @PathVariable Long itemId,
                                                @Valid @RequestBody ItemPhotosRequest req) {
        return Result.ok(itemPhotoService.add(id, itemId, req.getAttachmentIds()));
    }

    @DeleteMapping("/{id}/items/{itemId}/photos/{attachmentId}")
    public Result<List<AttachmentVO>> removePhoto(@PathVariable Long id, @PathVariable Long itemId, @PathVariable Long attachmentId) {
        return Result.ok(itemPhotoService.remove(id, itemId, attachmentId));
    }

    @PostMapping("/{id}/return")
    public Result<Void> returnTask(@PathVariable Long id, @Valid @RequestBody ReturnTaskRequest req) {
        myTaskService.returnTask(id, req);
        return Result.ok();
    }

    @GetMapping("/{id}/return-preview")
    public Result<ReturnPreviewVO> returnPreview(@PathVariable Long id) {
        return Result.ok(myTaskService.returnPreview(id));
    }

    /** 询盘负责人待认领的任务 */
    @GetMapping("/sales-pending")
    public Result<SalesPendingVO> salesPending(@RequestParam(defaultValue = "1") int page,
                                               @RequestParam(defaultValue = "20") int pageSize) {
        return Result.ok(sourcingTaskService.salesPending(page, pageSize));
    }

    /** 询盘负责人认领：任务进入本人的我的询价 */
    @PostMapping("/claim")
    public Result<Void> claim(@Valid @RequestBody TaskIdsRequest req) {
        sourcingTaskService.claim(req.getTaskIds());
        return Result.ok();
    }

    @GetMapping("/{id}/withdraw-preview")
    public Result<WithdrawPreviewVO> withdrawPreview(@PathVariable Long id) {
        return Result.ok(myTaskService.withdrawPreview(id));
    }

    @PostMapping("/{id}/withdraw")
    public Result<Void> withdraw(@PathVariable Long id) {
        myTaskService.withdraw(id);
        return Result.ok();
    }

    @GetMapping("/package")
    public void download(@RequestParam List<Long> taskIds, HttpServletResponse response) throws IOException {
        ExcelResponses.write(excelService.download(taskIds, false), response);
    }

    @PostMapping("/import/preview")
    public Result<List<ImportFileVO>> importPreview(@RequestPart("files") List<MultipartFile> files) {
        return Result.ok(excelService.preview(files, false));
    }

    @PostMapping("/import/confirm")
    public Result<Void> importConfirm(@Valid @RequestBody ImportConfirmRequest req) {
        excelService.confirm(req, false);
        return Result.ok();
    }
}
