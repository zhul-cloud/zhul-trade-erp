package com.zhul.erp.modules.finance.dto;

import jakarta.validation.constraints.Size;
import lombok.Data;

/** 确认汇兑差异：说明，偏离过大时必填 */
@Data
public class ConfirmFxDifferenceRequest {
    @Size(max = 200, message = "说明最多 200 字")
    private String note;
}
