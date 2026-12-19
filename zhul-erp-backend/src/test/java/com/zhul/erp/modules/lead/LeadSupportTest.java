package com.zhul.erp.modules.lead;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.modules.lead.constants.LeadConstants;
import com.zhul.erp.modules.lead.support.ChannelRules;
import com.zhul.erp.modules.lead.support.ExtractedFacts;
import com.zhul.erp.modules.lead.support.HtmlText;
import com.zhul.erp.modules.lead.support.LeadFacts;
import com.zhul.erp.modules.lead.support.LeadRules;
import com.zhul.erp.modules.lead.support.LeadRules.Salesman;
import com.zhul.erp.modules.lead.support.MailHosts;
import com.zhul.erp.modules.lead.support.SenderCheck;
import com.zhul.erp.modules.product.support.CountryCatalog;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 线索接入的纯规则：渠道、发件人验证、原文核对、建议动作与负责人（spec crm/lead-intake） */
class LeadSupportTest {

    private static final ObjectMapper JSON = new ObjectMapper();

    // ---------------------------------------------------------------- 渠道与发件人

    @Test
    void channelNeedsVerifiedPlatformDomain() {
        assertEquals(LeadConstants.CHANNEL_ALIBABA, ChannelRules.platformOf("notice@service.alibaba.com", true));
        assertEquals(LeadConstants.CHANNEL_MADE_IN_CHINA, ChannelRules.platformOf("x@made-in-china.com", true));
        assertEquals(LeadConstants.CHANNEL_UNKNOWN, ChannelRules.platformOf("notice@service.alibaba.com", false), "没通过验证不算平台");
        assertEquals(LeadConstants.CHANNEL_UNKNOWN, ChannelRules.platformOf("a@alibaba.com.evil.com", true));
        assertEquals(LeadConstants.CHANNEL_UNKNOWN, ChannelRules.platformOf("a@notalibaba.com", true));

        assertTrue(ChannelRules.suspicious("Alibaba", "a@evil.com", true), "只有显示名像平台");
        assertTrue(ChannelRules.suspicious("", "a@alibaba.com", false));
        assertFalse(ChannelRules.suspicious("Alibaba", "a@alibaba.com", true));
        assertFalse(ChannelRules.suspicious("Marco Ruiz", "marco@example.com", false));
    }

    @Test
    void senderVerifiedOnlyByTopmostAlignedResult() {
        String from = "n@service.alibaba.com";
        assertTrue(SenderCheck.verified(new String[]{"mx.x.com; spf=fail; dkim=pass header.d=alibaba.com"}, from));
        assertTrue(SenderCheck.verified(new String[]{"mx.x.com; dmarc=pass (p=reject) header.from=alibaba.com"}, from));
        assertFalse(SenderCheck.verified(new String[]{"mx.x.com; dkim=pass header.d=evil.com"}, from), "签名域名不一致");
        assertFalse(SenderCheck.verified(new String[]{"mx.x.com; dkim=fail header.d=alibaba.com"}, from));
        assertFalse(SenderCheck.verified(new String[]{"mx.x.com; dkim=none", "evil; dmarc=pass"}, from), "只看最前面一条，后面的可能是伪造的");
        assertFalse(SenderCheck.verified(new String[]{"mx; dkim=pass header.d=com"}, "a@evil.com"), "顶级域名不算一致");
        assertFalse(SenderCheck.verified(null, from));
    }

    @ParameterizedTest
    @ValueSource(strings = {"localhost", "127.0.0.1", "10.0.0.8", "192.168.1.1", "169.254.169.254", "[::1]", "redis", "", "a b.com"})
    void rejectsPrivateHosts(String host) {
        assertEquals(MailHosts.MESSAGE, assertThrows(BizException.class, () -> MailHosts.requirePublic(host)).getMessage());
    }

    // ---------------------------------------------------------------- 正文

    @Test
    void htmlBecomesSafeText() {
        String text = HtmlText.of("<html><head><style>p{}</style></head><body><p>Hello&nbsp;&amp; hi</p><script>alert('<b>')</script>"
                + "<img src=\"http://track/x.png\"><table><tr><td>Qty</td><td>3</td></tr></table>a < b<!-- x --></body>");
        assertEquals(List.of("Hello & hi", "Qty 3", "a < b"), text.lines().filter(l -> !l.isBlank()).toList());
        assertFalse(text.contains("track") || text.contains("alert"));
        assertEquals("", HtmlText.of("<script>never closed"));
    }

    // ---------------------------------------------------------------- 原文核对

