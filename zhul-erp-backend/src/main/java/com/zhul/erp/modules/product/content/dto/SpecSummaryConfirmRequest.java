package com.zhul.erp.modules.product.content.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.util.List;

/** 确认写入 AI 补写的一句话规格：只传勾选的商品，句子是人改过的最终版本；为空的语言不写 */
@Data
public class SpecSummaryConfirmRequest {
    @NotEmpty(message = "请选择要写入的商品")
    @Valid
    private List<Row> items;

    @Data
    public static class Row {
        @NotNull(message = "商品不能为空")
        private Long productId;
        private String en;
        private String ru;
    }
}
