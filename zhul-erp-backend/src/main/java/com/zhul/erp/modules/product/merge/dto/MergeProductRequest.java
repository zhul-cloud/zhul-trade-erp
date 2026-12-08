package com.zhul.erp.modules.product.merge.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Data;

/** 把商品并入另一个已建档商品 */
@Data
public class MergeProductRequest {
    @NotNull(message = "请选择保留的商品")
    private Long targetId;
    @NotBlank(message = "请填写合并原因")
    @Size(max = 200, message = "合并原因不能超过 200 字")
    private String reason;
}
