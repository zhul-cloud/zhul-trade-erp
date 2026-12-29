package com.zhul.erp.modules.purchase.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.util.List;

/** 取消未发货的型号（openspec feedback-1229）：供应商已退款、会退款或还没付款的型号，其他型号照常 */
@Data
public class CancelUnshippedRequest {
    @Valid
    @NotEmpty(message = "请选择要取消的型号")
    private List<Line> items;
    @NotBlank(message = "请填写取消原因")
    @Size(max = 200, message = "取消原因不能超过 200 个字符")
    private String reason;

    @Data
    public static class Line {
        @NotNull(message = "请选择要取消的型号")
        private Long itemId;
        @NotNull(message = "请填写取消数量")
        @Min(value = 1, message = "取消数量须大于 0")
        private Integer quantity;
    }
}
