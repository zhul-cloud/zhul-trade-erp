package com.zhul.erp.modules.lead;

import com.fasterxml.jackson.databind.JsonNode;
import com.icegreen.greenmail.util.GreenMail;
import com.icegreen.greenmail.util.ServerSetup;
import com.zhul.erp.modules.aitask.constants.AiTaskStatus;
import com.zhul.erp.modules.aitask.entity.AiTaskDO;
import com.zhul.erp.modules.aitask.service.AiTaskService;
import com.zhul.erp.modules.lead.constants.LeadConstants;
import com.zhul.erp.modules.lead.service.LeadExtractResultHandler;
import com.zhul.erp.modules.lead.service.LeadReceiveJob;
import com.zhul.erp.modules.lead.support.ImapMailClient;
import com.zhul.erp.modules.lead.support.InboundMail;
import com.zhul.erp.modules.aitask.dto.AiTaskVO;
import com.zhul.erp.support.TenantContractSupport;
import com.zhul.erp.framework.tenant.TenantContext;
import jakarta.mail.Flags;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.concurrent.atomic.AtomicLong;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** 收信邮箱设置、定时收信、去重、异常与补收、识别结果落库（spec crm/lead-intake），用本地邮件服务器 */
@Import(LeadReceiveIntegrationTest.LocalMail.class)
class LeadReceiveIntegrationTest extends TenantContractSupport {

    private static final int TENANT = 9931;
    private static final String BASE = "/api/v1/crm/lead-mailboxes";
    private static final String SECRET = "it-app-password-7788";
    private static final int IMAPS_PORT = 39931;
    private static final int MENU = 100140;
    private static final int RES_MAILBOX = 110268;
    private static final long LINA = 99000061L;
    private static final long BOSS = 99000161L;

    /** 测试服务器在本机、证书自签：只放开地址检查、端口和证书，其余与生产相同 */
    @TestConfiguration
    static class LocalMail {
        @Bean
        @Primary
        ImapMailClient localImapMailClient() {
            return client(false);
        }

        static ImapMailClient client(boolean trace) {
            return new ImapMailClient() {
                @Override
                protected void checkHost(String host) {
                    if (!"localhost".equals(host)) {
                        super.checkHost(host);
                    }
                }

                @Override
                protected int port() {
                    return IMAPS_PORT;
                }

                @Override
                protected Properties properties() {
                    Properties p = super.properties();
                    p.put("mail.imaps.ssl.trust", "*");
                    p.put("mail.imaps.ssl.checkserveridentity", "false");
                    p.put("mail.debug", String.valueOf(trace));
                    return p;
                }
            };
        }
    }

    @Autowired private LeadReceiveJob job;
    @Autowired private LeadExtractResultHandler handler;
    @MockBean private AiTaskService aiTasks;

    private GreenMail mail;
    private final AtomicLong taskIds = new AtomicLong(880000);

    @BeforeEach
    void setUp() {
        cleanup();
        mail = new GreenMail(new ServerSetup(IMAPS_PORT, null, ServerSetup.PROTOCOL_IMAPS));
        mail.start();
        mail.setUser("info@corp.example", "info@corp.example", SECRET);
        mail.setUser("sales@corp.example", "sales@corp.example", SECRET);
        when(aiTasks.createAndSubmit(eq(LeadConstants.SKILL_EXTRACT), any(), any())).thenAnswer(i -> {
            AiTaskVO vo = new AiTaskVO();
            vo.setId(taskIds.incrementAndGet());
            return vo;
        });
        jdbc.update("insert into user_basic (id, tenant_id, name, username, email, role_code, status) values (?, ?, '李娜', 'it_lead_lina', 'lina@corp.example', '', 1)",
                LINA, TENANT);
    }

    @AfterEach
    void tearDown() {
        mail.stop();
        cleanup();
    }

    private void cleanup() {
        for (String t : List.of("sales_lead", "lead_message", "lead_mailbox", "lead_platform_sender", "lead_skipped_sender",
                "lead_receive_rule", "lead_receive_rule_hit", "sys_config", "customer", "customer_contact", "notification", "user_basic")) {
            jdbc.update("delete from " + t + " where tenant_id = ?", TENANT);
        }
        jdbc.update("delete from sys_log where content like '%corp.example%' or operation like '%收件规则%' or operation = '修改本公司的邮件不收'");
    }

    private String adminToken() {
        loginAsAdmin("it_lead_admin");
        return token("it_lead_admin", TENANT);
    }

    private static String body(String address, String password) {
        return body(address, password, LeadConstants.SCOPE_ALL);
    }

    private static String body(String address, String password, int scope) {
        return "{\"address\":\"" + address + "\",\"host\":\"localhost\",\"password\":\"" + password + "\",\"receiveScope\":" + scope + "}";
    }

    private long addMailbox(String address) throws Exception {
        return ok(call(json(post(BASE), body(address, SECRET)), adminToken())).path("id").asLong();
    }

