package com.zhul.erp.modules.purchase.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import lombok.Data;
import lombok.EqualsAndHashCode;
import lombok.ToString;

import java.util.List;

/** 草稿分批下单：把勾选的型号（可以只下一部分数量）单独下单，其余留在草稿 */
@Data
@EqualsAndHashCode(callSuper = true)
@ToString(callSuper = true)
public class ConfirmBatchRequest extends ConfirmPurchaseOrderRequest {
    @Valid
    @NotEmpty(message = "请勾选要下单的型号")
    private List<Line> lines;
    /** 草稿的其他费用与优惠全部算在这一批；不传为否，留在草稿 */
    private Boolean withFees;

    @Data
    public static class Line {
        @NotNull(message = "请选择型号")
        private Long itemId;
        @NotNull(message = "请填写这次下单的数量")
        @Min(value = 1, message = "这次下单的数量须大于 0")
        private Integer quantity;
    }
}
