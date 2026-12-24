package com.zhul.erp.modules.inquiry.customerinquiry.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

/** 询盘自动确认的设置 */
@Data
public class AutoConfirmSettingVO {
    /** AI 解析完成后多少小时自动确认；0 为关闭 */
    @NotNull(message = "请填写小时数")
    @Min(value = 0, message = "小时数为 0 到 72 的整数，0 为关闭")
    @Max(value = 72, message = "小时数为 0 到 72 的整数，0 为关闭")
    private Integer hours;
}
