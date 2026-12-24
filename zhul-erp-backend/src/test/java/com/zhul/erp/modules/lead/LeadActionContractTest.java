package com.zhul.erp.modules.lead;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.framework.storage.FileStorageService;
import com.zhul.erp.framework.storage.StorageArea;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.aitask.dto.AiTaskVO;
import com.zhul.erp.modules.aitask.service.AiTaskService;
import com.zhul.erp.modules.lead.constants.LeadConstants;
import com.zhul.erp.modules.lead.repository.LeadMailboxMapper;
import com.zhul.erp.modules.lead.service.LeadMatcher;
import com.zhul.erp.modules.lead.service.LeadNotices;
import com.zhul.erp.modules.lead.service.LeadRecognitionService;
import com.zhul.erp.modules.lead.service.LeadTranslateResultHandler;
import com.zhul.erp.modules.aitask.constants.AiTaskStatus;
import com.zhul.erp.modules.aitask.entity.AiTaskDO;
import com.zhul.erp.modules.lead.support.BytesFile;
import com.zhul.erp.modules.lead.support.LeadAttachment;
import com.zhul.erp.modules.lead.support.MatchResult;
import com.zhul.erp.modules.masterdata.support.ContactKeys;
import com.zhul.erp.support.TenantContractSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** 线索的查看范围、匹配、确认建单与状态流转（spec crm/lead-intake、master-data/customer-pool） */
class LeadActionContractTest extends TenantContractSupport {

    private static final String BASE = "/api/v1/crm/leads";
    private static final int MENU = 100140;
    private static final int RES_ASSIGN = 110267;
    /** 测试登录人，见 IntegrationTestBase.TEST_ACCOUNT_ID */
    private static final long SELF = 99000002L;
    private static final long LINA = 99000071L;
    private static final long ZHANG = 99000072L;

    @Autowired private LeadMatcher matcher;
    @Autowired private FileStorageService storage;
    @Autowired private LeadRecognitionService recognition;
    @Autowired private LeadNotices leadNotices;
    @Autowired private LeadMailboxMapper mailboxes;
    @MockBean private AiTaskService aiTasks;
    @Autowired private LeadTranslateResultHandler translateHandler;

    private int seq;

    @BeforeEach
    void setUp() {
        cleanup();
        when(aiTasks.createAndSubmit(any(), any(), any())).thenAnswer(i -> {
            AiTaskVO vo = new AiTaskVO();
            vo.setId(890000L + ++seq);
            return vo;
        });
        user(LINA, "李娜", "it_lead_a");
        user(ZHANG, "张伟", "it_lead_b");
    }

    @AfterEach
    void tearDown() {
        cleanup();
    }

    private void user(long id, String name, String username) {
        jdbc.update("insert into user_basic (id, tenant_id, name, username, role_code, status) values (?, 0, ?, ?, '', 1)", id, name, username);
    }

    private void cleanup() {
        for (String t : List.of("sales_lead", "lead_message", "lead_mailbox", "followup_item", "customer_followup", "customer_inquiry_attachment",
                "customer_inquiry", "opportunity_stage_log", "opportunity", "customer_contact", "customer", "notification", "notification_receiver",
                "lead_receive_rule")) {
            jdbc.update("delete from " + t + " where tenant_id = 0");
        }
        jdbc.update("delete from user_basic where id in (?, ?)", LINA, ZHANG);
        jdbc.update("delete from ai_task where tenant_id = 0 and skill_id = ?", LeadConstants.SKILL_TRANSLATE);
    }

    // ---------------------------------------------------------------- 造数据

    private String assigner() {
        loginWithResources("it_lead_boss", MENU, RES_ASSIGN);
        return token("it_lead_boss", 0);
    }

    private String salesman() {
        loginWithResources("it_lead_sales", MENU);
        return token("it_lead_sales", 0);
    }

    private long lead(int match, Long customer, int action, long owner) {
        return lead(match, customer, action, owner, LeadConstants.STATUS_PENDING, 0, LeadConstants.TYPE_INQUIRY, null);
    }

    private long lead(int match, Long customer, int action, long owner, int status, int suggestIgnore, int type, String attachments) {
        String key = "it-" + ++seq + "-" + System.nanoTime();
        jdbc.update("insert into lead_message (tenant_id, mailbox_id, message_key, sender_address, sender_name, subject, recipients, body_text, "
                + "attachments, raw_storage, raw_file_key, received_at) values (0, 1, ?, 'marco@gulf-star.example', 'Marco Ruiz', 'Need PLC', '', "
                + "'We need 6ES7 972-0BA12-0XA0 x 3', ?, 'local', 'x', '2026-12-16 09:30:00')", key, attachments);
        long message = jdbc.queryForObject("select id from lead_message where message_key = ?", Long.class, key);
        jdbc.update("insert into sales_lead (tenant_id, message_id, status, suggest_ignore, channel, lead_type, match_type, match_customer_id, "
                        + "suggest_action, suggest_owner_id, owner_id, contact_name, received_at) values (0, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, 'Marco Ruiz', '2026-12-16 09:30:00')",
                message, status, suggestIgnore, type, match, customer, action, owner, owner);
        return jdbc.queryForObject("select id from sales_lead where message_id = ?", Long.class, message);
    }

    private long customer(String name, String country, String email, long owner, int inPool) {
        String code = "ITL" + ++seq;
        jdbc.update("insert into customer (tenant_id, customer_code, name, name_key, name_cn, country, contact_name, source_channel, owner_id, in_pool, status, contact_email, email_key) "
                + "values (0, ?, ?, lower(replace(?, ' ', '')), '', ?, 'Marco Ruiz', 1, ?, ?, 1, ?, ?)", code, name, name, country, owner, inPool, email, email);
        return jdbc.queryForObject("select id from customer where customer_code = ? and tenant_id = 0", Long.class, code);
    }

    private static String newCustomer(int action, long owner, String extra) {
        return "{\"action\":" + action + ",\"ownerId\":" + owner + ",\"contactName\":\"Marco Ruiz\"" + extra + "}";
    }

    private JsonNode confirm(long id, String body, String token) throws Exception {
        return call(json(post(BASE + "/" + id + "/confirm"), body), token);
    }

    private int count(String table) {
        Integer n = jdbc.queryForObject("select count(*) from " + table + " where tenant_id = 0", Integer.class);
        return n == null ? 0 : n;
    }

    private int status(long id) {
        return jdbc.queryForObject("select status from sales_lead where id = ?", Integer.class, id);
    }

    private int notices(String node) {
        Integer n = jdbc.queryForObject("select count(*) from notification where tenant_id = 0 and node_code = ?", Integer.class, node);
        return n == null ? 0 : n;
    }

