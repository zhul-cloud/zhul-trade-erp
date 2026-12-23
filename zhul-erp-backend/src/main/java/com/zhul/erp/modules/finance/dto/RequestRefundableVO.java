package com.zhul.erp.modules.finance.dto;

import lombok.Data;

import java.math.BigDecimal;

/** 提出退款申请前的可申请金额 */
@Data
public class RequestRefundableVO {
    private Long soId;
    private String soNo;
    private String currencyCode;
    /** 已到账货款（不含多收与代收） */
    private BigDecimal received;
    /** 已退售后退款 */
    private BigDecimal refunded;
    /** 待审批与待财务处理的申请合计 */
    private BigDecimal pending;
    /** 最多还能申请 */
    private BigDecimal available;
    /** 有平台收款：不能用银行汇款退款，可以原路退回或转客户余额 */
    private Boolean hasPlatformReceipt;
    /** 系统设置打开了审批 */
    private Boolean approvalRequired;
    /** 已有的有效售后退款单（口径同 RefundableVO.refunds） */
    private java.util.List<RefundBriefVO> refunds;
    /** 这张订单上进行中的退款申请（待验收、待审批、待财务处理） */
    private java.util.List<RefundBriefVO> pendingRequests;
}
