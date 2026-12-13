package com.zhul.erp.modules.logistics.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Data;

/** 销售出库单改货代（openspec feedback-1211，spec warehouse/outbound「改货代」） */
@Data
public class ChangeForwarderRequest {
    @NotNull(message = "请选择新货代")
    private Long forwarderId;
    @NotBlank(message = "请填写原因")
    @Size(max = 200, message = "原因不能超过 200 字")
    private String reason;
}