    private static final String SOURCE = "Inquiry\nMarco Ruiz\nm@relay.com\nHi Lina Li,\nWe need 3RT2026-1AP00  x 3.\n"
            + "Tel: +27 (11) 555-0100\nwww.Gulf-Star.example\nJohannesburg, South Africa\nSender IP: Angola";

    private static LeadFacts clean(String fields) throws Exception {
        JsonNode out = JSON.readTree("{\"type\":\"inquiry\",\"fields\":" + fields + "}");
        CountryCatalog countries = new CountryCatalog(JSON);
        countries.load();
        return new ExtractedFacts(SOURCE).clean(out, countries);
    }

    private static String item(String field, String value, String evidence) {
        return "\"" + field + "\":{\"value\":\"" + value + "\",\"evidence\":\"" + evidence + "\"}";
    }

    @Test
    void keepsOnlyFactsFoundInSource() throws Exception {
        LeadFacts f = clean("{" + String.join(",",
                item("contactName", "Marco Ruiz", "marco ruiz"),
                item("phone", "+27 11 555 0100", "Tel: +27 (11) 555-0100"),
                item("website", "https://www.gulf-star.example/", "www.Gulf-Star.example"),
                item("country", "South Africa", "Johannesburg, South Africa"),
                item("demand", "3RT2026-1AP00 x 3", "We need 3RT2026-1AP00 x 3.")) + "}");
        assertEquals("Marco Ruiz", LeadFacts.value(f.getContactName()));
        assertEquals("+27 11 555 0100", LeadFacts.value(f.getPhone()));
        assertEquals("South Africa", LeadFacts.value(f.getCountry()));
        assertEquals("3RT2026-1AP00 x 3", LeadFacts.value(f.getDemand()));
        assertNull(f.getEmail());
    }

    @Test
    void dropsInventedFacts() throws Exception {
        LeadFacts f = clean("{" + String.join(",",
                item("email", "marco@gulf-star.example", "Marco Ruiz"),
                item("whatsapp", "+27115550199", "Tel: +27 (11) 555-0100"),
                item("company", "Gulf Star", "Gulf Star LLC is our company"),
                item("country", "Angola", "Sender IP: Angola"),
                item("ipLocation", "Angola", "Sender IP: Angola"),
                item("demand", "6ES7 972-0BA12-0XA0", "We need 3RT2026-1AP00 x 3.")) + "}");
        assertNull(f.getEmail(), "原文没有这个邮箱");
        assertNull(f.getWhatsapp(), "号码对不上");
        assertNull(f.getCompany(), "依据不在原文里");
        assertNull(f.getCountry(), "IP 所在地不当作国家");
        assertEquals("Angola", LeadFacts.value(f.getIpLocation()));
        assertEquals("We need 3RT2026-1AP00 x 3.", LeadFacts.value(f.getDemand()), "型号不在原文时改用原文片段");
    }

    // ---------------------------------------------------------------- 建议动作

    @ParameterizedTest(name = "类型 {0}、匹配 {1}、有需求 {2} → 动作 {3}")
    @CsvSource({
            "1,4,true,1", "1,4,false,2", "2,4,true,1", "2,4,false,2",   // 新客户
            "1,1,true,3", "1,1,false,4", "2,1,true,4", "2,1,false,4",   // 已有客户：有具体需求建询盘，回复或没需求只提醒（BUS-132）
            "1,2,true,3", "2,2,false,3",                                  // 公海客户
            "1,3,true,0", "2,3,false,0",                                  // 疑似重复由人选
            "0,0,false,0",                                                  // 未识别
            "3,0,false,5", "4,4,true,5", "5,0,false,5"})                  // 平台通知、广告、其他
    void suggestsAction(int type, int match, boolean demand, int action) {
        assertEquals(action, LeadRules.action(type, match, demand));
    }

    @ParameterizedTest(name = "内容 {0}、提取到需求 {1} → 有需求 {2}")
    @CsvSource({"1,false,true", "2,true,false", "3,true,false", "0,true,true", "0,false,false"})
    void demandFollowsContent(int content, boolean extracted, boolean demand) {
        // 需求写在附件里的具体询价也算；只留电话的，AI 误把「请联系我」当需求也不算；没判断内容的看有没有提取到
        assertEquals(demand, LeadRules.hasDemand(content, extracted));
    }