    private void deliver(String to, String messageId, String subject, String text) throws Exception {
        deliver(to, messageId, subject, text, "Marco Ruiz <marco@gulf-star.example>", "");
    }

    private void deliver(String to, String messageId, String subject, String text, String from, String headers) throws Exception {
        String raw = headers + "From: " + from + "\r\nTo: " + to + "\r\nSubject: " + subject + "\r\nMessage-ID: <" + messageId
                + ">\r\nDate: Thu, 17 Dec 2026 10:00:00 +0800\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n" + text + "\r\n";
        mail.getManagers().getUserManager().getUser(to)
                .deliver(new MimeMessage(null, new ByteArrayInputStream(raw.getBytes(StandardCharsets.UTF_8))));
    }

    private int count(String table) {
        Integer n = jdbc.queryForObject("select count(*) from " + table + " where tenant_id = ?", Integer.class, TENANT);
        return n == null ? 0 : n;
    }

    private Map<String, Object> lead() {
        return jdbc.queryForMap("select * from sales_lead where tenant_id = ? order by id desc limit 1", TENANT);
    }

    private static int num(Object v) {
        return ((Number) v).intValue();
    }

    // ---------------------------------------------------------------- 收信邮箱设置

    @Test
    void mailboxSettings_neverRevealPassword() throws Exception {
        String admin = adminToken();
        JsonNode wrong = fail(call(json(post(BASE + "/test"), body("info@corp.example", "wrong-pass-1")), admin));
        assertTrue(wrong.path("message").asText().contains("请检查专用密码"), wrong.toString());
        assertFalse(wrong.toString().contains("wrong-pass-1"));

        long id = ok(call(json(post(BASE), body("Info@corp.example", SECRET)), admin)).path("id").asLong();
        JsonNode list = ok(call(get(BASE), admin));
        assertEquals("info@corp.example", list.get(0).path("address").asText());
        assertTrue(list.get(0).path("passwordSet").asBoolean());
        assertFalse(list.toString().contains(SECRET));
        String enc = jdbc.queryForObject("select password_enc from lead_mailbox where id = ?", String.class, id);
        assertTrue(enc.startsWith("v2:") && !enc.contains(SECRET), "加密保存");
        assertEquals(0, jdbc.queryForObject("select count(*) from sys_log where content like ?", Integer.class, "%" + SECRET + "%"));
        assertEquals(1, jdbc.queryForObject("select count(*) from sys_log where operation = '添加收信邮箱' and content like '%info@corp.example%'", Integer.class));

        // 密码留空表示不改
        ok(call(json(put(BASE + "/" + id), body("info@corp.example", "")), admin));
        assertEquals(enc, jdbc.queryForObject("select password_enc from lead_mailbox where id = ?", String.class, id));
        assertTrue(fail(call(json(post(BASE), body("info@corp.example", SECRET)), admin)).path("message").asText().contains("已经添加过"));
    }

    @Test
    void mailboxSettings_rejectPrivateHostAndNeedPermission() throws Exception {
        String admin = adminToken();
        for (String host : List.of("192.168.1.10", "redis", "127.0.0.1")) {
            JsonNode r = fail(call(json(post(BASE), body("info@corp.example", SECRET).replace("localhost", host)), admin));
            assertTrue(r.path("message").asText().contains("服务器地址不正确"), r.toString());
        }
        assertEquals(0, count("lead_mailbox"));
        loginWithResources("it_lead_sales", MENU);
        assertEquals(403, perform(get(BASE), token("it_lead_sales", 0)).getStatus(), "没有「收信设置」权限");
        loginWithResources("it_lead_setter", MENU, RES_MAILBOX);
        assertEquals(200, perform(get(BASE), token("it_lead_setter", 0)).getStatus());
    }

    // ---------------------------------------------------------------- 收信

    @Test
    void receivesOnlyNewMail_withoutMarkingRead() throws Exception {
        deliver("info@corp.example", "old-1@x", "old", "history");
        addMailbox("info@corp.example");
        job.tick();
        assertEquals(0, count("sales_lead"), "启用前的邮件不收");

        deliver("info@corp.example", "new-1@x", "Need PLC", "We need 3RT2026-1AP00 x 3");
        job.tick();
        job.tick();
        assertEquals(1, count("sales_lead"));
        Map<String, Object> m = jdbc.queryForMap("select * from lead_message where tenant_id = ?", TENANT);
        assertEquals("Need PLC", m.get("subject"));
        assertEquals("We need 3RT2026-1AP00 x 3", m.get("body_text"));
        assertEquals("marco@gulf-star.example", m.get("sender_address"));
        assertFalse(String.valueOf(m.get("raw_file_key")).isEmpty(), "原始邮件已保存");
        assertEquals(LeadConstants.STATUS_RECOGNIZING, num(lead().get("status")));
        var inbox = mail.getManagers().getImapHostManager().getInbox(mail.getManagers().getUserManager().getUser("info@corp.example"));
        assertEquals(2, inbox.getMessages().size(), "不删除邮件");
        assertTrue(inbox.getMessages().stream().noneMatch(x -> x.getFlags().contains(Flags.Flag.SEEN)), "不改已读状态");
    }

