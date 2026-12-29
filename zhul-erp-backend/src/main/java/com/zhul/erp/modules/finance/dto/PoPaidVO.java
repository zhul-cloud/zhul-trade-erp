package com.zhul.erp.modules.finance.dto;

import lombok.Data;

import java.math.BigDecimal;

/** 采购订单的应付已付情况（openspec feedback-1229）：已付含欠款抵扣转入，扣掉供应商已退的，和应付单的「已付」一致 */
@Data
public class PoPaidVO {
    private BigDecimal paidAmount = BigDecimal.ZERO;
    /** 当前应付金额：采购合计减去折价接收、采购退货冲减；还没有应付单时为空 */
    private BigDecimal payableAmount;
    /** 有公司付的钱：多付后应付单标「待退款」 */
    private Boolean companyPaid = false;
    /** 有员工垫付的钱：退款退给垫付人 */
    private Boolean advancePaid = false;
}