    @Test
    void contentOnlyKnownValues() throws Exception {
        ObjectMapper om = new ObjectMapper();
        assertEquals(LeadConstants.CONTENT_CONTACT_ONLY, ExtractedFacts.contentOf(om.readTree("{\"content\":\"contact_only\"}")));
        assertEquals(LeadConstants.CONTENT_RFQ, ExtractedFacts.contentOf(om.readTree("{\"content\":\"rfq\"}")));
        assertEquals(LeadConstants.CONTENT_UNKNOWN, ExtractedFacts.contentOf(om.readTree("{\"content\":\"create_inquiry\"}")));
        assertEquals(LeadConstants.CONTENT_UNKNOWN, ExtractedFacts.contentOf(null));
    }

    @ParameterizedTest(name = "类型 {0}、最终动作 {1}、匹配 {2} → {3}")
    @CsvSource({
            "1,0,4,1", "1,0,1,2", "1,0,2,2", "1,0,3,0", "1,0,0,0",     // 没处理：按匹配结果，疑似重复待确认
            "1,1,3,1", "1,2,1,1", "1,3,4,2", "1,4,4,2"})                // 处理过：按最终动作，建了商机的是新商机
    void inquiryKind(int type, int finalAction, int match, int kind) {
        assertEquals(kind, LeadRules.inquiryKind(type, finalAction, match));
    }

    @Test
    void inquiryKind_onlyForInquiries() {
        assertNull(LeadRules.inquiryKind(LeadConstants.TYPE_REPLY, 0, LeadConstants.MATCH_NEW));
        assertNull(LeadRules.inquiryKind(LeadConstants.TYPE_AD, 0, LeadConstants.MATCH_UNKNOWN));
    }

    @Test
    void chineseMailNotTranslated() {
        assertTrue(com.zhul.erp.modules.lead.service.LeadTranslateService.chinese("您好，我们需要 6ES7 972-0BA12-0XA0 三个，请报价"));
        assertFalse(com.zhul.erp.modules.lead.service.LeadTranslateService.chinese("Hi, we need 3 pcs of 6ES7 972-0BA12-0XA0, 谢谢"));
        assertTrue(com.zhul.erp.modules.lead.service.LeadTranslateService.chinese(""), "没有正文不翻译");
    }

    // ---------------------------------------------------------------- 平台指定的业务员

    private static final Salesman LINA = new Salesman(1L, "lina.li@corp.example", "lina", "");
    private static final Salesman FANG = new Salesman(2L, "wangfang@corp.example", "wangfang", "Fiona");

    @Test
    void platformOwnerBySalutation() {
        Salesman mia = new Salesman(3L, "", "chenmiaomiao", "mia");
        Salesman boss = new Salesman(4L, "boss@corp.example", "zhouming", "");
        List<Salesman> all = List.of(LINA, FANG, mia, boss);
        List<String> none = List.of();
        assertEquals(3, LeadRules.platformOwner(all, List.of("boss@corp.example"), "Hi Mia Chen", true), "收件人是主管，按称呼找昵称");
        assertEquals(3, LeadRules.platformOwner(all, none, "尊敬的MIA", true), "中文称呼");
        assertEquals(3, LeadRules.platformOwner(all, none, "Dear Ms. mia,", true));
        assertEquals(0, LeadRules.platformOwner(all, List.of("boss@corp.example"), "Hi Nora Mia", true), "只对上姓不算，也不给抄送的主管");
        assertEquals(0, LeadRules.platformOwner(all, List.of("boss@corp.example"), null, true), "平台邮件没有称呼不猜");
        assertEquals(1, LeadRules.platformOwner(all, List.of("lina.li@corp.example", "boss@corp.example"), "Hi Lina Li,", true), "没填昵称时比收件人的邮箱名");
        assertEquals(0, LeadRules.platformOwner(all, none, "Hi Lina Li", true), "没填昵称又不是收件人");
        assertEquals(4, LeadRules.platformOwner(all, List.of("boss@corp.example"), "Dear Sir/Madam", false), "客户直接写给他");
        assertEquals(0, LeadRules.platformOwner(all, List.of("info@corp.example"), "Dear Sales Team", false));

        Salesman other = new Salesman(5L, "mia.wu@corp.example", "wumia", "Mia Wu");
        List<Salesman> two = List.of(mia, other);
        assertEquals(5, LeadRules.platformOwner(two, none, "Hi Wu Mia", true), "全名一致优先，姓名可颠倒");
        assertEquals(3, LeadRules.platformOwner(two, none, "Hi Mia", true), "昵称整个一致优先");
        assertEquals(5, LeadRules.platformOwner(two, List.of("mia.wu@corp.example"), "Hi Mia Chen", true), "同名时取收件人");
        assertEquals(0, LeadRules.platformOwner(two, none, "Hi Mia Chen", true), "同名分不清留空");
    }
}
