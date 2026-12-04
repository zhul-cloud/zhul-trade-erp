package com.zhul.erp.modules.finance.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.math.BigDecimal;
import java.util.List;

/**
 * 手工调整客户余额：方向选增加或减少，金额只录正数（UI-139：原来靠正负号区分，漏写负号就反向调整，且调整后不能改）；
 * 人民币价值只用于增加（减少按先进先出取锁定价值）
 */
@Data
public class AdjustCreditRequest {
    @NotNull(message = "请选择客户")
    private Long customerId;
    @NotBlank(message = "请选择币种")
    private String currencyCode;
    private Integer businessUnitId;
    /** 调整方向（1-增加、2-减少） */
    @NotNull(message = "请选择增加或减少")
    private Integer direction;
    @NotNull(message = "请填写调整金额")
    @DecimalMin(value = "0.01", message = "调整金额须大于 0")
    private BigDecimal amount;
    private BigDecimal amountCny;
    @NotBlank(message = "请填写调整原因")
    @Size(max = 500, message = "调整原因不能超过 500 个字符")
    private String reason;
    private List<Long> attachmentIds;
}
