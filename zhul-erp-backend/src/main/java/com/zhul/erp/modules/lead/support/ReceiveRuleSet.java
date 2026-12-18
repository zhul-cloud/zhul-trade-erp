package com.zhul.erp.modules.lead.support;

import com.zhul.erp.modules.lead.constants.LeadConstants;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 一次收信用的收件规则（openspec lead-intake-rules design 决策 2）。只看发件地址，在取正文前判断：
 * 地址规则 → 最具体的域名规则 → 本公司域名 → 平台域名 → 邮箱的收取范围。
 *
 * @param byAddress      启用的地址规则
 * @param byDomain       启用的域名规则
 * @param companyDomains 本公司域名；「本公司的邮件不收」关掉时为空
 */
public record ReceiveRuleSet(Map<String, Rule> byAddress, Map<String, Rule> byDomain, Set<String> companyDomains) {

    /** @param action 见 LeadConstants.RULE_* */
    public record Rule(long id, int action) {
    }

    /** 判断依据：命中规则、本公司、平台域名、收取范围 */
    public enum Basis { RULE, COMPANY, PLATFORM, SCOPE }

    /** @param ruleId 命中的规则，没有命中为 0 */
    public record Decision(boolean accept, long ruleId, int action, Basis basis) {
    }

    public static ReceiveRuleSet of(List<Entry> rules, Set<String> companyDomains) {
        Map<String, Rule> address = new HashMap<>();
        Map<String, Rule> domain = new HashMap<>();
        for (Entry e : rules) {
            (e.matchType() == LeadConstants.MATCH_BY_ADDRESS ? address : domain).put(e.value(), new Rule(e.id(), e.action()));
        }
        return new ReceiveRuleSet(address, domain, companyDomains);
    }

    /** 一条启用的规则 */
    public record Entry(long id, int matchType, String value, int action) {
    }

    public Decision decide(int receiveScope, String senderAddress) {
        String sender = senderAddress == null ? "" : senderAddress.strip().toLowerCase(java.util.Locale.ROOT);
        Rule hit = byAddress.get(sender);
        if (hit == null) {
            hit = mostSpecific(SenderCheck.domainOf(sender));
        }
        if (hit != null) {
            return new Decision(hit.action() != LeadConstants.RULE_BLOCK, hit.id(), hit.action(), Basis.RULE);
        }
        String domain = SenderCheck.domainOf(sender);
        for (String own : companyDomains) {
            if (SenderCheck.sameOrSub(domain, own)) {
                return new Decision(false, 0, 0, Basis.COMPANY);
            }
        }
        if (ChannelRules.isPlatformAddress(sender)) {
            return new Decision(false, 0, 0, Basis.PLATFORM);
        }
        return new Decision(receiveScope == LeadConstants.SCOPE_ALL, 0, 0, Basis.SCOPE);
    }

    /** a.b.com 先于 b.com */
    private Rule mostSpecific(String domain) {
        String d = domain;
        while (d.indexOf('.') > 0) {
            Rule r = byDomain.get(d);
            if (r != null) {
                return r;
            }
            d = d.substring(d.indexOf('.') + 1);
        }
        return null;
    }
}
