package com.zhul.erp.modules.finance.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import lombok.Data;

import java.util.List;

/** 导出工资表：lineIds 为空导出整张工资表；有值时导出这些人的工资条（多于一个打包） */
@Data
public class ExportPaySheetRequest {
    private List<Long> lineIds;
    @NotNull(message = "请选择格式")
    @Pattern(regexp = "pdf|xlsx|jpg", message = "格式不正确")
    private String format;
}
