package com.zhul.erp.modules.logistics.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;

/** 修改国内快递（openspec feedback-1229）：同一票快递上的销售出库单一起更新 */
@Data
public class UpdateCourierRequest {
    @NotBlank(message = "请填写快递公司")
    @Size(max = 32, message = "快递公司不能超过32个字")
    private String carrier;
    @Size(max = 64, message = "快递单号不能超过64个字")
    private String trackingNo;
    @NotNull(message = "请填写寄出日期")
    private LocalDate sentDate;
    @NotNull(message = "请填写运费")
    @DecimalMin(value = "0", message = "运费不能为负数")
    @Digits(integer = 16, fraction = 2, message = "运费最多两位小数")
    private BigDecimal freight;
    /** 垫付人，不传时不变 */
    private Long payerId;
}
