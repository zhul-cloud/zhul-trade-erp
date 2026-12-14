package com.zhul.erp.modules.delivery.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.time.LocalDate;
import java.util.List;
import lombok.Data;

/** 导出到货清单：同时保存每行的风险天数与手填日期 */
@Data
public class ArrivalExportRequest {
    @Valid
    private List<EtaLine> lines;

    @Data
    public static class EtaLine {
        @NotNull
        private Long soItemId;
        @Min(0)
        @Max(90)
        private Integer bufferDays;
        private LocalDate manualDate;
    }
}
