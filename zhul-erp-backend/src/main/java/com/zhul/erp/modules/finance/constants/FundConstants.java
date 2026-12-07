package com.zhul.erp.modules.finance.constants;

import java.util.Map;

/** 资金账户、资金流水常量（openspec fund-accounts） */
public final class FundConstants {

    private FundConstants() {
    }

    /** 租户配置：资金起算日（yyyy-MM-dd），没有表示未启用余额 */
    public static final String CONFIG_START_DATE = "finance.fund.start-date";

    public static final int TXN_RECEIPT = 1;
    public static final int TXN_PAYMENT = 2;
    public static final int TXN_SUPPLIER_REFUND = 3;
    public static final int TXN_CUSTOMER_REFUND = 4;
    public static final int TXN_REIMBURSE = 5;
    public static final int TXN_DEDUCT = 6;
    public static final int TXN_FX_OUT = 7;
    public static final int TXN_FX_IN = 8;
    public static final int TXN_TRANSFER_OUT = 9;
    public static final int TXN_TRANSFER_IN = 10;
    public static final int TXN_ADJUST = 11;

    public static final Map<Integer, String> TXN_NAMES = Map.ofEntries(
            Map.entry(TXN_RECEIPT, "收款"), Map.entry(TXN_PAYMENT, "付款"), Map.entry(TXN_SUPPLIER_REFUND, "供应商退款"),
            Map.entry(TXN_CUSTOMER_REFUND, "客户退款"), Map.entry(TXN_REIMBURSE, "报销付款"), Map.entry(TXN_DEDUCT, "账户扣款"),
            Map.entry(TXN_FX_OUT, "结汇转出"), Map.entry(TXN_FX_IN, "结汇转入"), Map.entry(TXN_TRANSFER_OUT, "转出"),
            Map.entry(TXN_TRANSFER_IN, "转入"), Map.entry(TXN_ADJUST, "对账调整"));

    public static final String SRC_RECEIPT = "SK";
    public static final String SRC_PAYMENT = "PY";
    public static final String SRC_REFUND = "TK";
    public static final String SRC_FX = "JH";
    public static final String SRC_TRANSFER = "ZZ";
    public static final String SRC_RECONCILE = "DZ";

    public static final int DOC_VALID = 1;
    public static final int DOC_VOID = 2;
}
