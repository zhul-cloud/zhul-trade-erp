package com.zhul.erp.modules.lead;

import com.zhul.erp.modules.lead.constants.LeadConstants;
import com.zhul.erp.modules.lead.support.MailHtml;
import com.zhul.erp.modules.lead.support.ReceiveRuleSet;
import com.zhul.erp.modules.lead.support.ReceiveRuleSet.Basis;
import com.zhul.erp.modules.lead.support.ReceiveRuleSet.Decision;
import com.zhul.erp.modules.lead.support.ReceiveRuleSet.Entry;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 收件判断的五步顺序（openspec lead-intake-rules design 决策 2）与原邮件清理 */
class ReceiveRuleSetTest {

    private static final int FIXED = LeadConstants.RULE_FIXED_SOURCE;
    private static final int BLOCK = LeadConstants.RULE_BLOCK;
    private static final int PLATFORM = LeadConstants.RULE_PLATFORM;
    private static final int ADDRESS = LeadConstants.MATCH_BY_ADDRESS;
    private static final int DOMAIN = LeadConstants.MATCH_BY_DOMAIN;

    private final ReceiveRuleSet rules = ReceiveRuleSet.of(List.of(
            new Entry(1, ADDRESS, "rfq@contoh-yard.example", FIXED),
            new Entry(2, DOMAIN, "contoh-yard.example", BLOCK),
            new Entry(3, DOMAIN, "rfq.contoh-yard.example", FIXED),
            new Entry(4, ADDRESS, "feedback@email.alibaba.com", PLATFORM),
            new Entry(5, ADDRESS, "sales@fouwell.example", FIXED)), Set.of("fouwell.example"));

    private Decision all(String sender) {
        return rules.decide(LeadConstants.SCOPE_ALL, sender);
    }

    @Test
    void addressBeforeDomain_mostSpecificDomainFirst() {
        assertEquals(new Decision(true, 1, FIXED, Basis.RULE), all("RFQ@Contoh-Yard.example"));
        assertEquals(new Decision(false, 2, BLOCK, Basis.RULE), all("news@contoh-yard.example"));
        assertEquals(new Decision(false, 2, BLOCK, Basis.RULE), all("a@mail.contoh-yard.example"), "子域名也算");
        assertEquals(new Decision(true, 3, FIXED, Basis.RULE), all("bot@x.rfq.contoh-yard.example"), "更具体的域名优先");
        assertEquals(new Decision(true, 0, 0, Basis.SCOPE), all("x@notcontoh-yard.example"), "不是子域名不算");
    }

    @Test
    void companyDomain_platformDomain_thenScope() {
        assertEquals(Basis.COMPANY, all("li@fouwell.example").basis());
        assertFalse(all("li@mail.fouwell.example").accept());
        assertTrue(all("sales@fouwell.example").accept(), "同事地址可以设为固定询盘来源");
        assertEquals(new Decision(true, 4, PLATFORM, Basis.RULE), all("feedback@email.alibaba.com"));
        assertEquals(new Decision(false, 0, 0, Basis.PLATFORM), all("promo@service.alibaba.com"));
        assertTrue(all("buyer@gulf.example").accept());
        assertFalse(rules.decide(LeadConstants.SCOPE_RULES, "buyer@gulf.example").accept(), "只收规则里的发件人");
        assertTrue(rules.decide(LeadConstants.SCOPE_RULES, "rfq@contoh-yard.example").accept());
        assertTrue(rules.decide(LeadConstants.SCOPE_RULES, "feedback@email.alibaba.com").accept());
        assertTrue(ReceiveRuleSet.of(List.of(), Set.of()).decide(LeadConstants.SCOPE_ALL, "li@fouwell.example").accept(),
                "「本公司的邮件不收」关掉时按收取范围");
    }

    @Test
    void mailHtml_keepsLayout_dropsDanger() {
        MailHtml.Result r = MailHtml.clean("<div style=\"color: #333; position: fixed; background: url(x); width: 100px; "
                + "display: flex\" onmouseover=\"x()\"><font color=\"red\" face=\"Arial\">Hi</font>"
                + "<img src=\"data:image/svg+xml;base64,PHN2Zz4=\"><img src=\"cid:none\"><img data-src=\"https://t.example/x\" src=\"\">"
                + "<a href=\"mailto:a@b.example\">mail</a><a href=\"ftp://x\">ftp</a></div>", Map.of());
        String h = r.html();
        assertTrue(h.contains("color: #333;") && h.contains("width: 100px;"), h);
        assertFalse(h.contains("position") || h.contains("url(") || h.contains("flex") || h.contains("onmouseover"), h);
        assertTrue(h.contains("<font color=\"red\" face=\"Arial\">"), h);
        assertFalse(h.contains("svg"), "只留常见位图");
        assertFalse(h.contains("https://t.example"), "原有的 data-src 不保留，免得点「显示图片」时被借用");
        assertTrue(h.contains("href=\"mailto:a@b.example\""));
        assertFalse(h.contains("ftp://"));
        assertEquals(0, r.externalImages());
    }

    @Test
    void mailHtml_cssFunctionsThatFetchImages_dropped() {
        String h = MailHtml.clean("<div style=\"background: image-set('https://t.example/a.gif' 1x); "
                + "list-style: -webkit-image-set('https://t.example/b.gif' 1x); border-color: rgb(1, 2, 3); "
                + "background-color: cross-fade('https://t.example/c.gif', red, 50%); width: calc(100% - 8px)\">Hi</div>",
                Map.of()).html();
        assertFalse(h.contains("t.example"), "image-set、cross-fade 不用 url() 也会取外部图片：" + h);
        assertTrue(h.contains("rgb(1, 2, 3)") && h.contains("calc(100% - 8px)"), "颜色和计算函数照留：" + h);
    }
}
