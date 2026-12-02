package com.zhul.erp.modules.finance.dto;

import lombok.Data;
import lombok.ToString;

/** 下次结算带出的对方收款信息（取这个兼职最近一张有效结算单） */
@Data
@ToString(exclude = "payeeAccountNo")
public class PartTimePayeeVO {
    private String settleNo;
    private Long bankAccountId;
    private Integer payeeChannel;
    private String payeeAccountName;
    private String payeeAccountNo;
}