    @Test
    void sameMailInTwoMailboxes_oneLead() throws Exception {
        addMailbox("info@corp.example");
        addMailbox("sales@corp.example");
        deliver("info@corp.example", "dup@x", "Hello", "Same mail");
        deliver("sales@corp.example", "dup@x", "Hello", "Same mail");
        job.tick();
        assertEquals(1, count("sales_lead"));
        String to = jdbc.queryForObject("select recipients from lead_message where tenant_id = ?", String.class, TENANT);
        assertEquals("info@corp.example,sales@corp.example", to);
    }

    @Test
    void failureIsCounted_andMissedMailIsFetchedAfterRecovery() throws Exception {
        long id = addMailbox("info@corp.example");
        mail.setUser("info@corp.example", "info@corp.example", "changed");
        deliver("info@corp.example", "during@x", "During outage", "Need a HMI");
        for (int i = 0; i < 3; i++) {
            job.tick();
        }
        JsonNode box = ok(call(get(BASE), adminToken())).get(0);
        assertTrue(box.path("abnormal").asBoolean(), box.toString());
        assertTrue(box.path("lastError").asText().contains("请检查专用密码"));
        assertEquals(0, count("sales_lead"));

        mail.setUser("info@corp.example", "info@corp.example", SECRET);
        ok(call(json(put(BASE + "/" + id), body("info@corp.example", SECRET)), adminToken()));
        job.tick();
        assertEquals(1, count("sales_lead"), "中断期间的邮件补收");
        assertFalse(ok(call(get(BASE), adminToken())).get(0).path("abnormal").asBoolean());
    }

    @Test
    void disabledMailboxStopsReceiving() throws Exception {
        long id = addMailbox("info@corp.example");
        ok(call(post(BASE + "/" + id + "/disable"), adminToken()));
        deliver("info@corp.example", "while-off@x", "x", "y");
        job.tick();
        ok(call(post(BASE + "/" + id + "/enable"), adminToken()));
        job.tick();
        assertEquals(0, count("sales_lead"), "停用期间到达的不补收");
        deliver("info@corp.example", "after-on@x", "x", "y");
        job.tick();
        assertEquals(1, count("sales_lead"));
    }

    // ---------------------------------------------------------------- 收件规则

    private static final String MIC = "Made-in-China.com <en_notification@made-in-china.com>";

    private List<String> senders() {
        return jdbc.queryForList("select sender_address from lead_message where tenant_id = ? order by id", String.class, TENANT);
    }

    @Test
    void publicMailbox_takesCustomersAndPlatformNotices_countsOtherPlatformMail() throws Exception {
        long id = addMailbox("info@corp.example");
        deliver("info@corp.example", "s1@x", "Need PLC", "hello");
        deliver("info@corp.example", "s2@x", "Big sale", "promo", "Alibaba <Promo@Service.alibaba.com>", "");
        deliver("info@corp.example", "s3@x", "Big sale 2", "promo", "Alibaba <promo@service.alibaba.com>", "");
        deliver("info@corp.example", "s4@x", "Inquiry", "unverified notice", MIC, "");
        job.tick();
        job.tick();
        assertEquals(List.of("marco@gulf-star.example", "en_notification@made-in-china.com"), senders());
        assertEquals(0, jdbc.queryForObject("select sender_verified from lead_message where tenant_id = ? order by id desc limit 1",
                Integer.class, TENANT), "通知地址没通过验证也收，按未验证处理");
        JsonNode skipped = ok(call(get(BASE + "/rules"), adminToken())).path("skipped");
        assertEquals(1, skipped.size(), skipped.toString());
        assertEquals("promo@service.alibaba.com", skipped.get(0).path("address").asText());
        assertEquals(LeadConstants.CHANNEL_ALIBABA, skipped.get(0).path("channel").asInt());
        assertEquals(2, skipped.get(0).path("count").asInt(), "没收的也推进位置，不重复计数");
        assertEquals(4L, jdbc.queryForObject("select last_uid from lead_mailbox where id = ?", Long.class, id));
    }

    @Test
    void personalMailbox_takesPlatformNoticesOnly_neverReadsOthers() throws Exception {
        long id = ok(call(json(post(BASE), body("sales@corp.example", SECRET, LeadConstants.SCOPE_RULES)), adminToken())).path("id").asLong();
        assertEquals(LeadConstants.SCOPE_RULES, ok(call(get(BASE), adminToken())).get(0).path("receiveScope").asInt());
        deliver("sales@corp.example", "m1@x", "Private", "dinner tonight", "Friend <friend@home.example>", "");
        deliver("sales@corp.example", "m2@x", "Inquiry", "Dear Lina", MIC, "");
        job.tick();
        assertEquals(List.of("en_notification@made-in-china.com"), senders());
        assertEquals(0, count("lead_skipped_sender"), "其他发件人不留记录");

        ok(call(json(put(BASE + "/" + id), body("sales@corp.example", "", LeadConstants.SCOPE_ALL)), adminToken()));
        deliver("sales@corp.example", "m3@x", "Need HMI", "hello");
        job.tick();
        assertEquals(List.of("en_notification@made-in-china.com", "marco@gulf-star.example"), senders(), "改了只影响之后到达的");
    }