    // ---------------------------------------------------------------- 查看范围

    @Test
    void salesmanSeesOwnOnly_assignerSeesAll() throws Exception {
        long mine = lead(LeadConstants.MATCH_NEW, null, 1, SELF);
        long others = lead(LeadConstants.MATCH_NEW, null, 1, LINA);
        lead(LeadConstants.MATCH_NEW, null, 1, 0);
        lead(LeadConstants.MATCH_UNKNOWN, null, 5, 0, LeadConstants.STATUS_PENDING, 1, LeadConstants.TYPE_AD, null);

        String sales = salesman();
        JsonNode page = ok(call(json(post(BASE + "/page"), "{}"), sales));
        assertEquals(1, page.path("total").asInt(), page.toString());
        assertEquals(mine, page.path("records").get(0).path("id").asLong());
        assertEquals(1, ok(call(get(BASE + "/pending-count"), sales)).path("total").asInt());
        assertEquals("线索不存在", fail(call(get(BASE + "/" + others), sales)).path("message").asText());
        assertEquals(403, perform(json(post(BASE + "/" + mine + "/assign"), "{\"ownerId\":" + LINA + "}"), sales).getStatus());
        assertEquals(403, perform(get(BASE + "/accuracy?from=2026-12-01&to=2026-12-31"), sales).getStatus());

        String boss = assigner();
        page = ok(call(json(post(BASE + "/page"), "{\"view\":2}"), boss));
        assertEquals(3, page.path("total").asInt());
        assertEquals(3, page.path("statusCounts").path("2").asInt());
        assertEquals(1, page.path("statusCounts").path("6").asInt(), "建议忽略单独计数");
        JsonNode pending = ok(call(get(BASE + "/pending-count"), boss));
        assertEquals(3, pending.path("total").asInt(), "建议忽略不占待处理数量");
        assertEquals(1, pending.path("unassigned").asInt());
        assertEquals(1, ok(call(get(BASE + "/pending-count?mine=true"), boss)).path("total").asInt());
        assertEquals(1, ok(call(json(post(BASE + "/page"), "{\"view\":6}"), boss)).path("total").asInt());
        assertEquals(1, ok(call(json(post(BASE + "/page"), "{\"unassigned\":true,\"view\":2}"), boss)).path("total").asInt());
        assertEquals(4, ok(call(json(post(BASE + "/page"), "{\"keyword\":\"Need PLC\"}"), boss)).path("total").asInt());
        assertEquals(0, ok(call(json(post(BASE + "/page"), "{\"receivedFrom\":\"2026-12-17\"}"), boss)).path("total").asInt());
    }

    @Test
    void leadOfOtherTenantInvisible() throws Exception {
        long id = lead(LeadConstants.MATCH_NEW, null, 1, LINA);
        loginAsAdmin("it_lead_boss");
        String other = token("it_lead_boss", 9931);
        assertEquals("线索不存在", fail(call(get(BASE + "/" + id), other)).path("message").asText());
        fail(confirm(id, newCustomer(1, LINA, ""), other));
        assertEquals(LeadConstants.STATUS_PENDING, status(id));
    }

    // ---------------------------------------------------------------- 匹配

    private MatchResult match(int channel, String sender, String contact, String company, String country, String email) {
        MatchResult[] out = new MatchResult[1];
        TenantContext.runAs(0, () -> out[0] = matcher.match(new LeadMatcher.Input(channel, sender, contact, company, country, email, "", "")));
        return out[0];
    }

    @Test
    void matchRules() {
        long gulf = customer("Gulf Star", "Angola", "buyer@gulf-star.example", LINA, 0);
        String platform = "notice@service.alibaba.com";
        MatchResult r = match(1, platform, "X", "", "", "buyer@gulf-star.example");
        assertEquals(LeadConstants.MATCH_EXISTING, r.type());
        assertEquals(List.of("邮件里的邮箱一致", "公司邮箱域名一致").get(0), r.candidates().get(0).basis().get(0));

        r = match(1, platform, "X", "Gulf Star", "Angola", "");
        assertEquals(LeadConstants.MATCH_EXISTING, r.type(), "公司名和国家都一致");
        assertEquals(gulf, r.customerId());
        assertEquals(LeadConstants.MATCH_SUSPECT, match(1, platform, "X", "Gulf Star", "", "").type(), "只有公司名");
        assertEquals(LeadConstants.MATCH_SUSPECT, match(1, platform, "X", "", "", "new@gulf-star.example").type(), "公司邮箱域名");
        assertEquals(LeadConstants.MATCH_SUSPECT, match(1, platform, "Marco Ruiz", "", "", "").type(), "同渠道同名");
        MatchResult none = match(2, platform, "Marco Ruiz", "", "", "");
        assertEquals(LeadConstants.MATCH_NEW, none.type(), "别的渠道同名不算");
        assertEquals(List.of("姓名"), none.checked(), "依据只写查过的项");

        customer("Gmail Man", "Peru", "a@gmail.com", LINA, 0);
        assertEquals(LeadConstants.MATCH_NEW, match(1, "b@gmail.com", "X", "", "", "").type(), "公共邮箱域名不比");
        customer("Gulf Star Two", "Angola", "buyer@gulf-star.example", LINA, 0);
        r = match(1, platform, "X", "", "", "buyer@gulf-star.example");
        assertEquals(LeadConstants.MATCH_SUSPECT, r.type(), "命中多个");
        assertEquals(2, r.candidates().size());

        customer("Delta Industrial", "Peru", "ops@delta.example", 0, 1);
        assertEquals(LeadConstants.MATCH_POOL, match(1, "ops@delta.example", "X", "", "", "").type());
    }

    @Test
    void matchByPhoneAndContacts_ownAddressesIgnored() {
        long gulf = customer("Gulf Star", "Angola", "", LINA, 0);
        jdbc.update("update customer set phone_key = ?, whatsapp_key = ? where id = ?", ContactKeys.phone("+244 900 111 222"),
                ContactKeys.phone("+244 900 333 444"), gulf);
        jdbc.update("insert into customer_contact (tenant_id, customer_id, name, email_key) values (0, ?, 'Ana', 'ana@other.example')", gulf);
        jdbc.update("insert into lead_mailbox (tenant_id, address, host) values (0, 'info@corp.example', 'imap.corp.example')");
        long own = customer("Own Address", "Peru", "lina@corp.example", LINA, 0);
        TenantContext.runAs(0, () -> {
            MatchResult r = matcher.match(new LeadMatcher.Input(3, "", "", "", "", "", "00244-900111222", ""));
            assertEquals(gulf, r.customerId());
            assertEquals(List.of("电话一致"), r.candidates().get(0).basis());
            r = matcher.match(new LeadMatcher.Input(3, "", "", "", "", "", "", "+244900333444"));
            assertEquals(List.of("WhatsApp 一致"), r.candidates().get(0).basis());
            r = matcher.match(new LeadMatcher.Input(3, "ana@other.example", "", "", "", "", "", ""));
            assertEquals(gulf, r.customerId(), "客户的其他联系人也算");
            r = matcher.match(new LeadMatcher.Input(3, "x@new.example", "", "", "", "lina@corp.example", "", ""));
            assertEquals(LeadConstants.MATCH_NEW, r.type(), "邮件里引用的我方地址不是客户，不应匹配到 " + own);
        });
    }

