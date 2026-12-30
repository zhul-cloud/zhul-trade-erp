package com.zhul.erp.modules.finance.dto;

import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.math.BigDecimal;
import java.util.List;

/** 确认工资 */
@Data
public class SettlePaySheetRequest {
    /** 确认框里显示的实发合计，与最新的不一致时拒绝 */
    @NotNull(message = "缺少实发合计，请刷新后重试")
    private BigDecimal expectedNet;
    /** 已核对的未收款订单，与最新清单不一致时拒绝 */
    private List<Long> checkedOrderIds;
}