    /** 用真实的收件箱核对：没收的邮件连正文都没有取过 */
    @Test
    void unwantedMailBodyIsNotFetched() throws Exception {
        deliver("sales@corp.example", "b1@x", "Private", "dinner tonight", "Friend <friend@home.example>", "");
        ByteArrayOutputStream wire = new ByteArrayOutputStream();
        PrintStream out = System.out;
        System.setOut(new PrintStream(wire, true, StandardCharsets.UTF_8));
        try {
            LocalMail.client(true).fetch("localhost", "sales@corp.example", SECRET, new ImapMailClient.Position(validity("sales@corp.example"), 0),
                    LocalDateTime.now(), 20, new ImapMailClient.MailHandler() {
                        @Override
                        public boolean wants(String senderAddress) {
                            assertEquals("friend@home.example", senderAddress);
                            return false;
                        }

                        @Override
                        public void accept(InboundMail m) {
                            throw new AssertionError("不该取这封");
                        }

                        @Override
                        public void done(long uidValidity, long uid) {
                            assertEquals(1L, uid);
                        }
                    });
        } finally {
            System.setOut(out);
        }
        String log = wire.toString(StandardCharsets.UTF_8);
        assertTrue(log.contains("ENVELOPE"), "确实记录了与服务器的往来");
        assertFalse(log.contains("BODY"), log);
        assertFalse(log.contains("dinner tonight"));
    }

    private long validity(String user) throws Exception {
        return mail.getManagers().getImapHostManager().getInbox(mail.getManagers().getUserManager().getUser(user)).getUidValidity();
    }

    @Test
    void platformRules_defaultsThenAddThenValidate() throws Exception {
        String admin = adminToken();
        addMailbox("info@corp.example");
        JsonNode rules = ok(call(get(BASE + "/rules"), admin));
        assertEquals(List.of("en_notification@made-in-china.com", "feedback@email.alibaba.com"), platformAddresses(rules),
                "没保存过的平台写入默认地址");
        assertEquals("made-in-china.com", rules.path("platforms").get(1).path("domain").asText());

        String notice = "Made-in-China <inquiry@news.made-in-china.com>";
        deliver("info@corp.example", "a1@x", "Inquiry", "first", notice, "");
        job.tick();
        assertEquals(0, count("sales_lead"));
        ok(call(json(post(BASE + "/platform-senders"), "{\"address\":\"Inquiry@news.made-in-china.com\"}"), admin));
        assertEquals("inquiry@news.made-in-china.com 已经有规则了，请在列表里修改",
                fail(call(json(post(BASE + "/platform-senders"), "{\"address\":\"inquiry@news.made-in-china.com\"}"), admin))
                        .path("message").asText());
        rules = ok(call(get(BASE + "/rules"), admin));
        assertTrue(platformAddresses(rules).contains("inquiry@news.made-in-china.com"));
        assertEquals(0, rules.path("skipped").size(), "加入后不再列出");
        job.tick();
        assertEquals(0, count("sales_lead"), "已经到达的不补收");
        deliver("info@corp.example", "a2@x", "Inquiry", "second", notice, "");
        job.tick();
        assertEquals(1, count("sales_lead"));

        assertEquals("notice@example.com 不是中国制造网的邮箱，地址须以 made-in-china.com 结尾",
                fail(createRule(admin, 1, "notice@example.com", LeadConstants.RULE_PLATFORM, ",\"platformChannel\":2")).path("message").asText());
        fail(createRule(admin, 1, "x@evilmade-in-china.com", LeadConstants.RULE_PLATFORM, ",\"platformChannel\":2"));
        fail(createRule(admin, 1, "a,b@made-in-china.com", LeadConstants.RULE_PLATFORM, ",\"platformChannel\":2"));
        fail(createRule(admin, 1, "a@made-in-china.com", LeadConstants.RULE_PLATFORM, ",\"platformChannel\":3"));
        fail(createRule(admin, 2, "made-in-china.com", LeadConstants.RULE_PLATFORM, ",\"platformChannel\":2"));
        assertEquals("阿里巴巴国际站的邮箱只能设为平台通知；不想收的通知不加平台通知规则即可",
                fail(createRule(admin, 2, "service.alibaba.com", LeadConstants.RULE_BLOCK, "")).path("message").asText());
        fail(createRule(admin, 1, "x@alibaba.com", LeadConstants.RULE_FIXED_SOURCE, ""));

        long alibaba = ruleId("feedback@email.alibaba.com");
        assertEquals("阿里巴巴国际站至少要留一个平台通知地址，否则收不到它的询盘",
                fail(call(post(BASE + "/rules/" + alibaba + "/disable"), admin)).path("message").asText());
        ok(call(post(BASE + "/rules/" + ruleId("en_notification@made-in-china.com") + "/disable"), admin));
        assertEquals(1, jdbc.queryForObject("select count(*) from sys_log where operation = '添加收件规则'", Integer.class),
                "没保存成的不写日志");
        assertEquals(1, jdbc.queryForObject("select count(*) from sys_log where operation = '停用收件规则'", Integer.class));
    }

