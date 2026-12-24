package com.zhul.erp.modules.inventory.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.math.BigDecimal;

/** 确认成本调整：带上页面显示的三部分金额，与确认时重算的不同就先返回最新数字、不生效 */
@Data
public class ConfirmCostAdjustRequest {
    @NotNull(message = "缺少在库调整金额")
    private BigDecimal stockAmount;
    @NotNull(message = "缺少销售成本调整金额")
    private BigDecimal cogsAmount;
    @NotNull(message = "缺少其他出库调整金额")
    private BigDecimal otherAmount;
    @Size(max = 200, message = "说明最多 200 字")
    private String note;
}
