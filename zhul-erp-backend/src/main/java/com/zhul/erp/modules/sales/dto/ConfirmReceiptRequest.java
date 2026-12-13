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
    /** 本次到账后的剩余差额全部记为银行中转手续费（旧写法，没传 feeAmount 时生效） */
    private Boolean feeDiff;
    /**
     * 手续费（单据币种，选填，openspec feedback-1211）：客户付款时被扣、我们少收到的钱，计入手续费差额，
     * 须大于 0、不超过系统设置的上限、不超过本次到账后的剩余金额；传了它时忽略 feeDiff
     */
    private BigDecimal feeAmount;
    @Size(max = 300, message = "说明不能超过 300 字")
    private String note;
}
