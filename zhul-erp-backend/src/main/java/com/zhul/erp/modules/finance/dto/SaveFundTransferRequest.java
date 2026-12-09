package com.zhul.erp.modules.finance.dto;

import lombok.Data;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** 登记转账单 */
@Data
public class SaveFundTransferRequest {
    @NotNull(message = "请填写转账日期")
    private LocalDate transferDate;
    @NotNull(message = "请选择转出账户")
    private Integer outAccountId;
    @NotNull(message = "请选择转入账户")
    private Integer inAccountId;
    @NotBlank(message = "请选择币种")
    private String currencyCode;
    @NotNull(message = "请填写金额")
    @DecimalMin(value = "0.01", message = "金额须大于 0")
    private BigDecimal amount;
    @Size(max = 500, message = "说明不能超过 500 个字符")
    private String remark;
    private List<Long> attachmentIds;
}
