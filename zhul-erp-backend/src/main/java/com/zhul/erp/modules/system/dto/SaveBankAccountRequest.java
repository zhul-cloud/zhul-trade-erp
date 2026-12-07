package com.zhul.erp.modules.system.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Data;

/** 新增 / 修改资金账户 */
@Data
public class SaveBankAccountRequest {
    /** 分类：1-平台、2-个人、3-公司 */
    private Integer category;
    @Size(max = 64, message = "简称不能超过 64 个字符")
    private String alias;
    private Boolean canReceive;
    private Boolean canPay;
    @Size(max = 100, message = "用途说明不能超过 100 个字符")
    private String purposeNote;
    /** 币种（可多选）；不传时取 currencyCode */
    private java.util.List<String> currencyCodes;
    /** 旧字段：单个币种 */
    private String currencyCode;
    /** 适用事业部；空表示全部 */
    private java.util.List<Integer> businessUnitIds;
    /** 默认收款方式（付款方式编码） */
    private java.util.List<String> receiveMethods;
    /** 默认付款场景（CORP、PRIV_BANK、PRIV_ALIPAY、PRIV_WECHAT、REIMBURSE、PART_TIME、FX_IN） */
    private java.util.List<String> payScenarios;
    /** 账户类型：1-对公、2-对私，不传按对公 */
    private Integer accountType;
    /** 付款渠道：1-银行卡、2-支付宝、3-微信（后两种只能是对私）、4-平台（只能是对公），不传按银行卡 */
    private Integer payChannel;
    /** 收款平台（平台渠道必填）：线上付款方式编码，如 ALIBABA_TA */
    private String platformMethod;
    /** 银行名称；平台账户不填，取收款平台名称 */
    @Size(max = 128, message = "银行名称不能超过 128 个字符")
    private String bankName;
    @Size(max = 128, message = "账户名称不能超过 128 个字符")
    private String accountName;
    /** 账号；平台账户为店铺账号，选填 */
    @Pattern(regexp = "^$|^[A-Za-z0-9 @._-]{4,64}$", message = "账号只能包含字母、数字、空格与连字符，4–64 位")
    private String accountNo;
    @Pattern(regexp = "^$|^[A-Za-z0-9]{8}([A-Za-z0-9]{3})?$", message = "SWIFT Code 需要是 8 位或 11 位字母数字")
    private String swiftCode;
    @Size(max = 64, message = "国家 / 地区不能超过 64 个字符")
    private String country;
    @Size(max = 300, message = "银行地址不能超过 300 个字符")
    private String bankAddress;
    @Size(max = 32, message = "Bank Code 不能超过 32 个字符")
    private String bankCode;
    @Size(max = 32, message = "Branch Code 不能超过 32 个字符")
    private String branchCode;
    @Size(max = 200, message = "备注不能超过 200 字")
    private String remark;
    /** 旧字段：单个事业部 */
    private Integer businessUnitId;
}
