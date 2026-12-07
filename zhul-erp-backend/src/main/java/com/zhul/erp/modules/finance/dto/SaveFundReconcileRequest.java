package com.zhul.erp.modules.finance.dto;

import lombok.Data;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;

/** 登记对账 */
@Data
public class SaveFundReconcileRequest {
    @NotNull(message = "请选择账户")
    private Integer accountId;
    @NotBlank(message = "请选择币种")
    private String currencyCode;
    @NotNull(message = "请填写对账日期")
    private LocalDate reconcileDate;
    @NotNull(message = "请填写实际余额")
    private BigDecimal actualBalance;
    @Size(max = 300, message = "说明不能超过 300 个字符")
    private String note;

    /** 网银、平台后台的余额截图（选填） */
    private java.util.List<Long> attachmentIds;
}
