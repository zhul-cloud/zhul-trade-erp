package com.zhul.erp.modules.warehouse.dto;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.util.List;

/** 实拍任务引用已有图片：素材 ID 列表 */
@Data
public class ReuseMediaRequest {
    @NotEmpty(message = "请选择图片")
    @Size(max = 20, message = "一次最多选 20 张")
    private List<Long> itemIds;
}
