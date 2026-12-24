package com.zhul.erp.modules.finance.dto;

import lombok.Data;

import java.time.LocalDate;

/** 汇兑差异单列表查询；关键词匹配差异单号、结汇单号、收款单号、订单号 */
@Data
public class FxDifferenceQuery {
    private Integer page = 1;
    private Integer pageSize = 20;
    private Integer status;
    private LocalDate dateFrom;
    private LocalDate dateTo;
    private Integer businessUnitId;
    /** 只看偏离过大的 */
    private Boolean overLimit;
    private String keyword;
}
