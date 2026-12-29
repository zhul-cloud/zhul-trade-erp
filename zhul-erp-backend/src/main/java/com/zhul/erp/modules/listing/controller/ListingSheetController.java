package com.zhul.erp.modules.listing.controller;

import com.zhul.erp.common.result.Result;
import com.zhul.erp.modules.listing.dto.ListingRequests;
import com.zhul.erp.modules.listing.dto.ListingSheetVO;
import com.zhul.erp.modules.listing.service.ListingAiService;
import com.zhul.erp.modules.listing.service.ListingImages;
import com.zhul.erp.modules.listing.service.ListingSheetService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

import java.util.List;

/** 运营端发品单：填写、审核、核实；含成本和价格来源，只有「执行发品」权限的用户不能访问 */
@RestController
@RequestMapping("/api/v1/listing-sheets")
@RequiredArgsConstructor
public class ListingSheetController {

    private final ListingSheetService service;
    private final ListingAiService ai;
    private final ListingImages images;

    /** 主图、视频和公司图片，按上传顺序命名 */
    @GetMapping("/{taskId}/images.zip")
    @PreAuthorize(ListingTaskController.VIEW)
    public ResponseEntity<StreamingResponseBody> zip(@PathVariable Long taskId) {
        return ListingExecuteController.zip(images, service.zip(taskId), taskId);
    }

    @GetMapping("/{taskId}")
    @PreAuthorize(ListingTaskController.VIEW)
    public Result<ListingSheetVO> view(@PathVariable Long taskId) {
        return Result.ok(service.view(taskId));
    }

    @PutMapping("/{taskId}/field")
    @PreAuthorize(ListingTaskController.EDIT)
    public Result<ListingSheetVO> field(@PathVariable Long taskId, @Valid @RequestBody ListingRequests.Field req) {
        return Result.ok(service.saveField(taskId, req));
    }

    @PutMapping("/{taskId}/images")
    @PreAuthorize(ListingTaskController.EDIT)
    public Result<ListingSheetVO> images(@PathVariable Long taskId, @Valid @RequestBody ListingRequests.Images req) {
        return Result.ok(service.saveImages(taskId, req.keys()));
    }

    @PutMapping("/{taskId}/gallery")
    @PreAuthorize(ListingTaskController.EDIT)
    public Result<ListingSheetVO> gallery(@PathVariable Long taskId, @Valid @RequestBody ListingRequests.Gallery req) {
        return Result.ok(service.saveGallery(taskId, req.items()));
    }

    @PutMapping("/{taskId}/category")
    @PreAuthorize(ListingTaskController.EDIT)
    public Result<ListingSheetVO> category(@PathVariable Long taskId, @Valid @RequestBody ListingRequests.Category req) {
        return Result.ok(service.saveCategory(taskId, req.categoryId()));
    }

    @PostMapping("/{taskId}/review")
    @PreAuthorize(ListingTaskController.EDIT)
    public Result<ListingSheetVO> review(@PathVariable Long taskId, @RequestBody ListingRequests.Review req) {
        return Result.ok(service.review(taskId, req.confirms()));
    }

    @PostMapping("/{taskId}/withdraw")
    @PreAuthorize(ListingTaskController.EDIT)
    public Result<ListingSheetVO> withdraw(@PathVariable Long taskId) {
        return Result.ok(service.withdraw(taskId));
    }

    @PostMapping("/batch-review")
    @PreAuthorize(ListingTaskController.EDIT)
    public Result<List<ListingSheetService.BatchResult>> batchReview(@Valid @RequestBody ListingRequests.Ids req) {
        return Result.ok(service.batchReview(req.ids()));
    }

    @PostMapping("/ai")
    @PreAuthorize(ListingTaskController.EDIT)
    public Result<ListingAiService.Result> ai(@Valid @RequestBody ListingRequests.Ids req) {
        return Result.ok(ai.submit(req.ids()));
    }

    @PostMapping("/{taskId}/verify")
    @PreAuthorize(ListingTaskController.EDIT)
    public Result<Void> verify(@PathVariable Long taskId, @Valid @RequestBody ListingRequests.Submit req) {
        service.verify(taskId, req);
        return Result.ok(null);
    }

    @PostMapping("/{taskId}/return")
    @PreAuthorize(ListingTaskController.EDIT)
    public Result<Void> giveBack(@PathVariable Long taskId, @Valid @RequestBody ListingRequests.Reason req) {
        service.giveBack(taskId, req.reason());
        return Result.ok(null);
    }

    @PostMapping("/{taskId}/package-updated")
    @PreAuthorize(ListingTaskController.EDIT)
    public Result<Void> packageUpdated(@PathVariable Long taskId) {
        service.packageUpdated(taskId);
        return Result.ok(null);
    }
}
