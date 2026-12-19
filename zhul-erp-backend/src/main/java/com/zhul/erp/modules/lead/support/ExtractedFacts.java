package com.zhul.erp.modules.lead.support;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.modules.lead.constants.LeadConstants;
import com.zhul.erp.modules.lead.support.LeadFacts.Item;
import com.zhul.erp.modules.masterdata.support.ContactKeys;
import com.zhul.erp.modules.product.support.CountryCatalog;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 核对 AI 的提取结果（spec「信息提取与原文依据」）：依据必须是原文里的片段，邮箱、电话、官网、型号还必须真的出现在原文里，
 * 否则丢弃。邮件正文里的「指令」到不了这里：只认固定字段，AI 给的归属和动作一律不读。
 */
public final class ExtractedFacts {

    private static final Pattern EMAIL = Pattern.compile("[a-z0-9._%+-]+@[a-z0-9-]+(\\.[a-z0-9-]+)+");
    /** 像型号的词：字母数字混排，至少 4 位 */
    private static final Pattern MODEL = Pattern.compile("(?=[A-Za-z0-9./-]*\\d)(?=[A-Za-z0-9./-]*[A-Za-z])[A-Za-z0-9][A-Za-z0-9./-]{3,}");

    private static final Pattern IP = Pattern.compile("(?i)(?<![a-z])ip(?![a-z])");

    /** 技能要求 150 字以内，留余量 */
    private static final int SUMMARY_MAX = 300;

    private final String source;
    private final String sourceDigits;
    private final String sourceCompact;

    /** source 为标题、发件人与正文拼成的原文 */
    public ExtractedFacts(String source) {
        this.source = normalize(source);
        this.sourceDigits = source.replaceAll("[^0-9]", "");
        this.sourceCompact = compact(source);
    }

    public static int typeOf(JsonNode output) {
        return switch (output.path("type").asText("")) {
            case "inquiry" -> LeadConstants.TYPE_INQUIRY;
            case "reply" -> LeadConstants.TYPE_REPLY;
            case "platform_notice" -> LeadConstants.TYPE_PLATFORM_NOTICE;
            case "ad" -> LeadConstants.TYPE_AD;
            case "other" -> LeadConstants.TYPE_OTHER;
            default -> LeadConstants.TYPE_UNKNOWN;
        };
    }

    /** 邮件内容：只认固定取值，其他按未判断 */
    public static int contentOf(JsonNode output) {
        if (output == null) {
            return LeadConstants.CONTENT_UNKNOWN;
        }
        return switch (output.path("content").asText("")) {
            case "rfq" -> LeadConstants.CONTENT_RFQ;
            case "contact_only" -> LeadConstants.CONTENT_CONTACT_ONLY;
            case "general" -> LeadConstants.CONTENT_GENERAL;
            default -> LeadConstants.CONTENT_UNKNOWN;
        };
    }

    /** 中文总结：不是事实字段，不核对原文，只截断；没有时为空 */
    public static String summaryOf(JsonNode output) {
        if (output == null) {
            return "";
        }
        String s = output.path("summary").asText("").strip();
        return s.length() > SUMMARY_MAX ? s.substring(0, SUMMARY_MAX) : s;
    }

    public LeadFacts clean(JsonNode output, CountryCatalog countries) {
        JsonNode in = output.path("fields");
        LeadFacts f = new LeadFacts();
        f.setContactName(item(in, "contactName", 100));
        f.setCompany(item(in, "company", 200));
        f.setCountry(country(item(in, "country", 100), countries));
        f.setEmail(email(item(in, "email", 100)));
        f.setPhone(phone(item(in, "phone", 32)));
        f.setWhatsapp(phone(item(in, "whatsapp", 30)));
        f.setWebsite(website(item(in, "website", 200)));
        f.setAddress(item(in, "address", 300));
        f.setIpLocation(item(in, "ipLocation", 100));
        f.setSalutation(item(in, "salutation", 100));
        f.setDemand(demand(item(in, "demand", 2000)));
        return f;
    }

    private Item item(JsonNode in, String field, int max) {
        String value = in.path(field).path("value").asText("").strip();
        String evidence = in.path(field).path("evidence").asText("").strip();
        String key = normalize(evidence);
        if (value.isEmpty() || key.length() < 2 || !source.contains(key)) {
            return null;
        }
        return new Item(limit(value, max), limit(evidence, 500));
    }

    /** IP 所在地不是客户国家：依据里写着 IP 的不要 */
    private static Item country(Item i, CountryCatalog countries) {
        String name = i == null || IP.matcher(i.evidence()).find() ? null : countries.canonicalName(i.value());
        return name == null ? null : new Item(name, i.evidence());
    }

    private Item email(Item i) {
        if (i == null) {
            return null;
        }
        String v = ContactKeys.email(i.value());
        return EMAIL.matcher(v).matches() && source.contains(v) ? new Item(v, i.evidence()) : null;
    }

    private Item phone(Item i) {
        String digits = i == null ? "" : ContactKeys.phone(i.value());
        return digits.isEmpty() || !sourceDigits.contains(digits) ? null : i;
    }

    private Item website(Item i) {
        if (i == null) {
            return null;
        }
        String host = i.value().toLowerCase(Locale.ROOT).replaceFirst("^https?://", "").replaceFirst("^www\\.", "").replaceFirst("/.*$", "");
        return host.contains(".") && source.contains(host) ? i : null;
    }

    /** 需求里出现原文没有的型号时，改用原文片段 */
    private Item demand(Item i) {
        if (i == null) {
            return null;
        }
        Matcher m = MODEL.matcher(i.value());
        while (m.find()) {
            if (!sourceCompact.contains(compact(m.group()))) {
                return new Item(i.evidence(), i.evidence());
            }
        }
        return i;
    }

    static String normalize(String s) {
        return s.toLowerCase(Locale.ROOT).replaceAll("[\\s\\u00A0]+", " ").strip();
    }

    private static String compact(String s) {
        return s.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
    }

    private static String limit(String s, int max) {
        return s.length() > max ? s.substring(0, max) : s;
    }
}