    private static List<String> platformAddresses(JsonNode rules) {
        List<String> out = new java.util.ArrayList<>();
        rules.path("rules").forEach(r -> {
            if (r.path("action").asInt() == LeadConstants.RULE_PLATFORM) {
                out.add(r.path("matchValue").asText());
            }
        });
        return out.stream().sorted().toList();
    }

    private JsonNode createRule(String token, int matchType, String value, int action, String extra) throws Exception {
        return call(json(post(BASE + "/rules"), "{\"matchType\":" + matchType + ",\"matchValue\":\"" + value + "\",\"action\":"
                + action + extra + "}"), token);
    }

    private long ruleId(String value) {
        return jdbc.queryForObject("select id from lead_receive_rule where tenant_id = ? and match_value = ?", Long.class, TENANT, value);
    }

    @Test
    void rules_addressBeforeDomain_mostSpecificDomain_blockedNotRead() throws Exception {
        String admin = adminToken();
        addMailbox("info@corp.example");
        ok(createRule(admin, 2, "contoh-yard.example", LeadConstants.RULE_BLOCK, ",\"remark\":\"广告\""));
        ok(createRule(admin, 1, "RFQ@Contoh-Yard.example", LeadConstants.RULE_FIXED_SOURCE, ""));
        ok(createRule(admin, 2, "rfq.contoh-yard.example", LeadConstants.RULE_FIXED_SOURCE, ""));
        assertEquals("gmail.com 是公共邮箱，只能按完整地址配置",
                fail(createRule(admin, 2, "gmail.com", LeadConstants.RULE_BLOCK, "")).path("message").asText());
        ok(createRule(admin, 1, "spam@gmail.com", LeadConstants.RULE_BLOCK, ""));
        assertEquals("contoh-yard.example 已经有规则了，请在列表里修改",
                fail(createRule(admin, 2, "@contoh-yard.example", LeadConstants.RULE_FIXED_SOURCE, "")).path("message").asText());
        fail(createRule(admin, 1, "not-an-address", LeadConstants.RULE_BLOCK, ""));

        deliver("info@corp.example", "w1@x", "Promo", "buy", "Contoh <news@contoh-yard.example>", "");
        deliver("info@corp.example", "w2@x", "Inquiry", "see attachment", "Automation <rfq@contoh-yard.example>", "");
        deliver("info@corp.example", "w3@x", "RFQ", "see attachment", "RFQ <bot@rfq.contoh-yard.example>", "");
        deliver("info@corp.example", "w4@x", "Promo", "buy", "Contoh <news@contoh-yard.example>", "");
        job.tick();
        assertEquals(List.of("rfq@contoh-yard.example", "bot@rfq.contoh-yard.example"), senders());
        assertEquals(ruleId("rfq@contoh-yard.example"), jdbc.queryForObject(
                "select rule_id from lead_message where tenant_id = ? and sender_address = 'rfq@contoh-yard.example'", Long.class, TENANT));
        assertEquals(ruleId("rfq.contoh-yard.example"), jdbc.queryForObject(
                "select rule_id from lead_message where tenant_id = ? and sender_address = 'bot@rfq.contoh-yard.example'", Long.class, TENANT));
        assertFalse(String.valueOf(jdbc.queryForList("select body_text from lead_message where tenant_id = ?", String.class, TENANT))
                .contains("buy"), "不收的邮件不保存内容");
        assertEquals(0, count("lead_skipped_sender"), "不收规则挡掉的不记录发件人");
        JsonNode rules = ok(call(get(BASE + "/rules"), admin)).path("rules");
        for (JsonNode r : rules) {
            if (r.path("matchValue").asText().equals("contoh-yard.example")) {
                assertEquals(2, r.path("recentCount").asInt(), "近 7 天挡掉 2 封");
            }
            if (r.path("matchValue").asText().equals("rfq@contoh-yard.example")) {
                assertEquals(1, r.path("recentCount").asInt(), "近 7 天收到 1 封");
            }
        }
        assertEquals(4L, jdbc.queryForObject("select last_uid from lead_mailbox where tenant_id = ?", Long.class, TENANT));
    }

