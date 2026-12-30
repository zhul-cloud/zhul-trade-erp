package com.zhul.erp.modules.finance.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.util.List;

/** 一个人的季度提成详情：算式、比例依据、三个月、每月订单。金额人民币，比例是小数 */
@Data
public class PayCommissionDetailVO {
    private String employeeName;
    /** 1-全职、2-兼职 */
    private Integer employmentType;
    /** 所在档位：下限含、上限不含，上限为空表示不封顶 */
    private BigDecimal salesFrom;
    private BigDecimal salesTo;
    private BigDecimal tierRate;
    private BigDecimal marginThreshold;
    /** 利润点低于门槛时减多少；没有减为 0 */
    private BigDecimal cut;
    /** 系统算出的值 */
    private BigDecimal sysSales;
    private BigDecimal sysMargin;
    private BigDecimal sysRate;
    /** 采用的值；与系统值不同的是手工改过 */
    private BigDecimal sales;
    private BigDecimal margin;
    private BigDecimal rate;
    /** 按采用的销售额、利润点套规则得出的比例；与 rate 不同说明比例是手工改的 */
    private BigDecimal ruleRate;
    private String note;
    private BigDecimal commission;
    private List<Month> months;
    /** 季度销售额、提成与三个月之和的差；没有差为空 */
    private BigDecimal adjustSales;
    private BigDecimal adjustCommission;
    /** true：上线前确认、没有保存明细，按现在的订单显示 */
    private Boolean live;

    /** 一个月 */
    @Data
    public static class Month {
        /** 如 2026-12 */
        private String month;
        private BigDecimal sales;
        private BigDecimal commission;
        private List<PayCommissionOrderVO> orders;
    }
}
