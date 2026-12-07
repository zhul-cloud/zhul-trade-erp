package com.zhul.erp.modules.finance.dto;

import lombok.Data;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

/** 对账记录 */
@Data
public class FundReconcileVO {
    private Long id;
    private Integer accountId;
    private String accountName;
    private String currencyCode;
    private LocalDate reconcileDate;
    private BigDecimal actualBalance;
    private BigDecimal systemBalance;
    private BigDecimal diffAmount;
    /** 差额记为：非业务收支（个人账户）或未登记收支 */
    private String diffKind;
    private String note;
    /** 余额截图 */
    private java.util.List<com.zhul.erp.modules.attachment.dto.AttachmentVO> files;
    private Integer status;
    private String voidReason;
    private Boolean latest;
    private LocalDateTime createTime;
    private String createBy;
}