    @Test
    void companyMailNotReceived_unlessAddressRule_orSwitchedOff() throws Exception {
        String admin = adminToken();
        addMailbox("info@corp.example");
        assertTrue(ok(call(get(BASE + "/rules"), admin)).path("blockCompany").asBoolean(), "默认开");
        assertEquals("[\"corp.example\"]", ok(call(get(BASE + "/rules"), admin)).path("companyDomains").toString());
        ok(createRule(admin, 1, "forward@corp.example", LeadConstants.RULE_FIXED_SOURCE, ""));
        deliver("info@corp.example", "c1@x", "Re: quote", "cc to info", "Li <li@corp.example>", "");
        deliver("info@corp.example", "c2@x", "Fwd: inquiry", "customer inquiry", "Sales <forward@corp.example>", "");
        deliver("info@corp.example", "c3@x", "Re: quote", "cc", "Li <li@mail.corp.example>", "");
        job.tick();
        assertEquals(List.of("forward@corp.example"), senders(), "同事的邮件不收，地址规则例外");

        ok(call(json(put(BASE + "/rules/company"), "{\"block\":false}"), admin));
        assertFalse(ok(call(get(BASE + "/rules"), admin)).path("blockCompany").asBoolean());
        deliver("info@corp.example", "c4@x", "Re: quote", "cc", "Li <li@corp.example>", "");
        job.tick();
        assertEquals(List.of("forward@corp.example", "li@corp.example"), senders());
        assertEquals(1, jdbc.queryForObject("select count(*) from sys_log where operation = '修改本公司的邮件不收'", Integer.class));
    }

    @Test
    void rulesOnlyMailbox_takesFixedSourcesToo() throws Exception {
        String admin = adminToken();
        ok(call(json(post(BASE), body("sales@corp.example", SECRET, LeadConstants.SCOPE_RULES)), admin));
        ok(createRule(admin, 1, "rfq@contoh-yard.example", LeadConstants.RULE_FIXED_SOURCE, ""));
        deliver("sales@corp.example", "p1@x", "Inquiry", "see attachment", "Automation <rfq@contoh-yard.example>", "");
        deliver("sales@corp.example", "p2@x", "Hello", "hi", "Friend <friend@home.example>", "");
        job.tick();
        assertEquals(List.of("rfq@contoh-yard.example"), senders());
    }

    // ---------------------------------------------------------------- 固定询盘来源

    private long fixedSourceCustomer() {
        jdbc.update("insert into customer (tenant_id, customer_code, name, name_key, name_cn, country, owner_id, status, email_key) "
                + "values (?, 'ITL9', 'PT Contoh Galangan', 'ptcontohgalangan', '', 'Indonesia', ?, 1, '')", TENANT, LINA);
        return jdbc.queryForObject("select id from customer where tenant_id = ? and customer_code = 'ITL9'", Long.class, TENANT);
    }

    private void fixedSourceMail(String id) throws Exception {
        deliver("info@corp.example", id, "INQ/CG/2612/0042", "Kindly confirm receipt", "Automation <rfq@contoh-yard.example>", "");
        job.tick();
    }

    @Test
    void fixedSource_presetsReplaceRecognition() throws Exception {
        String admin = adminToken();
        jdbc.update("insert into user_basic (id, tenant_id, name, username, email, role_code, status) values (?, ?, '陈晨', 'it_lead_boss', '', '', 1)",
                BOSS, TENANT);
        long customer = fixedSourceCustomer();
        addMailbox("info@corp.example");
        int existing = Integer.parseInt(jdbc.queryForObject("select item_value from dict_item where item_code = ? and tenant_id = 0",
                String.class, LeadConstants.CHANNEL_CODE_EXISTING_CUSTOMER));
        ok(createRule(admin, 1, "rfq@contoh-yard.example", LeadConstants.RULE_FIXED_SOURCE,
                ",\"customerId\":" + customer + ",\"ownerId\":" + BOSS));
        fixedSourceMail("f1@x");
        aiResult(AiTaskStatus.COMPLETED, "{\"type\":\"other\",\"summary\":\"印尼船厂发来询价单，请报价\",\"fields\":{}}");
        Map<String, Object> l = lead();
        assertEquals(LeadConstants.TYPE_INQUIRY, num(l.get("lead_type")), "AI 判成其他也按新询盘");
        assertEquals(0, num(l.get("suggest_ignore")));
        assertEquals(LeadConstants.MATCH_EXISTING, num(l.get("match_type")));
        assertEquals(customer, ((Number) l.get("match_customer_id")).longValue());
        assertTrue(String.valueOf(l.get("match_detail")).contains(LeadConstants.BASIS_FIXED_SOURCE));
        assertEquals(BOSS, ((Number) l.get("owner_id")).longValue(), "预设负责人替代客户负责人");
        assertEquals(LeadConstants.ACTION_INQUIRY, num(l.get("suggest_action")));
        assertEquals(existing, num(l.get("channel")), "没预设渠道：对上已有客户算老客户询盘");
        assertEquals("印尼船厂发来询价单，请报价", l.get("summary"));

        jdbc.update("update user_basic set status = 0 where id = ?", BOSS);
        fixedSourceMail("f2@x");
        aiResult(AiTaskStatus.COMPLETED, "{\"type\":\"inquiry\",\"fields\":{}}");
        assertEquals(LINA, ((Number) lead().get("owner_id")).longValue(), "预设负责人已停用时按客户负责人");
        assertEquals("", lead().get("summary"), "AI 没返回总结时为空");
        JsonNode rule = ok(call(get(BASE + "/rules"), admin)).path("rules");
        boolean flagged = false;
        for (JsonNode r : rule) {
            flagged |= r.path("matchValue").asText().equals("rfq@contoh-yard.example") && r.path("ownerInvalid").asBoolean();
        }
        assertTrue(flagged, "规则列表提示负责人已停用");

        jdbc.update("update customer set deleted_at = now() where id = ?", customer);
        fixedSourceMail("f3@x");
        aiResult(AiTaskStatus.FAILED, null);
        Map<String, Object> l3 = lead();
        assertEquals(LeadConstants.TYPE_INQUIRY, num(l3.get("lead_type")), "识别失败也按新询盘");
        assertEquals(1, num(l3.get("recognize_failed")));
        assertEquals(LeadConstants.MATCH_NEW, num(l3.get("match_type")), "预设客户已删除时照常匹配");
    }

