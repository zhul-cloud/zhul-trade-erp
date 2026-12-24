package com.zhul.erp.modules.inventory.dto;

import lombok.Data;

import java.time.LocalDate;

/** 成本调整页查询：调整日期范围、所属月份（YYYY-MM）、触发原因、关键词（调整单号、来源单号、型号、批次号） */
@Data
public class CostAdjustQuery {
    private String month;
    /** 调整日期范围（含两端）；列表默认近 30 天（UI-139 第 4 批，用户决定 2），都不传为全部时间 */
    private LocalDate dateFrom;
    private LocalDate dateTo;
    private Integer reason;
    /** 状态：1-待确认、2-已生效、3-已取消 */
    private Integer status;
    private String keyword;
    /** 只看有销售成本调整的 */
    private Boolean cogsOnly;
    private Integer page;
    private Integer pageSize;
}