    @Test
    void rematch_showsMaskedCandidate() throws Exception {
        customer("Gulf Star", "Angola", "buyer@gulf-star.example", LINA, 0);
        long id = lead(LeadConstants.MATCH_NEW, null, 1, SELF);
        JsonNode m = ok(call(json(post(BASE + "/" + id + "/match"), "{\"email\":\"buyer@gulf-star.example\"}"), salesman()));
        assertEquals(LeadConstants.MATCH_EXISTING, m.path("type").asInt(), m.toString());
        assertEquals("李娜", m.path("candidates").get(0).path("ownerName").asText());
        assertEquals("b***@gulf-star.example", m.path("candidates").get(0).path("email").asText());
        assertEquals(LeadConstants.MATCH_NEW, jdbc.queryForObject("select match_type from sales_lead where id = ?", Integer.class, id), "只预览不保存");
    }

    @Test
    void listAndDetail_carryCountryCandidatesAndNames() throws Exception {
        jdbc.update("update user_basic set email = 'lina@corp.example' where id = ?", LINA);
        long zhangs = customer("Gulf Star", "Angola", "buyer@gulf-star.example", ZHANG, 0);
        long existing = lead(LeadConstants.MATCH_EXISTING, zhangs, 3, ZHANG);
        long suspect = lead(LeadConstants.MATCH_SUSPECT, null, 0, LINA);
        jdbc.update("update sales_lead set extracted = '{\"country\":{\"value\":\"Brazil\",\"evidence\":\"Brazil\"}}', "
                + "match_detail = ? where id = ?", "{\"type\":3,\"customerId\":null,\"candidates\":[{\"customerId\":" + zhangs
                + ",\"basis\":[\"同渠道有同名联系人\"]}],\"checked\":[\"姓名\"]}", suspect);
        jdbc.update("update lead_message set recipients = 'lina@corp.example,info@corp.example' where id = "
                + "(select message_id from sales_lead where id = ?)", suspect);
        String boss = assigner();
        for (JsonNode r : ok(call(json(post(BASE + "/page"), "{}"), boss)).path("records")) {
            boolean isExisting = r.path("id").asLong() == existing;
            assertEquals(isExisting ? "Angola" : "Brazil", r.path("country").asText(), "已有客户取档案，其余取邮件里识别的");
            assertEquals(isExisting ? 0 : 1, r.path("candidateCount").asInt());
        }
        JsonNode found = ok(call(json(post(BASE + "/page"), "{\"keyword\":\"Gulf Star\"}"), boss)).path("records");
        assertEquals(1, found.size(), "按客户档案里的名称也能搜到");
        assertEquals(existing, found.get(0).path("id").asLong());
        JsonNode d = ok(call(get(BASE + "/" + suspect), boss));
        assertEquals("李娜", d.path("recipients").get(0).asText());
        assertEquals("info@corp.example", d.path("recipients").get(1).asText());
        assertEquals("张伟", d.path("match").path("candidates").get(0).path("ownerName").asText());
        jdbc.update("update user_basic set status = 0 where id = ?", ZHANG);
        d = ok(call(get(BASE + "/" + suspect), boss));
        assertFalse(d.path("match").path("candidates").get(0).hasNonNull("ownerId"), "停用的负责人要另外指定");
    }

    @Test
    void mailboxStatus_visibleToAssignerOnly_readOnly() throws Exception {
        jdbc.update("insert into lead_mailbox (tenant_id, address, host, password_enc, status, fail_count, last_error) "
                + "values (0, 'sales@corp.example', 'imap.corp.example', 'x', 1, 3, '登录失败')");
        String url = "/api/v1/crm/lead-mailboxes";
        JsonNode box = ok(call(get(url), assigner())).get(0);
        assertTrue(box.path("abnormal").asBoolean());
        assertEquals(0, box.path("todayCount").asInt());
        assertEquals(403, perform(post(url + "/" + box.path("id").asLong() + "/disable"), assigner()).getStatus());
        assertEquals(403, perform(get(url), salesman()).getStatus());
    }

    // ---------------------------------------------------------------- 确认建单

