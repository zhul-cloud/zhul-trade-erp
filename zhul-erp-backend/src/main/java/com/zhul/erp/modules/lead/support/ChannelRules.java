package com.zhul.erp.modules.lead.support;

import com.zhul.erp.modules.lead.constants.LeadConstants;

import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * 按发件域名识别平台渠道（spec crm/lead-intake「渠道与类型识别」）。渠道少且稳定，规则写在代码里。
 * 平台域名只有通过发件人验证才算数，显示名不作数。
 */
public final class ChannelRules {

    /** 平台：发件域名与默认的询盘通知地址（可在「收信设置」里改） */
    public record Platform(int channel, String name, String domain, String defaultSender) {
    }

    public static final List<Platform> PLATFORMS = List.of(
            new Platform(LeadConstants.CHANNEL_ALIBABA, "阿里巴巴国际站", "alibaba.com", "feedback@email.alibaba.com"),
            new Platform(LeadConstants.CHANNEL_MADE_IN_CHINA, "中国制造网", "made-in-china.com", "en_notification@made-in-china.com"));

    /** 公共邮箱：按完整地址可以比对客户，域名不能当作公司域名 */
    private static final Set<String> PUBLIC_DOMAINS = Set.of(
            "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "msn.com", "yahoo.com", "ymail.com",
            "icloud.com", "me.com", "aol.com", "protonmail.com", "proton.me", "gmx.com", "gmx.de", "gmx.net", "web.de",
            "mail.com", "mail.ru", "yandex.ru", "yandex.com", "bk.ru", "list.ru", "inbox.ru", "rambler.ru", "zoho.com",
            "qq.com", "foxmail.com", "163.com", "126.com", "yeah.net", "sina.com", "sohu.com", "aliyun.com", "139.com",
            "libero.it", "orange.fr", "wanadoo.fr", "free.fr", "laposte.net", "t-online.de", "uol.com.br", "bol.com.br",
            "terra.com.br", "naver.com", "hanmail.net", "daum.net", "rediffmail.com", "seznam.cz", "wp.pl", "o2.pl", "interia.pl",
            "abv.bg", "ukr.net", "btinternet.com", "comcast.net", "verizon.net", "att.net");

    private ChannelRules() {
    }

    /** 平台渠道；不是平台或发件人未通过验证时返回 {@link LeadConstants#CHANNEL_UNKNOWN} */
    public static int platformOf(String senderAddress, boolean verified) {
        return verified ? platformByDomain(SenderCheck.domainOf(senderAddress)) : LeadConstants.CHANNEL_UNKNOWN;
    }

    /** 看起来像平台但不能确认：平台域名没通过验证，或只有显示名像平台 */
    public static boolean suspicious(String senderName, String senderAddress, boolean verified) {
        boolean platformDomain = platformByDomain(SenderCheck.domainOf(senderAddress)) != LeadConstants.CHANNEL_UNKNOWN;
        if (platformDomain) {
            return !verified;
        }
        String name = senderName == null ? "" : senderName.toLowerCase(Locale.ROOT).replaceAll("[^a-z]", "");
        return name.contains("alibaba") || name.contains("madeinchina");
    }

    /** 平台自己的地址（代发、通知），不是客户的联系方式 */
    public static boolean isPlatformAddress(String address) {
        return platformByDomain(SenderCheck.domainOf(address)) != LeadConstants.CHANNEL_UNKNOWN;
    }

    public static boolean isPublicDomain(String domain) {
        return PUBLIC_DOMAINS.contains(domain) || domain.startsWith("yahoo.") || domain.startsWith("hotmail.")
                || domain.startsWith("outlook.") || domain.startsWith("live.");
    }

    private static int platformByDomain(String domain) {
        for (Platform p : PLATFORMS) {
            if (SenderCheck.sameOrSub(domain, p.domain())) {
                return p.channel();
            }
        }
        return LeadConstants.CHANNEL_UNKNOWN;
    }
}
