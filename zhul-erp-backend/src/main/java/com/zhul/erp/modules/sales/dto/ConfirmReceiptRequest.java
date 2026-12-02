package com.zhul.erp.modules.sales.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;

/** 财务登记到账 */
@Data
public class ConfirmReceiptRequest {
    @NotNull(message = "请填写到账金额")
    private BigDecimal amount;
    @NotNull(message = "请选择到账日期")
    private LocalDate receiptDate;
    @NotNull(message = "请选择收款账户")
    private Integer bankAccountId;
    /** 对应的水单，可不选 */
    private Long slipId;
    /** 付款方式（线下）；不传时取水单的付款方式，没有水单时取默认项 */
    private String paymentMethod;
    /**
     * 实收人民币：外币单据选了人民币收款账户时必填，amount 即抵扣金额（单据币种）；
     * 收款账户与单据同币种时不传（openspec rmb-wallet-receipt）
     */
    private BigDecimal receivedAmount;
    /** 本次到账后的剩余差额记为银行中转手续费 */
    private Boolean feeDiff;
    @Size(max = 300, message = "说明不能超过 300 字")
    private String note;
}
