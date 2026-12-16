package com.zhul.erp.modules.product.candidate.dto;

import jakarta.validation.constraints.NotNull;
import lombok.Data;

/** 并入已有商品 */
@Data
public class MergeCandidateRequest {
    @NotNull(message = "请选择要并入的商品")
    private Long productId;

    /** 并入原因，可空 */
    @jakarta.validation.constraints.Size(max = 180, message = "原因不能超过 180 个字")
    private String reason;

    /** 候选的品牌原文是不是目标品牌的另一种写法：true 记为别名、false 不记；品牌没认出时必填 */
    private Boolean brandAlias;
}
