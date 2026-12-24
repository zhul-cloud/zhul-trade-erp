package com.zhul.erp.modules.inquiry.sourcing.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.util.List;

/** 报价后补充新渠道价：只新增记录，不改原有回价；不能填无货 */
@Data
public class SupplementQuotesRequest {
    @Valid
    @NotEmpty(message = "请至少填写一条报价")
    @Size(max = 20, message = "每次最多补充 20 条报价")
    private List<QuoteEntryRequest> quotes;
}
