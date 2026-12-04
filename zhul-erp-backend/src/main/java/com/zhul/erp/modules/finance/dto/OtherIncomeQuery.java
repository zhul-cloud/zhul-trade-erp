package com.zhul.erp.modules.finance.dto;

import lombok.Data;

import java.time.LocalDate;

/** 其他收入列表查询 */
@Data
public class OtherIncomeQuery {
    private Integer page = 1;
    private Integer pageSize = 20;
    private String category;
    /** 收入单号、说明（部分匹配） */
    private String keyword;
    private LocalDate dateFrom;
    private LocalDate dateTo;
    private Boolean showVoid;
    /** 所属事业部筛选：0 表示「公共」 */
    private Integer businessUnitId;
}
