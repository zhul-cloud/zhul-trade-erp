package com.zhul.erp.modules.listing.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.ArrayList;
import java.util.List;

/** 平台类目的一个属性 */
@Data
public class ListingAttributeDTO {

    private Long id;
    @NotBlank(message = "请填写属性名称")
    @Size(max = 60, message = "属性名称最长 60 个字符")
    private String label;
    @NotBlank(message = "请选择填法")
    @Pattern(regexp = "single|multiple|text", message = "填法无效")
    private String control;
    private boolean required;
    @Valid
    @Size(max = 500, message = "选项最多 500 个")
    private List<Option> options = new ArrayList<>();
    @Min(value = 1, message = "字数上限要大于 0")
    private Integer maxLength;
    @Size(max = 300, message = "填写提示最长 300 个字符")
    private String hint;
    @Size(max = 500, message = "对应商品规格最长 500 个字符")
    private String matchSpecs;
    @Pattern(regexp = "spec|model|brand|origin|condition", message = "取值来源无效")
    private String sourceType = "spec";

    /** 选项原文；停用后不再用于新的填写 */
    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class Option {
        @NotBlank(message = "选项不能为空")
        @Size(max = 120, message = "选项最长 120 个字符")
        private String value;
        private boolean disabled;
    }
}
