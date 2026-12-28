package com.zhul.erp.modules.finance.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import lombok.Data;

/** 新建工资表；businessUnitId 为空表示公共 */
@Data
public class CreatePaySheetRequest {
    private Integer businessUnitId;
    @NotNull(message = "请选择月份")
    @Pattern(regexp = "\\d{4}-(0[1-9]|1[0-2])", message = "月份格式不正确")
    private String payMonth;
}
