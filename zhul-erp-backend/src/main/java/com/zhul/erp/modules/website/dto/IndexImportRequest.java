package com.zhul.erp.modules.website.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;
import lombok.ToString;

/** 上传追踪表预览：搜索引擎与 Markdown 内容（前端读取文件文本后提交） */
@Data
public class IndexImportRequest {
    @NotBlank
    private String engine;
    @NotBlank
    @Size(max = 2 * 1024 * 1024)
    @ToString.Exclude
    private String content;
}
