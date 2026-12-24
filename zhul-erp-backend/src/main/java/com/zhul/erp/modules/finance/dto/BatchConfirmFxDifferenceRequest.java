package com.zhul.erp.modules.finance.dto;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.util.List;

/** 批量确认汇兑差异 */
@Data
public class BatchConfirmFxDifferenceRequest {
    @NotEmpty(message = "请选择差异单")
    @Size(max = 100, message = "一次最多确认 100 张")
    private List<Long> ids;
}
