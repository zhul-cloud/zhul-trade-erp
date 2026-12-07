package com.zhul.erp.modules.system.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

/** 资金账户；accountNoMasked 只显示后 4 位，accountNo 只在详情 / 单据中给出 */
@Data
public class BankAccountVO {
    private Integer id;
    /** 分类：1-平台、2-个人、3-公司 */
    private Integer category;
    private String alias;
    /** 显示名称：简称，没有时为「银行 · 户名 尾号」 */
    private String label;
    private Boolean canReceive;
    private Boolean canPay;
    private String purposeNote;
    /** 币种与期初余额 */
    private List<CurrencyLine> currencies;
    /** 适用事业部；空表示全部 */
    private List<Integer> businessUnitIds;
    /** 默认收款方式（付款方式编码） */
    private List<String> receiveMethods;
    /** 默认付款场景 */
    private List<String> payScenarios;

    @Data
    public static class CurrencyLine {
        /** 第一个币种（兼容旧页面） */
    private String currencyCode;
        private BigDecimal openingBalance;
    }

    /** 账户类型：1-对公、2-对私 */
    private Integer accountType;
    /** 付款渠道：1-银行卡、2-支付宝、3-微信 */
    private Integer payChannel;
    /** 收款平台：平台账户的线上付款方式编码，其他渠道为空 */
    private String platformMethod;
    private String currencyCode;
    private String bankName;
    private String accountName;
    private String accountNo;
    private String accountNoMasked;
    private String swiftCode;
    private String country;
    private String bankAddress;
    private String bankCode;
    private String branchCode;
    private String remark;
    /** 旧字段：只适用一个事业部时为该事业部 */
    private Integer businessUnitId;
    private Boolean isDefault;
    private Boolean enabled;
    private LocalDateTime updateTime;
    private String updateBy;
}
