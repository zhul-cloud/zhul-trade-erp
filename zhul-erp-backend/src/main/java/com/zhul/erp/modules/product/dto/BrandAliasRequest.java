package com.zhul.erp.modules.product.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

/** 给已有品牌加一个别名 */
@Data
public class BrandAliasRequest {
    @NotBlank(message = "请填写别名")
    @Size(max = 64, message = "别名不能超过 64 字")
    private String alias;
}
