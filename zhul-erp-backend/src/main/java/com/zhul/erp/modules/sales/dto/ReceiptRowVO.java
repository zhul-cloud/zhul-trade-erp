package com.zhul.erp.modules.sales.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

/** 收款单里的一笔到账（未认领到账、可认领列表、收款记录共用） */
@Data
public class ReceiptRowVO {
    private Long id;
    /** 收款单号（change finance-cash-docs） */
    private String receiptNo;
    private Long slipId;
    private Long piId;
    private String piNo;
    /** 手动创建的订单的收款 */
    private Long soId;
    private String soNo;
    private String customerName;
    /** 客户主联系人姓名（客户档案中的主联系人，实时读取） */
    private String customerContact;
    /** 客户国家 / 地区（列表客户列第二行） */
    private String customerCountry;
    private String currencyCode;
    private BigDecimal amount;
    private BigDecimal platformFee;
    private BigDecimal feeDiff;
    private BigDecimal netAmount;
    private BigDecimal exchangeRate;
    /** 1-系统汇率、2-实际入账 */
    private Integer rateSource;
    /** 收款账户币种（空表示与单据同币种）与实际到的金额：人民币收款的实收人民币 */
    private String receivedCurrency;
    private BigDecimal receivedAmount;
    private BigDecimal netAmountCny;
    /** 结汇：已结汇金额（原币）、结汇状态（0-不适用、1-未结汇、2-部分结汇、3-已结汇）与结汇单编号 */
    private BigDecimal settledAmount;
    private Integer settleStatus;
    private java.util.List<String> settleNos;
    private String paymentMethod;
    private String paymentMethodName;
    /** 1-线下、2-线上 */
    private Integer channel;
    private String platformOrderNo;
    private String payer;
    private LocalDate receiptDate;
    private String bankAccountName;
    /** 所属事业部 */
    private Integer businessUnitId;
    /** 收款账户与订单的事业部不一致 */
    private Boolean buMismatch;
    private String note;
    /** 附件文件名（未认领到账的银行回单等，按顺序对应下标） */
    private java.util.List<String> fileNames;
    /** 1-有效、2-已作废 */
    private Integer status;
    private String voidReason;
    private String operatorName;
    private String claimedByName;
    private LocalDateTime claimedAt;
    private LocalDateTime createTime;
    private String createBy;
    private LocalDateTime updateTime;
    private String updateBy;
    /** 历史迁移的单据（只读） */
    private Boolean migrated;
}