    @Test
    void confirmNewCustomer_buildsAllWithCountryPending() throws Exception {
        FileStorageService.StoredFile f = storage.storeValidated(StorageArea.LEAD, 0, new BytesFile("rfq.pdf", "%PDF-1.4".getBytes()), "pdf");
        String files = write(List.of(new LeadAttachment("rfq.pdf", 8, f.storage(), f.fileKey(), false), new LeadAttachment("x.zip", 9, "", "", false),
                new LeadAttachment("正文图片1.png", 8, f.storage(), f.fileKey(), true)))
                // 之前收到的邮件没有 inline 字段
                .replace(",\"inline\":false", "");
        long id = lead(LeadConstants.MATCH_NEW, null, 1, LINA, LeadConstants.STATUS_PENDING, 0, LeadConstants.TYPE_INQUIRY, files);
        String boss = assigner();
        JsonNode d = ok(call(get(BASE + "/" + id), boss));
        assertTrue(d.path("attachments").get(0).path("viewable").asBoolean());
        assertFalse(d.path("attachments").get(1).path("viewable").asBoolean());
        assertFalse(d.path("attachments").get(0).path("inline").asBoolean());
        assertTrue(d.path("attachments").get(2).path("inline").asBoolean(), "标正文图片");
        assertFalse(d.toString().contains(f.fileKey()), "不返回存储路径");
        ok(call(get(BASE + "/" + id + "/attachments/0/link"), boss));
        fail(call(get(BASE + "/" + id + "/attachments/1/link"), boss));

        d = ok(confirm(id, newCustomer(1, LINA, ",\"email\":\"marco@gulf-star.example\",\"demand\":\"6ES7 972-0BA12-0XA0 x 3\""), boss));
        assertEquals(LeadConstants.STATUS_CREATED, d.path("status").asInt());
        assertTrue(ok(call(get(BASE + "/" + id), boss)).path("countryPending").asBoolean());
        assertTrue(d.path("opportunityCode").asText().startsWith("OPP"), d.toString());
        assertFalse(d.path("inquiryCode").asText().isEmpty());
        Map<String, Object> c = jdbc.queryForMap("select owner_id, country, source_channel from customer where tenant_id = 0");
        assertEquals(LINA, ((Number) c.get("owner_id")).longValue());
        assertEquals("", c.get("country"));
        Map<String, Object> o = jdbc.queryForMap("select owner_id, first_contact_date from opportunity where tenant_id = 0");
        assertEquals(LINA, ((Number) o.get("owner_id")).longValue());
        assertEquals("2026-12-16", String.valueOf(o.get("first_contact_date")));
        Map<String, Object> i = jdbc.queryForMap("select owner_id, raw_content, opportunity_id, source from customer_inquiry where tenant_id = 0");
        assertEquals(LINA, ((Number) i.get("owner_id")).longValue());
        assertTrue(String.valueOf(i.get("raw_content")).contains("6ES7 972-0BA12-0XA0"));
        assertNotEquals(null, i.get("opportunity_id"));
        assertEquals(2, count("customer_inquiry_attachment"), "支持的附件和正文图片带进询盘");
        Map<String, Object> l = jdbc.queryForMap("select action_changed, customer_changed, owner_changed, handled_by from sales_lead where id = ?", id);
        assertEquals(0, ((Number) l.get("action_changed")).intValue() + ((Number) l.get("customer_changed")).intValue()
                + ((Number) l.get("owner_changed")).intValue());
        assertEquals(SELF, ((Number) l.get("handled_by")).longValue());

        assertEquals("这条线索已由 IT 处理", fail(confirm(id, newCustomer(1, LINA, ""), boss)).path("message").asText());
        JsonNode rows = ok(call(get(BASE + "/accuracy?from=2020-01-01&to=2020-12-31"), boss));
        assertEquals(0, rows.get(0).path("total").asInt());
    }

    @Test
    void confirmWithoutDemand_noInquiry_andOwnerRequired() throws Exception {
        long id = lead(LeadConstants.MATCH_NEW, null, 2, 0);
        String boss = assigner();
        assertEquals("请先指定负责人", fail(confirm(id, newCustomer(2, 0, ""), boss)).path("message").asText());
        assertEquals("新客户请选择建客户和商机", fail(confirm(id, newCustomer(3, LINA, ""), boss)).path("message").asText());
        assertEquals(LeadConstants.STATUS_PENDING, status(id));
        ok(confirm(id, newCustomer(2, LINA, ""), boss));
        assertEquals(1, count("opportunity"));
        assertEquals(0, count("customer_inquiry"));
    }

    @Test
    void duplicateFoundAtConfirm_nothingCreated() throws Exception {
        long id = lead(LeadConstants.MATCH_NEW, null, 1, SELF);
        long existing = customer("Gulf Star", "Angola", "marco@gulf-star.example", ZHANG, 0);
        JsonNode r = fail(confirm(id, newCustomer(1, SELF, ",\"email\":\"marco@gulf-star.example\""), salesman()));
        assertEquals("CUSTOMER_DUPLICATE", r.path("data").path("errorCode").asText(), r.toString());
        assertTrue(r.path("message").asText().contains("张伟"));
        assertEquals(LeadConstants.STATUS_PENDING, status(id));
        assertEquals(0, count("opportunity"));

        // 改选这个客户：负责人自动是张伟，询盘归他
        ok(confirm(id, "{\"action\":3,\"customerId\":" + existing + "}", salesman()));
        assertEquals(ZHANG, jdbc.queryForObject("select owner_id from customer_inquiry where tenant_id = 0", Long.class));
        assertEquals(1, jdbc.queryForObject("select customer_changed from sales_lead where id = ?", Integer.class, id));
    }

    @Test
    void failureInTheMiddle_rollsBackEverything() throws Exception {
        long id = lead(LeadConstants.MATCH_NEW, null, 1, SELF);
        String sales = salesman();
        when(aiTasks.createAndSubmit(any(), any(), any())).thenThrow(new IllegalStateException("boom"));
        fail(confirm(id, newCustomer(1, SELF, ",\"customerName\":\"Gulf Star\""), sales));
        assertEquals(LeadConstants.STATUS_PENDING, status(id));
        assertEquals(0, count("customer") + count("opportunity") + count("customer_inquiry"));
    }

    @Test
    void concurrentConfirm_onlyOneSet() throws Exception {
        long id = lead(LeadConstants.MATCH_NEW, null, 1, SELF);
        String sales = salesman();
        CountDownLatch go = new CountDownLatch(1);
        AtomicInteger okCount = new AtomicInteger();
        Thread[] ts = new Thread[2];
        for (int i = 0; i < 2; i++) {
            ts[i] = new Thread(() -> {
                try {
                    go.await();
                    if (confirm(id, newCustomer(1, SELF, ""), sales).path("code").asInt() == 0) {
                        okCount.incrementAndGet();
                    }
                } catch (Exception e) {
                    throw new IllegalStateException(e);
                }
            });
            ts[i].start();
        }
        go.countDown();
        for (Thread t : ts) {
            t.join();
        }
        assertEquals(1, okCount.get());
        assertEquals(1, count("customer"));
        assertEquals(1, count("opportunity"));
        assertEquals(1, count("customer_inquiry"));
    }

    @Test
    void salesmanCannotChangeOwner() throws Exception {
        long id = lead(LeadConstants.MATCH_NEW, null, 1, SELF);
        assertEquals("没有分配线索的权限，不能更换负责人", fail(confirm(id, newCustomer(1, LINA, ""), salesman())).path("message").asText());
        assertEquals(0, count("customer"));
    }

    // ---------------------------------------------------------------- 公海

    @Test
    void poolCustomer_goesToChosenOwner() throws Exception {
        long c = customer("Delta Industrial", "Peru", "ops@delta.example", 0, 1);
        long id = lead(LeadConstants.MATCH_POOL, c, 3, 0);
        ok(confirm(id, "{\"action\":3,\"customerId\":" + c + ",\"ownerId\":" + LINA + "}", assigner()));
        Map<String, Object> row = jdbc.queryForMap("select owner_id, in_pool from customer where id = ?", c);
        assertEquals(LINA, ((Number) row.get("owner_id")).longValue());
        assertEquals(0, ((Number) row.get("in_pool")).intValue());
        assertEquals(LINA, jdbc.queryForObject("select owner_id from customer_inquiry where tenant_id = 0", Long.class));
    }

