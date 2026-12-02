package com.zhul.erp.modules.finance.controller;

import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.common.result.Result;
import com.zhul.erp.modules.finance.dto.PartTimeDailyVO;
import com.zhul.erp.modules.finance.dto.PartTimePayeeVO;
import com.zhul.erp.modules.finance.dto.PartTimePendingVO;
import com.zhul.erp.modules.finance.dto.PartTimePieceVO;
import com.zhul.erp.modules.finance.dto.PartTimeSettlementVO;
import com.zhul.erp.modules.finance.dto.SettlePartTimeRequest;
import com.zhul.erp.modules.finance.dto.VoidPaymentRequest;
import com.zhul.erp.modules.finance.service.PartTimePieceService;
import com.zhul.erp.modules.finance.service.PartTimeSettlementService;
import com.zhul.erp.modules.system.doclog.DocAttachRequest;
import com.zhul.erp.modules.system.doclog.DocRemarkRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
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
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/** 财务管理 → 兼职结算（spec finance/part-time-settlement） */
@RestController
@RequestMapping("/api/v1/finance/part-time-settlements")
@RequiredArgsConstructor
public class PartTimeSettlementController {

    private static final String MENU = "@perm.canAccessMenu('/finance/part-time-settlements')";
    private static final String SETTLE = MENU + " and @perm.has('finance:part-time:settle')";
    /** 结算、作废会登记或作废私对私付款，另要「付款登记」权限（与私对私费用单一致） */
    private static final String PAY = SETTLE + " and @perm.has('finance:payment:register')";

    private final PartTimeSettlementService service;
    private final PartTimePieceService pieces;

    @GetMapping("/pending")
    @PreAuthorize(MENU)
    public Result<List<PartTimePendingVO>> pending(@RequestParam(required = false) Long userId,
                                                   @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                                   @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return Result.ok(service.pending(userId, from, to));
    }

    @GetMapping("/pieces")
    @PreAuthorize(MENU)
    public Result<PageResult<PartTimePieceVO>> pieces(@RequestParam(required = false) Long userId,
                                                      @RequestParam(required = false) Long settlementId,
                                                      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                                      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                                                      @RequestParam(required = false) Integer page,
                                                      @RequestParam(required = false) Integer pageSize) {
        return Result.ok(service.pieceList(userId, settlementId, from, to, page, pageSize));
    }

    @GetMapping("/daily")
    @PreAuthorize(MENU)
    public Result<PartTimeDailyVO> daily(@RequestParam(required = false) Long userId,
                                         @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                         @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return Result.ok(service.daily(userId, from, to));
    }

    @GetMapping("/price")
    @PreAuthorize(MENU)
    public Result<Map<String, BigDecimal>> price() {
        return Result.ok(Map.of("price", pieces.price()));
    }

    @PutMapping("/price")
    @PreAuthorize(SETTLE)
    public Result<Map<String, BigDecimal>> setPrice(@RequestBody Map<String, BigDecimal> body) {
        return Result.ok(Map.of("price", pieces.setPrice(body == null ? null : body.get("price"))));
    }

    @GetMapping("/last-payee")
    @PreAuthorize(SETTLE)
    public Result<PartTimePayeeVO> lastPayee(@RequestParam Long userId) {
        return Result.ok(service.lastPayee(userId));
    }

    @PostMapping
    @PreAuthorize(PAY)
    public Result<PartTimeSettlementVO> settle(@Valid @RequestBody SettlePartTimeRequest req) {
        return Result.ok(service.settle(req));
    }

    @GetMapping
    @PreAuthorize(MENU)
    public Result<PageResult<PartTimeSettlementVO>> page(@RequestParam(required = false) String keyword,
                                                         @RequestParam(required = false) Integer status,
                                                         @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate payFrom,
                                                         @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate payTo,
                                                         @RequestParam(required = false) Integer page,
                                                         @RequestParam(required = false) Integer pageSize) {
        return Result.ok(service.page(keyword, status, payFrom, payTo, page, pageSize));
    }

    @GetMapping("/{id}")
    @PreAuthorize(MENU)
    public Result<PartTimeSettlementVO> detail(@PathVariable Long id) {
        return Result.ok(service.detail(id));
    }

    @PostMapping("/{id}/void")
    @PreAuthorize(PAY)
    public Result<PartTimeSettlementVO> voidSettlement(@PathVariable Long id, @Valid @RequestBody VoidPaymentRequest req) {
        return Result.ok(service.voidSettlement(id, req.getReason()));
    }

    @PostMapping("/{id}/remark")
    @PreAuthorize(SETTLE)
    public Result<PartTimeSettlementVO> remark(@PathVariable Long id, @Valid @RequestBody DocRemarkRequest req) {
        return Result.ok(service.remark(id, req.getRemark()));
    }

    @PostMapping("/{id}/attachments")
    @PreAuthorize(SETTLE)
    public Result<PartTimeSettlementVO> attach(@PathVariable Long id, @Valid @RequestBody DocAttachRequest req) {
        return Result.ok(service.attach(id, req.getIds()));
    }

    @DeleteMapping("/{id}/attachments/{attachmentId}")
    @PreAuthorize(SETTLE)
    public Result<PartTimeSettlementVO> removeAttachment(@PathVariable Long id, @PathVariable Long attachmentId) {
        return Result.ok(service.removeAttachment(id, attachmentId));
    }
}
