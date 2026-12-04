package com.zhul.erp.modules.finance.dto;

import lombok.Data;

/** 科目设置「公司账户」：每个启用的公司账户对应一个 T+ 科目 */
@Data
public class VoucherBankAccountVO {
    private Long bankAccountId;
    /** 分录上显示的名称，如「招商银行 USD ****8801」「法人 · 招商银行 CNY ****1234」 */
    private String label;
    private String bankName;
    private String accountName;
    /** 1-对公、2-对私 */
    private Integer accountType;
    /** 1-银行卡、2-支付宝、3-微信 */
    private Integer payChannel;
    private String currencyCode;
    /** 账号后四位（****1234） */
    private String accountNoMasked;
    private String accountCode;
    private String accountTitle;
}