    @Test
    void poolCustomerClaimedBefore_mustConfirmAgain() throws Exception {
        long c = customer("Delta Industrial", "Peru", "ops@delta.example", ZHANG, 0);
        long id = lead(LeadConstants.MATCH_POOL, c, 3, 0);
        String boss = assigner();
        JsonNode r = fail(confirm(id, "{\"action\":3,\"customerId\":" + c + ",\"ownerId\":" + LINA + "}", boss));
        assertEquals("CUSTOMER_CLAIMED", r.path("data").path("errorCode").asText(), r.toString());
        assertTrue(r.path("message").asText().startsWith("该客户已被 张伟 认领"));
        assertEquals(0, count("customer_inquiry"));
        ok(confirm(id, "{\"action\":3,\"customerId\":" + c + ",\"ownerId\":" + ZHANG + "}", boss));
        assertEquals(ZHANG, jdbc.queryForObject("select owner_id from customer_inquiry where tenant_id = 0", Long.class));
    }

    // ---------------------------------------------------------------- 提醒、分配、忽略、恢复、重新识别

    @Test
    void notifyOwner_skipsSelf() throws Exception {
        long c = customer("Gulf Star", "Angola", "m@gulf-star.example", LINA, 0);
        long id = lead(LeadConstants.MATCH_EXISTING, c, 4, LINA);
        String boss = assigner();
        ok(confirm(id, "{\"action\":4,\"customerId\":" + c + "}", boss));
        assertEquals(LeadConstants.STATUS_NOTIFIED, status(id));
        assertEquals(1, notices("LEAD_CUSTOMER_MESSAGE"));
        assertEquals(0, count("customer_inquiry"));

        long own = customer("Own Co", "Angola", "o@own.example", SELF, 0);
        long mine = lead(LeadConstants.MATCH_EXISTING, own, 4, SELF);
        ok(confirm(mine, "{\"action\":4,\"customerId\":" + own + "}", salesman()));
        assertEquals(LeadConstants.STATUS_NOTIFIED, status(mine));
        assertEquals(1, notices("LEAD_CUSTOMER_MESSAGE"), "本人处理不再通知自己");
    }

    @Test
    void assignOnly_staysPendingAndNotifies() throws Exception {
        long id = lead(LeadConstants.MATCH_NEW, null, 1, 0);
        ok(call(json(post(BASE + "/" + id + "/assign"), "{\"ownerId\":" + ZHANG + "}"), assigner()));
        assertEquals(LeadConstants.STATUS_PENDING, status(id));
        assertEquals(ZHANG, jdbc.queryForObject("select owner_id from sales_lead where id = ?", Long.class, id));
        assertEquals(1, notices("LEAD_PENDING"));
        assertEquals(0, count("customer"));
    }

    @Test
    void ignoreRestoreAndIllegalMoves() throws Exception {
        long a = lead(LeadConstants.MATCH_UNKNOWN, null, 5, 0, LeadConstants.STATUS_PENDING, 1, LeadConstants.TYPE_AD, null);
        long b = lead(LeadConstants.MATCH_UNKNOWN, null, 5, 0, LeadConstants.STATUS_PENDING, 1, LeadConstants.TYPE_PLATFORM_NOTICE, null);
        long n = lead(LeadConstants.MATCH_NEW, null, 1, LINA);
        String boss = assigner();
        assertEquals("请选择忽略原因", fail(call(json(post(BASE + "/ignore"), "{\"ids\":[" + a + "," + n + "]}"), boss)).path("message").asText());
        assertEquals(LeadConstants.STATUS_PENDING, status(a), "整批不处理");
        assertEquals(2, ok(call(json(post(BASE + "/ignore"), "{\"ids\":[" + a + "," + b + "]}"), boss)).path("count").asInt());
        assertEquals(LeadConstants.IGNORE_AD, jdbc.queryForObject("select ignore_reason from sales_lead where id = ?", Integer.class, a));
        assertEquals(LeadConstants.IGNORE_PLATFORM_NOTICE, jdbc.queryForObject("select ignore_reason from sales_lead where id = ?", Integer.class, b));
        fail(call(json(post(BASE + "/ignore"), "{\"ids\":[" + a + "],\"reason\":1}"), boss));
        fail(call(post(BASE + "/" + a + "/recognize"), boss));

        ok(call(json(post(BASE + "/ignore/undo"), "{\"ids\":[" + b + "," + n + "]}"), boss));
        assertEquals(1, jdbc.queryForObject("select suggest_ignore from sales_lead where id = ? and status = 2", Integer.class, b), "撤销后回到建议忽略");
        assertEquals(0, jdbc.queryForObject("select suggest_ignore from sales_lead where id = ?", Integer.class, n), "没忽略过的不受影响");

        ok(call(post(BASE + "/" + a + "/restore"), boss));
        assertEquals(LeadConstants.STATUS_PENDING, status(a));
        assertEquals(0, jdbc.queryForObject("select suggest_ignore from sales_lead where id = ?", Integer.class, a));
        fail(call(post(BASE + "/" + a + "/restore"), boss));

        ok(call(json(post(BASE + "/ignore"), "{\"ids\":[" + n + "],\"reason\":5,\"note\":\" 同事在跟 \"}"), boss));
        assertEquals("同事在跟", ok(call(get(BASE + "/" + n), boss)).path("ignoreNote").asText());
        ok(call(post(BASE + "/" + n + "/restore"), boss));
        assertEquals("", ok(call(get(BASE + "/" + n), boss)).path("ignoreNote").asText());

        ok(call(post(BASE + "/" + n + "/recognize"), boss));
        assertEquals(LeadConstants.STATUS_RECOGNIZING, status(n));
        assertEquals("正在识别，请稍候", fail(call(post(BASE + "/" + n + "/recognize"), boss)).path("message").asText());
        assertEquals("这条线索正在识别，请稍候", fail(confirm(n, newCustomer(1, LINA, ""), boss)).path("message").asText());
        assertEquals(3, count("sales_lead"), "重新识别不重复生成线索");
    }

    // ---------------------------------------------------------------- 通知

    /** 与生产一致：识别结果在没有登录人的后台线程里处理（通知不发给操作人自己） */
    private void recognized(long id, String output) {
        SecurityContextHolder.clearContext();
        long task = 880_000_000L + id;
        jdbc.update("update sales_lead set status = 1, ai_task_id = ? where id = ?", task, id);
        TenantContext.runAs(0, () -> recognition.onResult(task, output));
    }

    private int todo(String token) throws Exception {
        return ok(call(get("/api/v1/notifications/count"), token)).path("todo").asInt();
    }

