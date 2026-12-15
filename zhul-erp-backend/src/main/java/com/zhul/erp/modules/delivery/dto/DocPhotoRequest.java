package com.zhul.erp.modules.delivery.dto;

import jakarta.validation.constraints.Size;
import lombok.Data;

import java.util.List;

/** 保存一个型号选的照片：auto 为真时恢复自动（忽略 refs）；refs 为空表示不要照片 */
@Data
public class DocPhotoRequest {
    private boolean auto;
    @Size(max = 4, message = "每个型号最多 4 张照片")
    private List<String> refs;
}
