package com.zhul.erp.modules.finance.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;

/** 兼职结算「待结算」：一个兼职一行（openspec part-time-sourcing-settlement） */
@Data
public class PartTimePendingVO {
    private Long userId;
    private String userName;
    private Integer pieceCount;
    /** 各件单价之和（人民币） */
    private BigDecimal amount;
    private LocalDate firstDate;
    private LocalDate lastDate;
    /** 上一张有效结算单 */
    private Long lastSettlementId;
    private String lastSettleNo;
    private LocalDate lastPayDate;
    private BigDecimal lastAmount;
}