    @Test
    void unassignedGoesToAssigner_closesWhenAssigned_adIsSilent() throws Exception {
        loginAsAdmin("it_lead_boss");
        String boss = token("it_lead_boss", 0);
        ok(call(json(put("/api/v1/system/notification-receivers/LEAD_ASSIGNER"), write(Map.of("poBuyer", false, "userIds", List.of(SELF)))), boss));

        recognized(lead(LeadConstants.MATCH_UNKNOWN, null, 0, 0), "{\"type\":\"ad\",\"fields\":{}}");
        assertEquals(0, count("notification"), "广告不打扰");

        long id = lead(LeadConstants.MATCH_UNKNOWN, null, 0, 0);
        recognized(id, "{\"type\":\"inquiry\",\"fields\":{}}");
        assertEquals(1, notices("LEAD_UNASSIGNED"));
        assertEquals(1, todo(boss));
        ok(call(json(post(BASE + "/" + id + "/assign"), "{\"ownerId\":" + ZHANG + "}"), boss));
        assertEquals(0, todo(boss), "指定负责人后待分配自动变为已处理");
        assertEquals(ZHANG, jdbc.queryForObject("select recipient_id from notification where tenant_id = 0 and node_code = 'LEAD_PENDING'", Long.class));
    }

    @Test
    void pendingTodoClosesAfterHandled_mailboxErrorClosesAfterRecovery() throws Exception {
        String sales = salesman();
        long c = customer("Gulf Star", "Angola", "marco@gulf-star.example", SELF, 0);
        long id = lead(LeadConstants.MATCH_UNKNOWN, null, 0, 0);
        recognized(id, "{\"type\":\"reply\",\"fields\":{}}");
        assertEquals(c, jdbc.queryForObject("select match_customer_id from sales_lead where id = ?", Long.class, id));
        assertEquals(1, todo(sales));
        ok(call(json(post(BASE + "/ignore"), "{\"ids\":[" + id + "],\"reason\":3}"), sales));
        assertEquals(0, todo(sales));

        loginAsAdmin("it_lead_boss");
        String boss = token("it_lead_boss", 0);
        ok(call(json(put("/api/v1/system/notification-receivers/LEAD_ASSIGNER"), write(Map.of("poBuyer", false, "userIds", List.of(SELF)))), boss));
        jdbc.update("insert into lead_mailbox (tenant_id, address, host, password_enc, status, fail_count) values (0, 'sales@corp.example', 'imap.corp.example', 'x', 1, 3)");
        long box = jdbc.queryForObject("select id from lead_mailbox where tenant_id = 0", Long.class);
        SecurityContextHolder.clearContext();
        TenantContext.runAs(0, () -> leadNotices.mailboxError(mailboxes.selectById(box), "登录失败"));
        assertEquals(1, todo(boss));
        jdbc.update("update lead_mailbox set fail_count = 0 where id = ?", box);
        assertEquals(0, todo(boss), "恢复收信后自动变为已处理");
    }

    // ---------------------------------------------------------------- 第二期：看中文、原邮件、从线索加规则

    private long messageOf(long leadId) {
        return jdbc.queryForObject("select message_id from sales_lead where id = ?", Long.class, leadId);
    }

    private void translateTask(long leadId, int status, String error) {
        Long task = jdbc.queryForObject("select translate_task_id from lead_message where id = ?", Long.class, messageOf(leadId));
        jdbc.update("delete from ai_task where id = ?", task);
        jdbc.update("insert into ai_task (id, tenant_id, skill_id, status, error_message) values (?, 0, ?, ?, ?)",
                task, LeadConstants.SKILL_TRANSLATE, status, error);
    }

    /** 回调在没有租户上下文的另一个线程里处理，租户取自任务 */
    private void translated(long leadId, String output) throws Exception {
        AiTaskDO t = new AiTaskDO();
        t.setId(jdbc.queryForObject("select translate_task_id from lead_message where id = ?", Long.class, messageOf(leadId)));
        t.setSkillId(LeadConstants.SKILL_TRANSLATE);
        t.setStatus(AiTaskStatus.COMPLETED);
        t.setOutput(output);
        Throwable[] error = {null};
        Thread thread = new Thread(() -> TenantContext.runAs(0, () -> translateHandler.handle(t)));
        thread.setUncaughtExceptionHandler((x, e) -> error[0] = e);
        thread.start();
        thread.join();
        assertEquals(null, error[0]);
    }

    @Test
    void translate_onceThenSaved_retryAfterFailure_onlyVisibleLeads() throws Exception {
        String sales = salesman();
        long id = lead(LeadConstants.MATCH_NEW, null, 1, SELF);
        assertEquals(0, ok(call(get(BASE + "/" + id), sales)).path("translation").path("status").asInt());
        assertEquals(1, ok(call(post(BASE + "/" + id + "/translate"), sales)).path("status").asInt(), "翻译中");
        translateTask(id, AiTaskStatus.PROCESSING, "");
        assertEquals(1, ok(call(post(BASE + "/" + id + "/translate"), sales)).path("status").asInt());
        verify(aiTasks, times(1)).createAndSubmit(eq(LeadConstants.SKILL_TRANSLATE), any(), any());

        translated(id, "{\"subject\":\"需要 PLC\",\"body\":\"我们需要 6ES7 972-0BA12-0XA0 x 3\"}");
        JsonNode t = ok(call(get(BASE + "/" + id), sales)).path("translation");
        assertEquals(2, t.path("status").asInt());
        assertEquals("需要 PLC", t.path("subject").asText());
        assertEquals("我们需要 6ES7 972-0BA12-0XA0 x 3", t.path("body").asText());
        assertEquals(2, ok(call(post(BASE + "/" + id + "/translate"), assigner())).path("status").asInt(), "别人再看直接用译文");
        verify(aiTasks, times(1)).createAndSubmit(eq(LeadConstants.SKILL_TRANSLATE), any(), any());

        sales = salesman();
        long failed = lead(LeadConstants.MATCH_NEW, null, 1, SELF);
        ok(call(post(BASE + "/" + failed + "/translate"), sales));
        translateTask(failed, AiTaskStatus.FAILED, "AI 服务暂时不可用");
        t = ok(call(get(BASE + "/" + failed), sales)).path("translation");
        assertEquals(3, t.path("status").asInt());
        assertEquals("AI 服务暂时不可用", t.path("error").asText());
        assertEquals(1, ok(call(post(BASE + "/" + failed + "/translate"), sales)).path("status").asInt(), "失败后可以重试");
        verify(aiTasks, times(3)).createAndSubmit(eq(LeadConstants.SKILL_TRANSLATE), any(), any());

        long others = lead(LeadConstants.MATCH_NEW, null, 1, LINA);
        assertEquals("线索不存在", fail(call(post(BASE + "/" + others + "/translate"), sales)).path("message").asText());
    }

