package com.zhul.erp.modules.finance.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * 同一订单上已有的退款单或进行中的退款申请（UI-139 第 7 批：提出、执行退款前提示可能重复退款）。
 * 金额为订单原币
 */
@Data
public class RefundBriefVO {
    private Long id;
    /** 退款单号或申请编号 */
    private String no;
    private BigDecimal amount;
    /** 退款日期（退款单）或提出日期（申请） */
    private LocalDate date;
    private String reasonName;
    /** 申请的状态名称；退款单为空（只列有效的） */
    private String statusName;
    /** 退款单由哪张申请执行生成；直接登记的为空 */
    private Long requestId;
    /** 退款单所在订单号（同一 PI 下可能是取消重转前的旧订单）；申请只查本单，为空 */
    private String soNo;
}
