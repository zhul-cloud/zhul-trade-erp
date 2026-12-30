package com.zhul.erp.modules.sales.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

/** 暂不采购的订单通知采购：客户还没付款，必须写原因 */
@Data
public class NotifyPurchaseRequest {
    @NotBlank(message = "请填写先采购的原因")
    @Size(max = 200, message = "先采购的原因不能超过 200 个字")
    private String reason;
}
