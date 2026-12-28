package com.zhul.erp.modules.finance.controller;

import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.common.result.Result;
import com.zhul.erp.modules.finance.dto.CreatePaySheetRequest;
import com.zhul.erp.modules.finance.dto.ExportPaySheetRequest;
import com.zhul.erp.modules.finance.dto.PayCommissionOrderVO;
import com.zhul.erp.modules.finance.dto.PayPayrollRequest;
import com.zhul.erp.modules.finance.dto.PaySheetCheckVO;
import com.zhul.erp.modules.finance.dto.PaySheetVO;
import com.zhul.erp.modules.finance.dto.SavePaySheetLineRequest;
import com.zhul.erp.modules.finance.dto.VoidPaymentRequest;
import com.zhul.erp.modules.finance.service.PaySheetExportService;
import com.zhul.erp.modules.finance.service.PaySheetService;
import com.zhul.erp.modules.system.doclog.DocAttachRequest;
import com.zhul.erp.modules.system.doclog.DocRemarkRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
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

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

/** 财务管理 → 工资管理：工资表（spec finance/payroll） */
@RestController
@RequestMapping("/api/v1/finance/payroll/sheets")
@RequiredArgsConstructor
public class PaySheetController {

    private static final String MENU = "@perm.canAccessMenu('/finance/payroll')";
    private static final String EDIT = MENU + " and @perm.has('finance:payroll:edit')";
    private static final String SETTLE = MENU + " and @perm.has('finance:payroll:settle')";
    private static final String PAY = MENU + " and @perm.has('finance:payment:register')";

    private final PaySheetService service;
    private final PaySheetExportService exports;

    @GetMapping
    @PreAuthorize(MENU)
    public Result<PageResult<PaySheetVO>> page(@RequestParam(required = false) String monthFrom,
                                               @RequestParam(required = false) String monthTo,
                                               @RequestParam(required = false) Integer businessUnitId,
                                               @RequestParam(required = false) Integer status,
                                               @RequestParam(required = false) Integer page,
                                               @RequestParam(required = false) Integer pageSize) {
        return Result.ok(service.page(monthFrom, monthTo, businessUnitId, status, page, pageSize));
    }

    @GetMapping("/{id}")
    @PreAuthorize(MENU)
    public Result<PaySheetVO> detail(@PathVariable Long id) {
        return Result.ok(service.detail(id));
    }

    @PostMapping
    @PreAuthorize(EDIT)
    public Result<PaySheetVO> create(@Valid @RequestBody CreatePaySheetRequest req) {
        return Result.ok(service.create(req.getBusinessUnitId(), req.getPayMonth()));
    }

    @PutMapping("/{id}/lines/{lineId}")
    @PreAuthorize(EDIT)
    public Result<PaySheetVO> saveLine(@PathVariable Long id, @PathVariable Long lineId, @Valid @RequestBody SavePaySheetLineRequest req) {
        return Result.ok(service.saveLine(id, lineId, req));
    }

    @GetMapping("/{id}/lines/{lineId}/orders")
    @PreAuthorize(MENU)
    public Result<List<PayCommissionOrderVO>> orders(@PathVariable Long id, @PathVariable Long lineId) {
        return Result.ok(service.commissionOrders(id, lineId));
    }

    @PutMapping("/{id}/due-days")
    @PreAuthorize(EDIT)
    public Result<PaySheetVO> dueDays(@PathVariable Long id, @RequestBody Map<String, BigDecimal> body) {
        return Result.ok(service.setDueDays(id, body.get("dueDays")));
    }

    @PostMapping("/{id}/recalculate")
    @PreAuthorize(EDIT)
    public Result<PaySheetVO> recalculate(@PathVariable Long id) {
        return Result.ok(service.recalculate(id));
    }

    @PostMapping("/{id}/void")
    @PreAuthorize(EDIT)
    public Result<PaySheetVO> voidSheet(@PathVariable Long id, @Valid @RequestBody VoidPaymentRequest req) {
        return Result.ok(service.voidSheet(id, req.getReason()));
    }

    @GetMapping("/{id}/settle-check")
    @PreAuthorize(SETTLE)
    public Result<PaySheetCheckVO> check(@PathVariable Long id) {
        return Result.ok(service.check(id));
    }

    /** expectedNet：确认框里显示的实发合计，与最新的不一致时拒绝 */
    @PostMapping("/{id}/settle")
    @PreAuthorize(SETTLE)
    public Result<PaySheetVO> settle(@PathVariable Long id, @RequestBody Map<String, BigDecimal> body) {
        BigDecimal net = body.get("expectedNet");
        if (net == null) {
            throw new BizException("缺少实发合计，请刷新后重试");
        }
        return Result.ok(service.settle(id, net));
    }

    @PostMapping("/{id}/unsettle")
    @PreAuthorize(SETTLE)
    public Result<PaySheetVO> unsettle(@PathVariable Long id, @Valid @RequestBody VoidPaymentRequest req) {
        return Result.ok(service.unsettle(id, req.getReason()));
    }

    @PostMapping("/{id}/payments")
    @PreAuthorize(PAY)
    public Result<PaySheetVO> pay(@PathVariable Long id, @Valid @RequestBody PayPayrollRequest req) {
        return Result.ok(service.pay(id, req));
    }

    @PostMapping("/{id}/export")
    @PreAuthorize(MENU)
    public ResponseEntity<byte[]> export(@PathVariable Long id, @Valid @RequestBody ExportPaySheetRequest req) {
        PaySheetExportService.ExportFile f = exports.export(id, req);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment()
                        .filename(f.name(), StandardCharsets.UTF_8).build().toString())
                .contentType(MediaType.APPLICATION_OCTET_STREAM)
                .body(f.bytes());
    }

    @PostMapping("/{id}/remark")
    @PreAuthorize(EDIT)
    public Result<PaySheetVO> remark(@PathVariable Long id, @Valid @RequestBody DocRemarkRequest req) {
        return Result.ok(service.remark(id, req.getRemark()));
    }

    @PostMapping("/{id}/attachments")
    @PreAuthorize(EDIT)
    public Result<PaySheetVO> attach(@PathVariable Long id, @Valid @RequestBody DocAttachRequest req) {
        return Result.ok(service.attach(id, req.getIds()));
    }

    @DeleteMapping("/{id}/attachments/{attachmentId}")
    @PreAuthorize(EDIT)
    public Result<PaySheetVO> removeAttachment(@PathVariable Long id, @PathVariable Long attachmentId) {
        return Result.ok(service.removeAttachment(id, attachmentId));
    }
}
