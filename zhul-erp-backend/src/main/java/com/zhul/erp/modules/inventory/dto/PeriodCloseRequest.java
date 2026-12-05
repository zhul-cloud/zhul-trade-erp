package com.zhul.erp.modules.inventory.dto;

import lombok.Data;

/** 结账请求（2026-12-05 用户决定 8）：台账与调整单不一致时，须勾选「已核对差异，仍要结账」才能结 */
@Data
public class PeriodCloseRequest {
    /** 已核对台账与调整单在库部分的差异，仍要结账 */
    private Boolean stockGapChecked;
}