    // ---------------------------------------------------------------- 12-19 反馈：自动翻译、先判断内容、新商机与新询盘

    private int translateCalls() {
        return (int) org.mockito.Mockito.mockingDetails(aiTasks).getInvocations().stream()
                .filter(i -> i.getMethod().getName().equals("createAndSubmit") && LeadConstants.SKILL_TRANSLATE.equals(i.getArgument(0)))
                .count();
    }

    @Test
    void recognized_inquiryAndReplyTranslatedRightAway_othersAndChineseNot() throws Exception {
        recognized(lead(LeadConstants.MATCH_UNKNOWN, null, 0, 0), "{\"type\":\"inquiry\",\"content\":\"rfq\",\"fields\":{}}");
        assertEquals(1, translateCalls(), "询盘识别完就翻译");
        recognized(lead(LeadConstants.MATCH_UNKNOWN, null, 0, 0), "{\"type\":\"ad\",\"content\":\"none\",\"fields\":{}}");
        assertEquals(1, translateCalls(), "广告不自动翻译，要看时再点");

        long zh = lead(LeadConstants.MATCH_UNKNOWN, null, 0, 0);
        jdbc.update("update lead_message set body_text = '您好，我们需要 6ES7 972-0BA12-0XA0 三个' where id = ?", messageOf(zh));
        recognized(zh, "{\"type\":\"reply\",\"fields\":{}}");
        assertEquals(1, translateCalls(), "中文邮件不用翻译");

        long id = lead(LeadConstants.MATCH_UNKNOWN, null, 0, 0);
        recognized(id, "{\"type\":\"reply\",\"fields\":{}}");
        assertEquals(2, translateCalls());
        String sales = salesman();
        jdbc.update("update sales_lead set owner_id = ? where id = ?", SELF, id);
        translateTask(id, AiTaskStatus.PROCESSING, "");
        assertEquals(1, ok(call(get(BASE + "/" + id), sales)).path("translation").path("status").asInt(), "打开时已在翻译，不用再点");
        translated(id, "{\"subject\":\"需要 PLC\",\"body\":\"我们需要 6ES7 972-0BA12-0XA0 x 3\"}");
        assertEquals(2, ok(call(get(BASE + "/" + id), sales)).path("translation").path("status").asInt());

        // 重新识别：清掉旧译文，识别完重新翻译
        ok(call(post(BASE + "/" + id + "/recognize"), sales));
        assertEquals(0, ok(call(get(BASE + "/" + id), sales)).path("translation").path("status").asInt(), "旧译文已清掉");
        recognized(id, "{\"type\":\"reply\",\"fields\":{}}");
        assertEquals(3, translateCalls(), "重新识别后重新翻译");
    }

    @Test
    void existingCustomerLeftOnlyPhone_notifyOwnerNotInquiry() throws Exception {
        String sales = salesman();
        customer("Gulf Star", "Angola", "marco@gulf-star.example", SELF, 0);
        long phone = lead(LeadConstants.MATCH_UNKNOWN, null, 0, 0);
        // AI 把「请打电话」当成了需求，也以内容判断为准
        recognized(phone, "{\"type\":\"inquiry\",\"content\":\"contact_only\",\"fields\":{\"demand\":"
                + "{\"value\":\"We need 6ES7 972-0BA12-0XA0 x 3\",\"evidence\":\"We need 6ES7 972-0BA12-0XA0 x 3\"}}}");
        assertEquals(LeadConstants.ACTION_NOTIFY, jdbc.queryForObject("select suggest_action from sales_lead where id = ?", Integer.class, phone));
        assertEquals(LeadConstants.CONTENT_CONTACT_ONLY, jdbc.queryForObject("select content_kind from sales_lead where id = ?", Integer.class, phone));
        assertEquals(0, jdbc.queryForObject("select has_demand from sales_lead where id = ?", Integer.class, phone));

        long rfq = lead(LeadConstants.MATCH_UNKNOWN, null, 0, 0);
        recognized(rfq, "{\"type\":\"inquiry\",\"content\":\"rfq\",\"fields\":{}}");
        assertEquals(LeadConstants.ACTION_INQUIRY, jdbc.queryForObject("select suggest_action from sales_lead where id = ?", Integer.class, rfq),
                "需求写在附件里、没提取到需求的具体询价照样建询盘");

        JsonNode d = ok(call(get(BASE + "/" + phone), sales));
        assertEquals(LeadConstants.CONTENT_CONTACT_ONLY, d.path("contentKind").asInt());
        assertEquals(LeadConstants.KIND_INQUIRY, d.path("inquiryKind").asInt(), "老客户发来的是新询盘");
    }

