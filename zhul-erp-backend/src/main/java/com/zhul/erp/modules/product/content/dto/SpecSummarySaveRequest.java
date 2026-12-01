package com.zhul.erp.modules.product.content.dto;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

/** 手工保存一句话规格：lang 为 en 或 ru；text 为空表示删除这一语言的一句话规格 */
@Data
public class SpecSummarySaveRequest {
    @NotBlank(message = "请选择语言")
    private String lang;
    private String text;
}
