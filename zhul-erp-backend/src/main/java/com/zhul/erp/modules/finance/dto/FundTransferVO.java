package com.zhul.erp.modules.finance.dto;

import lombok.Data;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/** 转账单 */
@Data
public class FundTransferVO {
    private Long id;
    private String transferNo;
    private LocalDate transferDate;
    private Integer outAccountId;
    private String outAccountName;
    private Integer inAccountId;
    private String inAccountName;
    private String currencyCode;
    private BigDecimal amount;
    private String remark;
    /** 1-有效、2-已作废 */
    private Integer status;
    private String voidReason;
    private LocalDateTime voidedAt;
    private List<com.zhul.erp.modules.attachment.dto.AttachmentVO> files;
    private List<com.zhul.erp.modules.system.doclog.DocLogVO> logs;
    private Boolean editable;
    private LocalDateTime createTime;
    private String createBy;
    private LocalDateTime updateTime;
    private String updateBy;
}
