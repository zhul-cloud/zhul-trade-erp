package com.zhul.erp.modules.finance.dto;

import lombok.Data;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

/** 一笔资金流水 */
@Data
public class FundTxnVO {
    /** 方向（1-收入、2-支出、3-调整），与流水汇总的算式一致 */
    private Integer direction;
    private Long id;
    private LocalDate txnDate;
    private Integer txnType;
    private String txnTypeName;
    private BigDecimal amount;
    /** 这笔之后的余额 */
    private BigDecimal balance;
    private String sourceType;
    private Long sourceId;
    private String sourceNo;
    private String counterparty;
    /** 事业部 */
    private Integer businessUnitId;
    private String note;
    private Boolean reversal;
    private LocalDateTime createTime;
    private String createBy;
}