    @Test
    void fixedSource_disabledRule_recognizedAgainAsNormalMail() throws Exception {
        String admin = adminToken();
        long customer = fixedSourceCustomer();
        addMailbox("info@corp.example");
        ok(createRule(admin, 1, "rfq@contoh-yard.example", LeadConstants.RULE_FIXED_SOURCE, ",\"customerId\":" + customer));
        fixedSourceMail("d1@x");
        aiResult(AiTaskStatus.COMPLETED, "{\"type\":\"other\",\"fields\":{}}");
        assertEquals(LINA, ((Number) lead().get("owner_id")).longValue(), "只设客户时负责人取客户负责人");
        ok(call(post(BASE + "/rules/" + ruleId("rfq@contoh-yard.example") + "/disable"), admin));
        long leadId = ((Number) lead().get("id")).longValue();
        ok(call(post("/api/v1/crm/leads/" + leadId + "/recognize"), admin));
        aiResult(AiTaskStatus.COMPLETED, "{\"type\":\"other\",\"fields\":{}}");
        assertEquals(LeadConstants.TYPE_OTHER, num(lead().get("lead_type")), "规则停用后重新识别按普通邮件");
        assertEquals(1, num(lead().get("suggest_ignore")));
    }

    @Test
    void skippedPlatformMail_lastSevenDays() throws Exception {
        for (int days : List.of(0, 6, 7)) {
            jdbc.update("insert into lead_skipped_sender (tenant_id, sender_address, skip_date, mail_count, last_at) "
                    + "values (?, 'promo@made-in-china.com', curdate() - interval ? day, 2, now() - interval ? day)", TENANT, days, days);
        }
        JsonNode skipped = ok(call(get(BASE + "/rules"), adminToken())).path("skipped");
        assertEquals(1, skipped.size());
        assertEquals(4, skipped.get(0).path("count").asInt(), "今天和前 6 天");
    }

    // ---------------------------------------------------------------- 识别结果

    /** 回调在没有租户上下文的另一个线程里处理，租户取自任务 */
    private void aiResult(int status, String output) throws Exception {
        AiTaskDO t = new AiTaskDO();
        t.setId(((Number) lead().get("ai_task_id")).longValue());
        t.setSkillId(LeadConstants.SKILL_EXTRACT);
        t.setStatus(status);
        t.setOutput(output);
        Throwable[] error = {null};
        Thread thread = new Thread(() -> TenantContext.runAs(TENANT, () -> handler.handle(t)));
        thread.setUncaughtExceptionHandler((x, e) -> error[0] = e);
        thread.start();
        thread.join();
        assertEquals(null, error[0]);
    }

    private static String fact(String field, String value, String evidence) {
        return "\"" + field + "\":{\"value\":\"" + value + "\",\"evidence\":\"" + evidence + "\"}";
    }

    @Test
    void recognizedNewCustomer_andLateCallbackIgnored() throws Exception {
        addMailbox("info@corp.example");
        deliver("info@corp.example", "n1@x", "Need PLC", "Hi, we need 3RT2026-1AP00 x 3. Marco Ruiz");
        job.tick();
        aiResult(AiTaskStatus.COMPLETED, "{\"type\":\"inquiry\",\"fields\":{" + fact("contactName", "Marco Ruiz", "Marco Ruiz") + ","
                + fact("demand", "3RT2026-1AP00 x 3", "we need 3RT2026-1AP00 x 3") + "}}");
        Map<String, Object> l = lead();
        assertEquals(LeadConstants.STATUS_PENDING, num(l.get("status")));
        assertEquals(LeadConstants.CHANNEL_WEBSITE, num(l.get("channel")));
        assertEquals(LeadConstants.MATCH_NEW, num(l.get("match_type")));
        assertEquals(LeadConstants.ACTION_CUSTOMER_OPPORTUNITY_INQUIRY, num(l.get("suggest_action")));
        assertEquals(0, num(l.get("owner_id")), "发到公共邮箱的新客户没有负责人");
        // 重复回调不改变结果
        aiResult(AiTaskStatus.FAILED, null);
        assertEquals(0, num(lead().get("recognize_failed")));
    }

