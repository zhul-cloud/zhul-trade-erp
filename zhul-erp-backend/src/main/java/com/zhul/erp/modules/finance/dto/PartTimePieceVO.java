package com.zhul.erp.modules.finance.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;

/** 一件计件：一个询价任务、一个兼职 */
@Data
public class PartTimePieceVO {
    private Long id;
    private LocalDate approvedDate;
    private Long taskId;
    private String taskCode;
    private Long inquiryId;
    private String inquiryCode;
    private String brand;
    private String category;
    private Integer itemCount;
    private BigDecimal unitPrice;
    private Long settlementId;
}
