package com.zhul.erp.modules.finance.controller;

import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.common.result.Result;
import com.zhul.erp.modules.finance.dto.FundBalanceVO;
import com.zhul.erp.modules.finance.dto.FundLedgerQuery;
import com.zhul.erp.modules.finance.dto.FundLedgerVO;
import com.zhul.erp.modules.finance.dto.FundReconcileVO;
import com.zhul.erp.modules.finance.dto.FundSettingsVO;
import com.zhul.erp.modules.finance.dto.FundTransferQuery;
import com.zhul.erp.modules.finance.dto.FundTransferVO;
import com.zhul.erp.modules.finance.dto.SaveFundReconcileRequest;
import com.zhul.erp.modules.finance.dto.SaveFundSettingsRequest;
import com.zhul.erp.modules.finance.dto.SaveFundTransferRequest;
import com.zhul.erp.modules.finance.dto.VoidPaymentRequest;
import com.zhul.erp.modules.finance.service.FundService;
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

import java.time.LocalDate;
import java.util.List;

/** 资金余额、账户流水、对账、转账单、起算日与期初（spec finance/fund-ledger） */
@RestController
@RequestMapping("/api/v1/finance/funds")
@RequiredArgsConstructor
public class FundController {

    private static final String BALANCE = "@perm.canAccessMenu('/finance/fund-balances')";
    private static final String RECONCILE = BALANCE + " and @perm.has('finance:fund:reconcile')";
    private static final String TRANSFER_MENU = "@perm.canAccessMenu('/finance/fund-transfers')";
    private static final String TRANSFER = TRANSFER_MENU + " and @perm.has('finance:fund:transfer')";
    private static final String SETTINGS_VIEW = "@perm.canAccessMenu('/system/bank-account') or " + BALANCE;
    private static final String SETTINGS_EDIT = "@perm.has('system:bank-account:opening')";

    private final FundService service;

    @GetMapping("/balances")
    @PreAuthorize(BALANCE)
    public Result<FundBalanceVO> balances(@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
        return Result.ok(service.balances(date));
    }

    @GetMapping("/ledger")
    @PreAuthorize(BALANCE)
    public Result<FundLedgerVO> ledger(FundLedgerQuery q) {
        return Result.ok(service.ledger(q));
    }

    @GetMapping("/reconciles")
    @PreAuthorize(BALANCE)
    public Result<List<FundReconcileVO>> reconciles(@RequestParam Integer accountId, @RequestParam String currencyCode) {
        return Result.ok(service.reconciles(accountId, currencyCode));
    }

    @PostMapping("/reconciles")
    @PreAuthorize(RECONCILE)
    public Result<FundReconcileVO> reconcile(@Valid @RequestBody SaveFundReconcileRequest req) {
        return Result.ok(service.reconcile(req));
    }

    @PostMapping("/reconciles/{id}/void")
    @PreAuthorize(RECONCILE)
    public Result<FundReconcileVO> voidReconcile(@PathVariable Long id, @Valid @RequestBody VoidPaymentRequest req) {
        return Result.ok(service.voidReconcile(id, req.getReason()));
    }

    @GetMapping("/settings")
    @PreAuthorize(SETTINGS_VIEW)
    public Result<FundSettingsVO> settings() {
        return Result.ok(service.settings());
    }

    @PutMapping("/settings")
    @PreAuthorize(SETTINGS_EDIT)
    public Result<FundSettingsVO> saveSettings(@RequestBody SaveFundSettingsRequest req) {
        return Result.ok(service.saveSettings(req));
    }

    @GetMapping("/transfers")
    @PreAuthorize(TRANSFER_MENU)
    public Result<PageResult<FundTransferVO>> transfers(FundTransferQuery q) {
        return Result.ok(service.transfers(q));
    }

    @GetMapping("/transfers/{id}")
    @PreAuthorize(TRANSFER_MENU)
    public Result<FundTransferVO> transfer(@PathVariable Long id) {
        return Result.ok(service.transfer(id));
    }

    @PostMapping("/transfers")
    @PreAuthorize(TRANSFER)
    public Result<FundTransferVO> createTransfer(@Valid @RequestBody SaveFundTransferRequest req) {
        return Result.ok(service.createTransfer(req));
    }

    @PostMapping("/transfers/{id}/void")
    @PreAuthorize(TRANSFER)
    public Result<FundTransferVO> voidTransfer(@PathVariable Long id, @Valid @RequestBody VoidPaymentRequest req) {
        return Result.ok(service.voidTransfer(id, req.getReason()));
    }

    @PostMapping("/transfers/{id}/remark")
    @PreAuthorize(TRANSFER)
    public Result<FundTransferVO> transferRemark(@PathVariable Long id,
                                                 @Valid @RequestBody com.zhul.erp.modules.system.doclog.DocRemarkRequest req) {
        return Result.ok(service.transferRemark(id, req.getRemark()));
    }

    @PostMapping("/transfers/{id}/attachments")
    @PreAuthorize(TRANSFER)
    public Result<FundTransferVO> transferAttach(@PathVariable Long id,
                                                 @Valid @RequestBody com.zhul.erp.modules.system.doclog.DocAttachRequest req) {
        return Result.ok(service.transferAttach(id, req.getIds()));
    }

    @DeleteMapping("/transfers/{id}/attachments/{attachmentId}")
    @PreAuthorize(TRANSFER)
    public Result<FundTransferVO> transferRemoveAttachment(@PathVariable Long id, @PathVariable Long attachmentId) {
        return Result.ok(service.transferRemoveAttachment(id, attachmentId));
    }
}
