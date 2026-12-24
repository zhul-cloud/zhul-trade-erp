package com.zhul.erp.modules.inquiry.sourcing.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** 本人在某型号上的一条询价记录 */
@Data
public class MyQuoteVO {
    private Long id;
    private Integer channel;
    private String shopName;
    private Long supplierId;
    private BigDecimal unitPrice;
    private Boolean taxIncluded;
    private java.math.BigDecimal taxRate;
    private Integer itemCondition;
    private Integer leadTime;
    private String note;
    private Boolean recommended;
    /** 报价后补充的记录 */
    private Boolean supplement;
    /** 能否删除：只有本人补充、还没被报价单取用的可以 */
    private Boolean deletable;
    /** 已取用这条回价的报价单编号；没有时为空 */
    private String usedByQuotationNo;
    private Boolean noStock;
    /** 内部无货原因（字典值）；没有填时为空 */
    private Integer noStockReason;
    /** 内部无货原因名称；没有填时为空串 */
    private String noStockReasonName;
    private Boolean freeShipping;
    private java.util.List<com.zhul.erp.modules.attachment.dto.AttachmentVO> attachments;
    /** 1-草稿、2-已提交、3-待审核、4-已作废 */
    private Integer status;
    /** 作废原因（status=4）或退回原因（被退回的草稿） */
    private String reviewNote;
    private LocalDateTime quotedAt;
}
