package com.zhul.erp.modules.finance.dto;

import com.zhul.erp.modules.sales.dto.ReceiptRowVO;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/** 结汇单 */
@Data
public class FxSettlementVO {
    private Long id;
    private String settleNo;
    /** 所属事业部 */
    private Integer businessUnitId;
    private String currencyCode;
    private LocalDate settleDate;
    private BigDecimal amount;
    private BigDecimal amountCny;
    private BigDecimal exchangeRate;
    /** 结汇手续费（原币）与折人民币 */
    private BigDecimal feeAmount;
    private BigDecimal feeAmountCny;
    private Integer bankAccountId;
    private String bankAccountName;
    private Integer outAccountId;
    private String outAccountName;
    private String remark;
    private Boolean migrated;
    /** 1-有效、2-已作废 */
    private Integer status;
    private String voidReason;
    private String voidedBy;
    private LocalDateTime voidedAt;
    private Integer allocationCount;
    /** 是否该币种最新的一张有效结汇单（只有它能作废） */
    private Boolean latest;
    private List<Allocation> allocations;
    /** 以下为详情页（change finance-ap-fx-docs） */
    private List<com.zhul.erp.modules.attachment.dto.AttachmentVO> files;
    private List<com.zhul.erp.modules.system.doclog.DocRefVO> related;
    private List<com.zhul.erp.modules.system.doclog.DocLogVO> logs;
    private Boolean editable;
    /** 汇兑差异单；没有差异为空 */
    private Difference difference;
    /** 不是最新一张有效结汇单时，要先作废的那一张 */
    private String blockingNo;
    private LocalDateTime createTime;
    private String createBy;
    private LocalDateTime updateTime;
    private String updateBy;

    @Data
    public static class Difference {
        private Long id;
        private String differenceNo;
        private BigDecimal bookCny;
        private BigDecimal gainCny;
        private BigDecimal deviation;
        private Boolean overLimit;
        private Integer status;
        private String statusName;
    }

    @Data
    public static class Allocation {
        private BigDecimal amount;
        private BigDecimal amountCny;
        private BigDecimal feeAmountCny;
        private ReceiptRowVO receipt;
    }
}
