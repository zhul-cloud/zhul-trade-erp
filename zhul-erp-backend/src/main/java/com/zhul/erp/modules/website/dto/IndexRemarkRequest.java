package com.zhul.erp.modules.website.dto;

import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class IndexRemarkRequest {
    @Size(max = 300)
    private String remark;
}
