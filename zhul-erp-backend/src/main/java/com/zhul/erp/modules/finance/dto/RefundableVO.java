package com.zhul.erp.modules.finance.dto;

import lombok.Data;

import java.math.BigDecimal;

/** 订单可退金额：已到账、已退款、最多还能退与平均到账汇率 */
@Data
public class RefundableVO {
    private Long soId;
    private String soNo;
    private String currencyCode;
    private BigDecimal received;
    private BigDecimal refunded;
    private BigDecimal refundable;
    private BigDecimal averageRate;
    /** 转客户余额的折算汇率：现金收款的加权到账汇率 */
    private BigDecimal creditRate;
    /** 有平台收款：不能用银行汇款退款，可以原路退回或转客户余额 */
    private Boolean hasPlatformReceipt;
    /** 原路退回平台时默认的退款账户：最近一笔平台到账的收款账户 */
    private Integer defaultBankAccountId;
    /** 可退口径下已有的有效售后退款单（同一 PI 的订单一起算），按退款日期先后；提出、执行退款前提示可能重复 */
    private java.util.List<RefundBriefVO> refunds;
    /** 这张订单上进行中的退款申请（待验收、待审批、待财务处理）；直接登记退款前也提示，执行申请时前端排除当前申请 */
    private java.util.List<RefundBriefVO> pendingRequests;
}
