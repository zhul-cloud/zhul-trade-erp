package com.zhul.erp.modules.system.entity;

import com.baomidou.mybatisplus.annotation.TableName;
import com.zhul.erp.common.entity.BaseEntity;
import lombok.Data;
import lombok.EqualsAndHashCode;
import lombok.ToString;

/** 资金账户（原收款账户）：我方放钱的地方，收付共用；币种、适用事业部、默认用途在子表（openspec fund-accounts） */
@Data
@EqualsAndHashCode(callSuper = true)
@ToString(exclude = "accountNo")
@TableName("tenant_bank_account")
public class BankAccountDO extends BaseEntity {
    private Integer tenantId;
    /** 分类：1-平台、2-个人、3-公司 */
    private Integer category;
    /** 账户简称（如「阿里巴巴」「兴业个人卡」）；空时显示银行 · 户名 尾号 */
    private String alias;
    /** 能否收款、能否付款（0-否、1-是） */
    private Integer canReceive;
    private Integer canPay;
    /** 用途说明 */
    private String purposeNote;
    /** 旧字段：账户只适用一个事业部时为该事业部，否则为空；以 fin_fund_account_bu 为准 */
    private Integer businessUnitId;
    /** 账户类型：1-对公、2-对私 */
    private Integer accountType;
    /** 付款渠道（1-银行卡、2-支付宝、3-微信）；支付宝、微信只用于对私 */
    private Integer payChannel;
    /** 收款平台：平台账户对应的线上付款方式编码（如 ALIBABA_TA），其他渠道为空 */
    private String platformMethod;
    /** 旧字段：第一个币种；以 fin_fund_account_currency 为准 */
    private String currencyCode;
    private String bankName;
    private String accountName;
    private String accountNo;
    private String swiftCode;
    private String country;
    private String bankAddress;
    private String bankCode;
    private String branchCode;
    private String remark;
    /** T+ 科目编码与名称（业务凭证导出用），空表示未设置 */
    private String tplusCode;
    private String tplusName;
    private Integer isDefault;
    /** 状态（0-停用、1-启用） */
    private Integer status;
}