    @Test
    void platformNoticeGoesToAssignedSalesman() throws Exception {
        jdbc.update("update user_basic set nickname = 'lina', email = '' where id = ?", LINA);
        jdbc.update("insert into user_basic (id, tenant_id, name, username, email, role_code, status) "
                + "values (?, ?, '周明', 'it_lead_boss', 'boss@corp.example', '', 1)", BOSS, TENANT);
        addMailbox("info@corp.example");
        deliver("info@corp.example", "p1@x", "Inquiry", "Hi Lina Li, I want to know your company. Marco Ruiz",
                "Alibaba.com <feedback@email.alibaba.com>",
                "Authentication-Results: mx; dkim=pass header.d=alibaba.com\r\nCc: boss@corp.example\r\n");
        job.tick();
        aiResult(AiTaskStatus.COMPLETED, "{\"type\":\"inquiry\",\"fields\":{" + fact("contactName", "Marco Ruiz", "Marco Ruiz") + ","
                + fact("salutation", "Hi Lina Li", "Hi Lina Li") + "}}");
        Map<String, Object> l = lead();
        assertEquals(LeadConstants.CHANNEL_ALIBABA, num(l.get("channel")));
        assertEquals(LeadConstants.ACTION_CUSTOMER_OPPORTUNITY, num(l.get("suggest_action")), "没有具体需求不建询盘");
        assertEquals(LINA, ((Number) l.get("owner_id")).longValue(), "按称呼对上昵称，不是抄送的主管");
    }

    @Test
    void existingCustomerReply_suggestsNotifyOwner() throws Exception {
        jdbc.update("insert into customer (tenant_id, customer_code, name, name_key, name_cn, country, owner_id, status, email_key) "
                + "values (?, 'ITL1', 'Gulf Star Trading LLC', 'gulfstartrading', '', 'South Africa', ?, 1, 'marco@gulf-star.example')", TENANT, LINA);
        long customer = jdbc.queryForObject("select id from customer where tenant_id = ?", Long.class, TENANT);
        addMailbox("info@corp.example");
        deliver("info@corp.example", "r1@x", "Re: quotation", "Price is fine, thanks");
        job.tick();
        aiResult(AiTaskStatus.COMPLETED, "{\"type\":\"reply\",\"fields\":{}}");
        Map<String, Object> l = lead();
        assertEquals(LeadConstants.MATCH_EXISTING, num(l.get("match_type")));
        assertEquals(customer, ((Number) l.get("match_customer_id")).longValue());
        assertTrue(String.valueOf(l.get("match_detail")).contains("发件邮箱一致"));
        int existingChannel = Integer.parseInt(jdbc.queryForObject("select item_value from dict_item where item_code = ? "
                + "and tenant_id = 0", String.class, LeadConstants.CHANNEL_CODE_EXISTING_CUSTOMER));
        assertEquals(existingChannel, num(l.get("channel")), "老客户直接来信不算独立站");
        assertEquals(LeadConstants.ACTION_NOTIFY, num(l.get("suggest_action")));
        assertEquals(LINA, ((Number) l.get("owner_id")).longValue());

        jdbc.update("update user_basic set status = 0 where id = ?", LINA);
        deliver("info@corp.example", "r2@x", "Re: quotation", "Any news?");
        job.tick();
        aiResult(AiTaskStatus.COMPLETED, "{\"type\":\"reply\",\"fields\":{}}");
        assertEquals(0, num(lead().get("owner_id")), "负责人已停用时留空");
    }

    @Test
    void adIsSuggestedToIgnore_withoutNotification() throws Exception {
        addMailbox("info@corp.example");
        deliver("info@corp.example", "ad@x", "Best SEO service", "Buy now");
        job.tick();
        aiResult(AiTaskStatus.COMPLETED, "{\"type\":\"ad\",\"fields\":{}}");
        Map<String, Object> l = lead();
        assertEquals(1, num(l.get("suggest_ignore")));
        assertEquals(LeadConstants.ACTION_IGNORE, num(l.get("suggest_action")));
        assertEquals(LeadConstants.CHANNEL_UNKNOWN, num(l.get("channel")));
    }

    @Test
    void failedOrBrokenAiResult_stillPending() throws Exception {
        addMailbox("info@corp.example");
        deliver("info@corp.example", "f1@x", "Hello", "Need help");
        job.tick();
        aiResult(AiTaskStatus.COMPLETED, "not json");
        Map<String, Object> l = lead();
        assertEquals(LeadConstants.STATUS_PENDING, num(l.get("status")));
        assertEquals(1, num(l.get("recognize_failed")));
        assertEquals(LeadConstants.ACTION_NONE, num(l.get("suggest_action")));
        assertNotNull(l.get("match_detail"));
    }
}
