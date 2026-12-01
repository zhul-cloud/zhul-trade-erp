package com.zhul.erp.modules.product.content.dto;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.util.List;

/** AI 补写一句话规格：一次 1～20 个商品 */
@Data
public class SpecSummaryAiRequest {
    @NotEmpty(message = "请选择商品")
    @Size(max = 20, message = "一次最多补写 20 个商品，请分批")
    private List<Long> productIds;
}
