package com.zhul.erp.modules.lead.constants;

import com.zhul.erp.common.exception.BizException;

import java.util.Arrays;

/** 自动处理的四类（openspec lead-auto-process），按建议动作分；code 与 sales_lead.auto_class 一致 */
public enum LeadAutoClass {
    IGNORE(1, "lead.auto.ignore", "忽略广告和平台通知"),
    NOTIFY(2, "lead.auto.notify", "只提醒负责人"),
    INQUIRY(3, "lead.auto.inquiry", "已有客户：建询盘"),
    OPPORTUNITY(4, "lead.auto.opportunity", "新客户：建客户、商机和询盘");

    private final int code;
    private final String configKey;
    private final String label;

    LeadAutoClass(int code, String configKey, String label) {
        this.code = code;
        this.configKey = configKey;
        this.label = label;
    }

    public int code() {
        return code;
    }

    public String configKey() {
        return configKey;
    }

    public String label() {
        return label;
    }

    public static LeadAutoClass of(int code) {
        return Arrays.stream(values()).filter(c -> c.code == code).findFirst()
                .orElseThrow(() -> new BizException("自动处理的类别不正确"));
    }

    /** 建议属于哪一类；类型为「其他」的忽略、没有建议的都不属于任何一类，返回 null */
    public static LeadAutoClass of(int suggestAction, int leadType) {
        return switch (suggestAction) {
            case LeadConstants.ACTION_IGNORE ->
                    leadType == LeadConstants.TYPE_AD || leadType == LeadConstants.TYPE_PLATFORM_NOTICE ? IGNORE : null;
            case LeadConstants.ACTION_NOTIFY -> NOTIFY;
            case LeadConstants.ACTION_INQUIRY -> INQUIRY;
            case LeadConstants.ACTION_CUSTOMER_OPPORTUNITY, LeadConstants.ACTION_CUSTOMER_OPPORTUNITY_INQUIRY -> OPPORTUNITY;
            default -> null;
        };
    }
}
