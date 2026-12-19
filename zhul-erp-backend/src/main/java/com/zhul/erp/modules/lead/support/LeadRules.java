package com.zhul.erp.modules.lead.support;

import com.zhul.erp.modules.lead.constants.LeadConstants;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** 建议动作与平台指定业务员的规则（spec crm/lead-intake「建议动作」「建议负责人」） */
public final class LeadRules {

    /** 可能是平台指定业务员的系统用户 */
    public record Salesman(Long id, String email, String username, String nickname) {
    }

    private static final long NONE = -1;
    private static final Set<String> GREETINGS = Set.of("hi", "hello", "dear", "hey", "mr", "ms", "mrs", "miss", "sir", "madam",
            "sirs", "sales", "team", "manager", "friend", "there", "all", "and", "or", "good", "morning", "afternoon", "evening");

    private LeadRules() {
    }

    /** 平台通知、广告与其他：归在「建议忽略」 */
    public static boolean ignorable(int type) {
        return type == LeadConstants.TYPE_PLATFORM_NOTICE || type == LeadConstants.TYPE_AD || type == LeadConstants.TYPE_OTHER;
    }

    /**
     * 老客户发来的回复，或没有具体需求（只留了电话、只是客气问候）的邮件，只提醒负责人联系，有具体需求才建询盘；
     * 公海客户没有负责人可提醒，一律按询盘处理
     */
    public static int action(int type, int match, boolean hasDemand) {
        if (ignorable(type)) {
            return LeadConstants.ACTION_IGNORE;
        }
        if (type == LeadConstants.TYPE_UNKNOWN) {
            return LeadConstants.ACTION_NONE;
        }
        return switch (match) {
            case LeadConstants.MATCH_NEW -> hasDemand ? LeadConstants.ACTION_CUSTOMER_OPPORTUNITY_INQUIRY
                    : LeadConstants.ACTION_CUSTOMER_OPPORTUNITY;
            case LeadConstants.MATCH_EXISTING -> type == LeadConstants.TYPE_REPLY || !hasDemand ? LeadConstants.ACTION_NOTIFY
                    : LeadConstants.ACTION_INQUIRY;
            case LeadConstants.MATCH_POOL -> LeadConstants.ACTION_INQUIRY;
            default -> LeadConstants.ACTION_NONE;
        };
    }

    /**
     * 询盘类邮件是新商机还是新询盘：处理过的按最终动作（建了商机的是新商机），没处理的按匹配结果；不是询盘的返回 null
     */
    public static Integer inquiryKind(int type, int finalAction, int match) {
        if (type != LeadConstants.TYPE_INQUIRY) {
            return null;
        }
        if (finalAction == LeadConstants.ACTION_CUSTOMER_OPPORTUNITY_INQUIRY || finalAction == LeadConstants.ACTION_CUSTOMER_OPPORTUNITY) {
            return LeadConstants.KIND_OPPORTUNITY;
        }
        if (finalAction == LeadConstants.ACTION_INQUIRY || finalAction == LeadConstants.ACTION_NOTIFY) {
            return LeadConstants.KIND_INQUIRY;
        }
        return switch (match) {
            case LeadConstants.MATCH_NEW -> LeadConstants.KIND_OPPORTUNITY;
            case LeadConstants.MATCH_EXISTING, LeadConstants.MATCH_POOL -> LeadConstants.KIND_INQUIRY;
            default -> LeadConstants.KIND_PENDING;
        };
    }

    /** 有没有具体需求：AI 判断了邮件内容的以判断为准（需求写在附件里的也算具体询价），没判断的看有没有提取到需求 */
    public static boolean hasDemand(int content, boolean demandExtracted) {
        return content == LeadConstants.CONTENT_UNKNOWN ? demandExtracted : content == LeadConstants.CONTENT_RFQ;
    }

    /**
     * 平台指定的业务员：先拿正文称呼比对全公司的昵称，再比对收件人的邮箱名、用户名；都忽略大小写、空格和标点。
     * 平台邮件常抄送主管，称呼对不上时返回 0，不按收件人猜；客户直接写来的，收件人只有一位系统用户时就是他。
     */
    public static long platformOwner(Collection<Salesman> users, Collection<String> recipients, String salutation, boolean platform) {
        List<Salesman> received = users.stream().filter(u -> u.email() != null && recipients.contains(u.email().toLowerCase(Locale.ROOT))).toList();
        List<String> called = salutationWords(salutation);
        if (!called.isEmpty()) {
            // 全名一致优先于只有名字一致，避免同名时分错
            for (boolean full : new boolean[]{true, false}) {
                long id = pick(users.stream().filter(u -> sameName(called, words(u.nickname()), full)).toList(), received);
                if (id != NONE) {
                    return id;
                }
            }
            for (boolean full : new boolean[]{true, false}) {
                long id = pick(received.stream().filter(u -> sameName(called, words(u.email().replaceFirst("@.*$", "")), full)
                        || sameName(called, words(u.username()), full)).toList(), received);
                if (id != NONE) {
                    return id;
                }
            }
        }
        return !platform && received.size() == 1 ? received.get(0).id() : 0;
    }

    /** 没人对得上返回 NONE；多人时取其中的收件人，仍不止一位返回 0 */
    private static long pick(List<Salesman> hit, List<Salesman> received) {
        if (hit.isEmpty()) {
            return NONE;
        }
        List<Salesman> narrowed = hit.size() == 1 ? hit : hit.stream().filter(received::contains).toList();
        return narrowed.size() == 1 ? narrowed.get(0).id() : 0;
    }

    /** full：连起来一致，姓和名可以颠倒；否则比第一个词。姓不单独比，「Lina Li」不会对上昵称 li */
    private static boolean sameName(List<String> called, List<String> name, boolean full) {
        if (name.isEmpty()) {
            return false;
        }
        if (!full) {
            return called.get(0).equals(name.get(0));
        }
        List<String> reversed = new ArrayList<>(called);
        Collections.reverse(reversed);
        String joined = String.join("", name);
        return joined.equals(String.join("", called)) || joined.equals(String.join("", reversed));
    }

    /** 「Hi Lina Li,」「尊敬的lina li」→ [lina, li] */
    private static List<String> salutationWords(String salutation) {
        return words(salutation).stream().filter(w -> !GREETINGS.contains(w)).toList();
    }

    /** 只留英文字母，转小写；太短的单个字母不算 */
    private static List<String> words(String s) {
        return Arrays.stream((s == null ? "" : s).toLowerCase(Locale.ROOT).split("[^a-z]+")).filter(w -> w.length() >= 2).toList();
    }
}
