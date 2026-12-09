package com.zhul.erp.modules.sales.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.util.List;

/** 修改手动订单（openspec sales-order-edit-before-payment）：型号行与费用整体提交，行带 id 的是原有型号，没有的是新增 */
@Data
public class EditOrderRequest {
    @Valid
    @Size(max = 300, message = "一张订单最多 300 个型号")
    private List<CreateOrderRequest.Line> items;
    @Valid
    @Size(max = 10, message = "费用最多 10 行")
    private List<OrderFeeLine> fees;
}