    @Test
    void inquiryKind_newOpportunityVsNewInquiry_listAndFilter() throws Exception {
        String sales = salesman();
        long opp = lead(LeadConstants.MATCH_NEW, null, 1, SELF);
        long inq = lead(LeadConstants.MATCH_EXISTING, null, 3, SELF);
        long pool = lead(LeadConstants.MATCH_POOL, null, 3, SELF);
        long suspect = lead(LeadConstants.MATCH_SUSPECT, null, 0, SELF);
        long reply = lead(LeadConstants.MATCH_NEW, null, 2, SELF, LeadConstants.STATUS_PENDING, 0, LeadConstants.TYPE_REPLY, null);
        // 疑似重复由业务员选了老客户建询盘：按最终结果算新询盘
        long picked = lead(LeadConstants.MATCH_SUSPECT, null, 0, SELF, LeadConstants.STATUS_CREATED, 0, LeadConstants.TYPE_INQUIRY, null);
        jdbc.update("update sales_lead set final_action = 3 where id = ?", picked);

        Map<Long, JsonNode> rows = new java.util.HashMap<>();
        ok(call(json(post(BASE + "/page"), "{\"pageSize\":50}"), sales)).path("records").forEach(r -> rows.put(r.path("id").asLong(), r));
        assertEquals(LeadConstants.KIND_OPPORTUNITY, rows.get(opp).path("inquiryKind").asInt());
        assertEquals(LeadConstants.KIND_INQUIRY, rows.get(inq).path("inquiryKind").asInt());
        assertEquals(LeadConstants.KIND_INQUIRY, rows.get(pool).path("inquiryKind").asInt(), "公海客户也是新询盘");
        assertEquals(LeadConstants.KIND_PENDING, rows.get(suspect).path("inquiryKind").asInt());
        assertTrue(rows.get(reply).path("inquiryKind").isMissingNode() || rows.get(reply).path("inquiryKind").isNull(), "客户回复不分");
        assertEquals(LeadConstants.KIND_INQUIRY, rows.get(picked).path("inquiryKind").asInt());

        java.util.function.Function<Integer, java.util.Set<Long>> filter = kind -> {
            java.util.Set<Long> ids = new java.util.HashSet<>();
            try {
                ok(call(json(post(BASE + "/page"), "{\"pageSize\":50,\"inquiryKind\":" + kind + "}"), sales)).path("records").forEach(r -> ids.add(r.path("id").asLong()));
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
            return ids;
        };
        assertEquals(java.util.Set.of(opp), filter.apply(LeadConstants.KIND_OPPORTUNITY), "筛选与显示同一口径");
        assertEquals(java.util.Set.of(inq, pool, picked), filter.apply(LeadConstants.KIND_INQUIRY));
    }

    @Test
    void mailHtml_cleanedFromRawMail_plainTextHasNone() throws Exception {
        String raw = "From: Marco <marco@gulf-star.example>\r\nSubject: Need PLC\r\nMIME-Version: 1.0\r\n"
                + "Content-Type: multipart/related; boundary=\"B\"\r\n\r\n--B\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n"
                + "<html><head><style>body{background:url(https://track.example/a.png)}</style></head><body onload=\"x()\">"
                + "<script>alert(1)</script><table border=\"1\"><tr><td style=\"color:red;position:fixed;background:url(https://t.example/b)\">"
                + "6ES7 972-0BA12-0XA0</td></tr></table><img src=\"https://track.example/open.png\"><img src=\"cid:logo1\">"
                + "<form action=\"https://evil.example\"><input name=\"p\"></form><iframe src=\"https://evil.example\"></iframe>"
                + "<a href=\"javascript:alert(1)\">bad</a><a href=\"https://www.alibaba.com\" onclick=\"x()\">www.alibaba.com</a>"
                + "</body></html>\r\n--B\r\nContent-Type: image/png\r\nContent-ID: <logo1>\r\nContent-Transfer-Encoding: base64\r\n\r\n"
                + "iVBORw0KGgo=\r\n--B--\r\n";
        var f = storage.storeValidated(StorageArea.LEAD, 0, new BytesFile("mail.eml", raw.getBytes(java.nio.charset.StandardCharsets.UTF_8)), "eml");
        long id = lead(LeadConstants.MATCH_NEW, null, 1, SELF);
        jdbc.update("update lead_message set raw_storage = ?, raw_file_key = ? where id = ?", f.storage(), f.fileKey(), messageOf(id));
        JsonNode r = ok(call(get(BASE + "/" + id + "/mail-html"), salesman()));
        String html = r.path("html").asText();
        assertTrue(html.contains("6ES7 972-0BA12-0XA0") && html.contains("<table"), html);
        for (String bad : List.of("<script", "alert", "onload", "onclick", "<form", "<input", "<iframe", "javascript:", "url(", "position", "<style")) {
            assertFalse(html.contains(bad), bad + " 应去掉：" + html);
        }
        assertTrue(html.contains("data-src=\"https://track.example/open.png\""), "外部图片地址移到 data-src");
        assertFalse(html.contains(" src=\"https://track.example"), "外部图片不直接加载");
        assertTrue(html.contains("src=\"data:image/png;base64,iVBORw0KGgo=\""), "邮件自带图片直接显示");
        assertTrue(html.contains("rel=\"noopener noreferrer\""));
        assertEquals(1, r.path("externalImages").asInt());

        long plain = lead(LeadConstants.MATCH_NEW, null, 1, SELF);
        String text = "From: a@b.example\r\nSubject: hi\r\nContent-Type: text/plain\r\n\r\nhello\r\n";
        var g = storage.storeValidated(StorageArea.LEAD, 0, new BytesFile("mail.eml", text.getBytes(java.nio.charset.StandardCharsets.UTF_8)), "eml");
        jdbc.update("update lead_message set raw_storage = ?, raw_file_key = ? where id = ?", g.storage(), g.fileKey(), messageOf(plain));
        JsonNode p = ok(call(get(BASE + "/" + plain + "/mail-html"), salesman()));
        assertTrue(p.path("html").isMissingNode(), "只有纯文字时按文字显示");
        assertTrue(p.path("reason").isMissingNode());
        assertEquals("线索不存在", fail(call(get(BASE + "/" + lead(LeadConstants.MATCH_NEW, null, 1, LINA) + "/mail-html"), salesman()))
                .path("message").asText());
    }

    @Test
    void ruleFromLead_assignerCanAdd_salesmanCannot_detailShowsRule() throws Exception {
        long id = lead(LeadConstants.MATCH_NEW, null, 1, SELF);
        String sales = salesman();
        JsonNode d = ok(call(get(BASE + "/" + id), sales));
        assertFalse(d.path("canEditRule").asBoolean());
        assertTrue(d.path("senderRule").isMissingNode(), "没有规则时不返回");
        assertEquals("gulf-star.example", d.path("ruleDomain").asText(), "公司域名可以按域名加规则");
        String rule = "{\"matchType\":1,\"matchValue\":\"marco@gulf-star.example\",\"action\":2,\"sourceLeadId\":" + id + "}";
        assertEquals(403, perform(json(post("/api/v1/crm/lead-mailboxes/rules"), rule), sales).getStatus(), "业务员没有入口");

        String boss = assigner();
        assertTrue(ok(call(get(BASE + "/" + id), boss)).path("canEditRule").asBoolean());
        long ruleId = ok(call(json(post("/api/v1/crm/lead-mailboxes/rules"), rule), boss)).path("id").asLong();
        JsonNode sr = ok(call(get(BASE + "/" + id), boss)).path("senderRule");
        assertEquals(ruleId, sr.path("id").asLong());
        assertEquals(LeadConstants.RULE_BLOCK, sr.path("action").asInt());
        assertEquals(id, sr.path("sourceLeadId").asLong());
        assertEquals(403, perform(post("/api/v1/crm/lead-mailboxes/rules/" + ruleId + "/disable"), boss).getStatus(),
                "停用要「收信设置」权限");
        String fixed = "{\"matchType\":1,\"matchValue\":\"marco@gulf-star.example\",\"action\":1,\"ownerId\":" + LINA + "}";
        ok(call(json(put("/api/v1/crm/lead-mailboxes/rules/" + ruleId), fixed), boss));
        assertEquals(LeadConstants.RULE_FIXED_SOURCE, ok(call(get(BASE + "/" + id), boss)).path("senderRule").path("action").asInt());
    }
}
