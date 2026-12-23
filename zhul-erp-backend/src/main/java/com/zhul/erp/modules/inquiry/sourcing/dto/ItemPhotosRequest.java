package com.zhul.erp.modules.inquiry.sourcing.dto;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.util.List;

/** 给型号补传实物图：已上传、还没挂上的附件 */
@Data
public class ItemPhotosRequest {
    @NotEmpty(message = "请选择图片")
    @Size(max = 20, message = "每个型号最多 20 张实物图")
    private List<Long> attachmentIds;
}
