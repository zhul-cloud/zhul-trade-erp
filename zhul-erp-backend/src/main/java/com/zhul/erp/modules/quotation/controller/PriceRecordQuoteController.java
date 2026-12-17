package com.zhul.erp.modules.quotation.controller;

import com.zhul.erp.common.result.Result;
import com.zhul.erp.modules.quotation.dto.PriceRecordQuoteRequest;
import com.zhul.erp.modules.quotation.dto.PriceRecordQuoteVO;
import com.zhul.erp.modules.quotation.service.PriceRecordQuoteService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** 询价记录上直接报价：要能看询价记录、也能做报价单 */
@RestController
@RequestMapping("/api/v1/inquiry/price-history")
@RequiredArgsConstructor
@PreAuthorize("@perm.canAccessMenu('/inquiry/price-history') and @perm.canAccessMenu('/quotation/quotations')")
public class PriceRecordQuoteController {

    private final PriceRecordQuoteService service;

    @PostMapping("/{recordId}/text-quote")
    public Result<PriceRecordQuoteVO> textQuote(@PathVariable Long recordId, @Valid @RequestBody PriceRecordQuoteRequest req) {
        return Result.ok(service.quote(recordId, req));
    }
}
