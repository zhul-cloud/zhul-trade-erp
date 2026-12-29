package com.zhul.erp.modules.sales.dto;

import lombok.Data;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/** 收款记录（水单 / 到账） */
@Data
public class ReceiptVO {
    private Long id;
    /** 收款单号（仅到账；change finance-cash-docs） */
    private String receiptNo;
    /** 1-水单、2-到账 */
    private Integer kind;
    private BigDecimal amount;
    private BigDecimal amountCny;
    private BigDecimal feeDiff;
    private String paymentMethod;
    private String paymentMethodName;
    /** 1-线下、2-线上 */
    private Integer channel;
    private String platformOrderNo;
    private BigDecimal platformFee;
    /** 实收（原币）与实收人民币、汇率及来源（1-系统汇率、2-实际入账），仅到账 */
    private BigDecimal netAmount;
    private BigDecimal netAmountCny;
    private BigDecimal exchangeRate;
    private Integer rateSource;
    /** 收款账户币种（空表示与单据同币种）与实际到的金额：人民币收款的实收人民币、水单的客户实付人民币 */
    private String receivedCurrency;
    private BigDecimal receivedAmount;
    /** 水单手续费与币种（单据币种或 CNY），没填为空（openspec feedback-1211） */
    private BigDecimal slipFee;
    private String slipFeeCurrency;
    /** 结汇：已结汇金额（原币）与结汇状态（0-不适用、1-未结汇、2-部分结汇、3-已结汇） */
    private java.math.BigDecimal settledAmount;
    private Integer settleStatus;
    private String payer;
    /** 认领来的到账：认领人与时间 */
    private String claimedByName;
    private java.time.LocalDateTime claimedAt;
    /** PI 转成的订单上补抵的客户余额：在订单页作废；PI 自己的抵扣随 PI 调整，不能单独作废 */
    private Boolean orderCredit;
    /** 当前用户能否作废（有「登记到账」权限，或自己登记的平台收款、余额抵扣） */
    private Boolean voidable;
    private LocalDate receiptDate;
    private Integer bankAccountId;
    /** 收款账户（脱敏） */
    private String bankAccountName;
    private Long slipId;
    private List<SlipFile> files;
    private String note;
    /** 1-有效、2-已作废 */
    private Integer status;
    private String voidReason;
    private String operatorName;
    /** 水单已有对应到账 */
    private Boolean matched;
    private LocalDateTime createTime;

    /** 水单附件 */
    @Data
    public static class SlipFile {
        private String fileKey;
        /** 存储方式（LOCAL、OSS）；迁 OSS 之前的旧记录没有，按 LOCAL 处理 */
        private String storage;
        private String fileName;
    }
}
