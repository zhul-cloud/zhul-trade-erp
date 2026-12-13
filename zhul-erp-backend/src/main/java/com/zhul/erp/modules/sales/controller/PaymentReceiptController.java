package com.zhul.erp.modules.sales.controller;

import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.common.result.Result;
import com.zhul.erp.modules.sales.dto.ClaimReceiptRequest;
import com.zhul.erp.modules.sales.dto.ConfirmReceiptRequest;
import com.zhul.erp.modules.sales.dto.PlatformReceiptRequest;
import com.zhul.erp.modules.sales.dto.ReceiptRowVO;
import com.zhul.erp.modules.sales.dto.PiVO;
import com.zhul.erp.modules.sales.dto.ReceiptDeskQuery;
import com.zhul.erp.modules.sales.dto.ReceiptDeskRowVO;
import com.zhul.erp.modules.sales.dto.VoidReceiptRequest;
import com.zhul.erp.modules.sales.service.PaymentReceiptService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import com.zhul.erp.framework.storage.FileStorageService.FileLink;

/** PI 收款：上传水单需要「上传付款水单」，登记与作废到账需要「登记到账」（财务，入口为财务管理 → 到账登记）；均受 PI 数据范围限制 */
@RestController
@RequestMapping("/api/v1/sales/pis")
@RequiredArgsConstructor
public class PaymentReceiptController {

    private final PaymentReceiptService service;

    @PostMapping("/{id}/slips")
    @PreAuthorize("@perm.canAccessMenu('/sales/pi') and @perm.has('sales:pi:receipt-slip')")
    public Result<PiVO> uploadSlip(@PathVariable Long id, @RequestPart(value = "files", required = false) List<MultipartFile> files,
                                   @RequestParam(required = false) BigDecimal amount,
                                   @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate paidDate,
                                   @RequestParam(required = false) String paymentMethod,
                                   @RequestParam(required = false) String note,
                                   @RequestParam(required = false) BigDecimal receivedCny,
                                   @RequestParam(required = false) BigDecimal fee) {
        return Result.ok(service.uploadSlip(id, files, amount, paidDate, paymentMethod, note, receivedCny, fee));
    }

    @DeleteMapping("/{id}/slips/{slipId}")
    @PreAuthorize("@perm.canAccessMenu('/sales/pi') and @perm.has('sales:pi:receipt-slip')")
    public Result<PiVO> deleteSlip(@PathVariable Long id, @PathVariable Long slipId) {
        return Result.ok(service.deleteSlip(id, slipId));
    }

    @GetMapping("/{id}/slips/{slipId}/files/{index}/url")
    @PreAuthorize("@perm.canAccessMenu('/sales/pi') or @perm.has('sales:pi:receipt-confirm')")
    public Result<FileLink> slipFile(@PathVariable Long id, @PathVariable Long slipId, @PathVariable int index) {
        return Result.ok(service.slipLink(id, slipId, index));
    }

    @PostMapping("/{id}/receipts")
    @PreAuthorize("@perm.has('sales:pi:receipt-confirm')")
    public Result<PiVO> confirm(@PathVariable Long id, @Valid @RequestBody ConfirmReceiptRequest req) {
        return Result.ok(service.confirm(id, req));
    }

    /** 作废到账：有「登记到账」权限，或作废自己登记的平台收款（服务里校验） */
    @PostMapping("/{id}/receipts/{receiptId}/void")
    @PreAuthorize("@perm.has('sales:pi:receipt-confirm') or (@perm.canAccessMenu('/sales/pi') and @perm.has('sales:pi:platform-receipt'))")
    public Result<PiVO> voidReceipt(@PathVariable Long id, @PathVariable Long receiptId, @Valid @RequestBody VoidReceiptRequest req) {
        return Result.ok(service.voidReceipt(id, receiptId, req.getReason()));
    }

    @PostMapping("/{id}/platform-receipts")
    @PreAuthorize("@perm.canAccessMenu('/sales/pi') and @perm.has('sales:pi:platform-receipt')")
    public Result<PiVO> platformReceipt(@PathVariable Long id, @Valid @RequestBody PlatformReceiptRequest req) {
        return Result.ok(service.platformReceipt(id, req));
    }

    @GetMapping("/{id}/claimable-receipts/{receiptId}/files/{index}/url")
    @PreAuthorize("@perm.canAccessMenu('/sales/pi') and @perm.has('sales:pi:claim-receipt')")
    public Result<FileLink> claimableFile(@PathVariable Long id, @PathVariable Long receiptId, @PathVariable int index) {
        return Result.ok(service.claimableFileLink(id, receiptId, index));
    }

    @GetMapping("/{id}/claimable-receipts")
    @PreAuthorize("@perm.canAccessMenu('/sales/pi') and @perm.has('sales:pi:claim-receipt')")
    public Result<List<ReceiptRowVO>> claimable(@PathVariable Long id) {
        return Result.ok(service.claimable(id));
    }

    @PostMapping("/{id}/claim")
    @PreAuthorize("@perm.canAccessMenu('/sales/pi') and @perm.has('sales:pi:claim-receipt')")
    public Result<PiVO> claim(@PathVariable Long id, @Valid @RequestBody ClaimReceiptRequest req) {
        return Result.ok(service.claim(id, req));
    }

    /** 财务管理 → 收款单（待确认） */
    @PostMapping("/receipt-desk")
    @PreAuthorize("@perm.canAccessMenu('/finance/receipts') and @perm.has('sales:pi:receipt-confirm')")
    public Result<PageResult<ReceiptDeskRowVO>> desk(@RequestBody ReceiptDeskQuery query) {
        return Result.ok(service.desk(query));
    }

    @GetMapping("/receipt-settings")
    @PreAuthorize("@perm.canAccessMenu('/sales/pi') or @perm.has('sales:pi:receipt-confirm')")
    public Result<Map<String, BigDecimal>> settings(@RequestParam(required = false) String currency) {
        Map<String, BigDecimal> m = new java.util.HashMap<>(4);
        m.put("feeTolerance", service.feeTolerance());
        // 外币单据登记人民币收款时核对折合汇率（openspec rmb-wallet-receipt）
        if (currency != null && !currency.isBlank()) {
            m.put("systemRate", service.systemRate(currency));
        }
        return Result.ok(m);
    }
}
