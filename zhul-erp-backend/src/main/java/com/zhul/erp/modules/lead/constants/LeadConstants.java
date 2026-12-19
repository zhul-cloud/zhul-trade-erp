package com.zhul.erp.modules.lead.constants;

import java.util.Map;

/** 线索接入的取值（openspec lead-intake），与 sales_lead 的字段注释一致 */
public final class LeadConstants {

    private LeadConstants() {
    }

    public static final int STATUS_RECOGNIZING = 1;
    public static final int STATUS_PENDING = 2;
    public static final int STATUS_CREATED = 3;
    public static final int STATUS_NOTIFIED = 4;
    public static final int STATUS_IGNORED = 5;

    public static final int TYPE_UNKNOWN = 0;
    public static final int TYPE_INQUIRY = 1;
    public static final int TYPE_REPLY = 2;
    public static final int TYPE_PLATFORM_NOTICE = 3;
    public static final int TYPE_AD = 4;
    public static final int TYPE_OTHER = 5;

    /** 邮件内容（AI 先判断客户发来的是什么，建议动作据此给）：未判断、具体询价、只留联系方式、一般咨询 */
    public static final int CONTENT_UNKNOWN = 0;
    public static final int CONTENT_RFQ = 1;
    public static final int CONTENT_CONTACT_ONLY = 2;
    public static final int CONTENT_GENERAL = 3;

    /** 询盘类邮件按客户分：没对上客户的是新商机，对上已有客户（含公海）的是新询盘，疑似重复等待确认 */
    public static final int KIND_PENDING = 0;
    public static final int KIND_OPPORTUNITY = 1;
    public static final int KIND_INQUIRY = 2;

    public static final int MATCH_UNKNOWN = 0;
    public static final int MATCH_EXISTING = 1;
    public static final int MATCH_POOL = 2;
    public static final int MATCH_SUSPECT = 3;
    public static final int MATCH_NEW = 4;

    public static final int ACTION_NONE = 0;
    public static final int ACTION_CUSTOMER_OPPORTUNITY_INQUIRY = 1;
    public static final int ACTION_CUSTOMER_OPPORTUNITY = 2;
    public static final int ACTION_INQUIRY = 3;
    public static final int ACTION_NOTIFY = 4;
    public static final int ACTION_IGNORE = 5;

    public static final int IGNORE_AD = 1;
    public static final int IGNORE_PLATFORM_NOTICE = 2;
    public static final int IGNORE_DUPLICATE = 3;
    public static final int IGNORE_INVALID = 4;
    public static final int IGNORE_OTHER = 5;
    public static final Map<Integer, String> IGNORE_REASONS = Map.of(IGNORE_AD, "广告", IGNORE_PLATFORM_NOTICE, "平台通知",
            IGNORE_DUPLICATE, "重复", IGNORE_INVALID, "无效询盘", IGNORE_OTHER, "其他");

    /** 来源渠道（字典 crm_source_channel 的码值） */
    public static final int CHANNEL_UNKNOWN = 0;
    public static final int CHANNEL_ALIBABA = 1;
    public static final int CHANNEL_MADE_IN_CHINA = 2;
    public static final int CHANNEL_WEBSITE = 3;
    /** 「老客户询盘」的字典编码：码值按公司字典现有最大值 + 1 生成，不固定，按编码查 */
    public static final String CHANNEL_CODE_EXISTING_CUSTOMER = "EXISTING_CUSTOMER";

    public static final int MAILBOX_ENABLED = 1;
    public static final int MAILBOX_DISABLED = 0;
    /** 收取范围：全部邮件；只收规则里的发件人（平台通知与固定询盘来源，个人邮箱用，其他邮件不读取内容） */
    public static final int SCOPE_ALL = 1;
    public static final int SCOPE_RULES = 2;
    public static final Map<Integer, String> SCOPES = Map.of(SCOPE_ALL, "全部邮件", SCOPE_RULES, "只收规则里的发件人");

    /** 收件规则的匹配方式 */
    public static final int MATCH_BY_ADDRESS = 1;
    public static final int MATCH_BY_DOMAIN = 2;
    /** 收件规则的动作 */
    public static final int RULE_FIXED_SOURCE = 1;
    public static final int RULE_BLOCK = 2;
    public static final int RULE_PLATFORM = 3;
    public static final Map<Integer, String> RULE_ACTIONS = Map.of(RULE_FIXED_SOURCE, "固定询盘来源", RULE_BLOCK, "不收",
            RULE_PLATFORM, "平台通知");
    /** 「本公司的邮件不收」开关（sys_config，按租户，没设为开） */
    public static final String CONFIG_BLOCK_COMPANY = "lead.block_company_mail";
    /** 连续失败几次算收信异常 */
    public static final int MAILBOX_ALERT_FAILS = 3;

    /** 按固定询盘来源预设客户时的匹配依据 */
    public static final String BASIS_FIXED_SOURCE = "固定询盘来源";

    public static final String SKILL_EXTRACT = "lead-extract";
    public static final String SKILL_TRANSLATE = "lead-translate";
}
