package com.zhul.erp.modules.delivery.controller;

import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.common.result.Result;
import com.zhul.erp.modules.delivery.dto.ArrivalDetailVO;
import com.zhul.erp.modules.delivery.dto.ArrivalExportRequest;
import com.zhul.erp.modules.delivery.dto.ArrivalRowVO;
import com.zhul.erp.modules.delivery.dto.DeliveryQuery;
import com.zhul.erp.modules.delivery.dto.DocPhotoRequest;
import com.zhul.erp.modules.delivery.dto.PhotoCandidatesVO;
import com.zhul.erp.modules.delivery.dto.ExportRecordVO;
import com.zhul.erp.modules.delivery.dto.PackingPhotoRequest;
import com.zhul.erp.modules.delivery.dto.ShipRowVO;
import com.zhul.erp.modules.delivery.dto.ShippingDetailVO;
import com.zhul.erp.modules.delivery.service.CustomerDocJobs;
import com.zhul.erp.modules.delivery.service.CustomerDocService;
import com.zhul.erp.modules.delivery.service.DeliveryService;
import com.zhul.erp.modules.delivery.service.PackingPhotoService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** 交付跟进（openspec sales-shipping-workbench）：业务员给客户的到货清单、发货清单与箱照 */
@RestController
@RequestMapping("/api/v1/sales/delivery")
@RequiredArgsConstructor
public class DeliveryController {

    private static final String MENU = "@perm.canAccessMenu('/sales/delivery')";
    private static final String EXPORT = MENU + " and @perm.has('sales:delivery:export')";
    private static final String PHOTO = MENU + " and @perm.has('sales:delivery:photo')";

    private final DeliveryService service;
    private final CustomerDocService docs;
    private final CustomerDocJobs jobs;
    private final PackingPhotoService photos;

    /** 到货页签：进行中的销售订单，带各状态数量 */
    @PostMapping("/arrivals/page")
    @PreAuthorize(MENU)
    public Result<PageResult<ArrivalRowVO>> arrivals(@RequestBody DeliveryQuery q) {
        return Result.ok(service.arrivals(q));
    }

    /** 发货页签：已打包、已交货代的销售出库单（合并打包为一行） */
    @PostMapping("/shipments/page")
    @PreAuthorize(MENU)
    public Result<PageResult<ShipRowVO>> shipments(@RequestBody DeliveryQuery q) {
        return Result.ok(service.shipments(q));
    }

    @GetMapping("/arrivals/{soId}")
    @PreAuthorize(MENU)
    public Result<ArrivalDetailVO> arrival(@PathVariable Long soId) {
        return Result.ok(service.arrival(soId));
    }

    @GetMapping("/shipments/{outboundId}")
    @PreAuthorize(MENU)
    public Result<ShippingDetailVO> shipping(@PathVariable Long outboundId) {
        return Result.ok(service.shipping(outboundId));
    }

    /** 导出到货清单（同时保存风险天数、手填日期）：后台生成，马上返回「生成中」的导出记录 */
    @PostMapping("/arrivals/{soId}/export")
    @PreAuthorize(EXPORT)
    public Result<ExportRecordVO> exportArrival(@PathVariable Long soId, @Valid @RequestBody ArrivalExportRequest req) {
        return Result.ok(docs.exportArrival(soId, req));
    }

    @PostMapping("/shipments/{outboundId}/export")
    @PreAuthorize(EXPORT)
    public Result<ExportRecordVO> exportShipping(@PathVariable Long outboundId) {
        return Result.ok(docs.exportShipping(outboundId));
    }

    /** 一次导出的进度：抽屉开着时轮询 */
    @GetMapping("/exports/{id}")
    @PreAuthorize(EXPORT)
    public Result<ExportRecordVO> export(@PathVariable Long id) {
        return Result.ok(docs.exportRecord(id));
    }

    /** 生成完已在抽屉里自动下载：对应的通知标为已读 */
    @PostMapping("/exports/{id}/seen")
    @PreAuthorize(EXPORT)
    public Result<Void> exportSeen(@PathVariable Long id) {
        jobs.seen(id);
        return Result.ok(null);
    }

    /** 到货清单一个型号的选图弹窗（openspec feedback-1215） */
    @GetMapping("/arrivals/{soId}/items/{soItemId}/photo-candidates")
    @PreAuthorize(EXPORT)
    public Result<PhotoCandidatesVO> arrivalPhotoCandidates(@PathVariable Long soId, @PathVariable Long soItemId) {
        return Result.ok(service.arrivalPhotoCandidates(soId, soItemId));
    }

    /** 保存到货清单一个型号选的照片，或恢复自动 */
    @PutMapping("/arrivals/{soId}/items/{soItemId}/photos")
    @PreAuthorize(EXPORT)
    public Result<ArrivalDetailVO> saveArrivalPhotos(@PathVariable Long soId, @PathVariable Long soItemId,
                                                     @Valid @RequestBody DocPhotoRequest req) {
        return Result.ok(service.saveArrivalPhotos(soId, soItemId, req));
    }

    @GetMapping("/shipments/{outboundId}/items/{soItemId}/photo-candidates")
    @PreAuthorize(EXPORT)
    public Result<PhotoCandidatesVO> shippingPhotoCandidates(@PathVariable Long outboundId, @PathVariable Long soItemId) {
        return Result.ok(service.shippingPhotoCandidates(outboundId, soItemId));
    }

    /** 保存发货清单型号汇总一行附的商品图（refs 为空即不附） */
    @PutMapping("/shipments/{outboundId}/items/{soItemId}/photos")
    @PreAuthorize(EXPORT)
    public Result<ShippingDetailVO> saveShippingPhotos(@PathVariable Long outboundId, @PathVariable Long soItemId,
                                                       @Valid @RequestBody DocPhotoRequest req) {
        return Result.ok(service.saveShippingPhotos(outboundId, soItemId, req));
    }

    /** 添加箱照、合照，或把照片改归到另一箱 / 未归箱 */
    @PostMapping("/shipments/{outboundId}/photos")
    @PreAuthorize(PHOTO)
    public Result<ShippingDetailVO> assign(@PathVariable Long outboundId, @Valid @RequestBody PackingPhotoRequest req) {
        return Result.ok(photos.assign(outboundId, req));
    }

    @DeleteMapping("/shipments/{outboundId}/photos/{attachmentId}")
    @PreAuthorize(PHOTO)
    public Result<ShippingDetailVO> remove(@PathVariable Long outboundId, @PathVariable Long attachmentId) {
        return Result.ok(photos.remove(outboundId, attachmentId));
    }
}
