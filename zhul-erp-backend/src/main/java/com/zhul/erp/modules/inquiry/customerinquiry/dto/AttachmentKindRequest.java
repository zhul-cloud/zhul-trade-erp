package com.zhul.erp.modules.inquiry.customerinquiry.dto;

import jakarta.validation.constraints.NotNull;
import lombok.Data;

/** 询盘附件与铭牌图片互转：true 转为铭牌图片，false 转为询盘附件 */
@Data
public class AttachmentKindRequest {
    @NotNull(message = "请选择转为铭牌图片还是询盘附件")
    private Boolean nameplate;
}
