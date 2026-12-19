package com.zhul.erp.modules.lead;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.aitask.dto.AiTaskVO;
import com.zhul.erp.modules.aitask.service.AiTaskService;
import com.zhul.erp.modules.lead.constants.LeadConstants;
import com.zhul.erp.modules.lead.service.LeadAutoProcessor;
import com.zhul.erp.modules.lead.service.LeadRecognitionService;
import com.zhul.erp.support.TenantContractSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** 线索自动处理：开关与门槛、四类处理、撤销与自动停用（openspec lead-auto-process） */
class LeadAutoContractTest extends TenantContractSupport {

    private static final String LEADS = "/api/v1/crm/leads";
    private static final String AUTO = "/api/v1/crm/lead-auto";
    private static final int MENU = 100140;
    private static final int RES_ASSIGN = 110267;
    private static final int RES_MAILBOX = 110268;
    private static final long SELF = 99000002L;
    private static final long LINA = 99000081L;
    private static final int IGNORE = 1;
    private static final int NOTIFY = 2;
    private static final int INQUIRY = 3;
    private static final int OPPORTUNITY = 4;
    private static final String FACTS = "{\"contactName\":{\"value\":\"Marco Ruiz\",\"evidence\":\"x\"},"
            + "\"email\":{\"value\":\"marco@gulf-star.example\",\"evidence\":\"x\"}}";

    @Autowired private LeadAutoProcessor processor;
    @Autowired private LeadRecognitionService recognition;
    @MockBean private AiTaskService aiTasks;

    private int seq;

    @BeforeEach
    void setUp() {
        cleanup();
        when(aiTasks.createAndSubmit(any(), any(), any())).thenAnswer(i -> {
            AiTaskVO vo = new AiTaskVO();
            vo.setId(895000L + ++seq);
            return vo;
        });
        jdbc.update("insert into user_basic (id, tenant_id, name, username, role_code, status) values (?, 0, '李娜', 'it_auto_a', '', 1)", LINA);
    }

    @AfterEach
    void tearDown() {
        cleanup();
    }

    private void cleanup() {
        for (String t : List.of("sales_lead", "lead_message", "followup_item", "customer_followup", "customer_inquiry_attachment", "customer_inquiry",
                "opportunity_stage_log", "opportunity", "customer_contact", "customer", "notification", "notification_receiver", "quotation", "quotation_item")) {
            jdbc.update("delete from " + t + " where tenant_id = 0");
        }
        jdbc.update("delete from sys_config where tenant_id = 0 and config_key like 'lead.auto.%'");
        jdbc.update("delete from user_basic where id = ?", LINA);
    }

    // ---------------------------------------------------------------- 造数据

    private String manager() {
        loginWithResources("it_auto_boss", MENU, RES_ASSIGN, RES_MAILBOX);
        return token("it_auto_boss", 0);
    }

    private String salesman() {
        loginWithResources("it_auto_sales", MENU);
        return token("it_auto_sales", 0);
    }

    private long lead(int type, int match, Long customer, int action, long owner) {
        String key = "auto-" + ++seq + "-" + System.nanoTime();
        jdbc.update("insert into lead_message (tenant_id, mailbox_id, message_key, sender_address, sender_name, sender_verified, subject, recipients, "
                + "body_text, raw_storage, raw_file_key, received_at) values (0, 1, ?, 'marco@gulf-star.example', 'Marco Ruiz', 1, 'Need PLC', '', "
                + "'Marco Ruiz, marco@gulf-star.example: We need 6ES7 972-0BA12-0XA0 x 3', 'local', 'x', '2026-12-16 09:30:00')", key);
        Long message = jdbc.queryForObject("select id from lead_message where message_key = ?", Long.class, key);
        jdbc.update("insert into sales_lead (tenant_id, message_id, status, channel, lead_type, content_kind, match_type, match_customer_id, suggest_action, "
                        + "suggest_owner_id, owner_id, contact_name, extracted, received_at) values (0, ?, 2, 1, ?, 1, ?, ?, ?, ?, ?, 'Marco Ruiz', ?, '2026-12-16 09:30:00')",
                message, type, match, customer, action, owner, owner, FACTS);
        return jdbc.queryForObject("select id from sales_lead where message_id = ?", Long.class, message);
    }

    private long inquiryLead(long customer, long owner) {
        return lead(LeadConstants.TYPE_INQUIRY, LeadConstants.MATCH_EXISTING, customer, LeadConstants.ACTION_INQUIRY, owner);
    }

    private long newLead(long owner) {
        return lead(LeadConstants.TYPE_INQUIRY, LeadConstants.MATCH_NEW, null, LeadConstants.ACTION_CUSTOMER_OPPORTUNITY_INQUIRY, owner);
    }

    private long customer(String name, long owner) {
        String code = "ITA" + ++seq;
        String email = "marco@gulf-star.example";
        jdbc.update("insert into customer (tenant_id, customer_code, name, name_key, name_cn, country, contact_name, source_channel, owner_id, in_pool, "
                + "status, contact_email, email_key) values (0, ?, ?, lower(replace(?, ' ', '')), '', 'Angola', 'Marco Ruiz', 1, ?, 0, 1, ?, ?)",
                code, name, name, owner, email, email);
        return jdbc.queryForObject("select id from customer where customer_code = ? and tenant_id = 0", Long.class, code);
    }

    private void open(int code, String token) throws Exception {
        ok(call(json(put(AUTO + "/" + code + "/unlimited"), "{\"on\":true}"), token));
        ok(call(json(put(AUTO + "/" + code + "/enabled"), "{\"on\":true}"), token));
    }

    /** 与生产一致：没有登录人的线程 */
    private void process(long id) throws Exception {
        Thread t = new Thread(() -> processor.process(0, id));
        t.start();
        t.join();
    }

    private JsonNode undo(long id, String token) throws Exception {
        return call(post(LEADS + "/" + id + "/auto-undo"), token);
    }

    private Map<String, Object> row(long id) {
        return jdbc.queryForMap("select * from sales_lead where id = ?", id);
    }

    private int status(long id) {
        return ((Number) row(id).get("status")).intValue();
    }

    private int live(String table) {
        return jdbc.queryForObject("select count(*) from " + table + " where tenant_id = 0 and deleted_at is null", Integer.class);
    }

    private int notices(String node) {
        return jdbc.queryForObject("select count(*) from notification where tenant_id = 0 and node_code = ?", Integer.class, node);
    }

    private JsonNode type(int code, String token) throws Exception {
        for (JsonNode n : ok(call(get(AUTO), token))) {
            if (n.path("code").asInt() == code) {
                return n;
            }
        }
        throw new AssertionError("没有类别 " + code);
    }

    /** 已手动处理的广告 */
    private void handledAds(int total, int changed) {
        for (int i = 0; i < total; i++) {
            long id = lead(LeadConstants.TYPE_AD, LeadConstants.MATCH_UNKNOWN, null, LeadConstants.ACTION_IGNORE, 0);
            jdbc.update("update sales_lead set status = 5, handled_at = now(), action_changed = ? where id = ?", i < changed ? 1 : 0, id);
        }
    }

    // ---------------------------------------------------------------- 开关与门槛

    @Test
    void thresholdAndPermission() throws Exception {
        String sales = salesman();
        assertFalse(type(IGNORE, sales).path("enabled").asBoolean(), "默认关闭，业务员能看");
        assertEquals(403, perform(json(put(AUTO + "/1/enabled"), "{\"on\":true}"), sales).getStatus());
        assertEquals(403, perform(json(put(AUTO + "/1/unlimited"), "{\"on\":true}"), sales).getStatus());

        String boss = manager();
        handledAds(29, 1);
        long other = lead(LeadConstants.TYPE_OTHER, LeadConstants.MATCH_UNKNOWN, null, LeadConstants.ACTION_IGNORE, 0);
        jdbc.update("update sales_lead set status = 5, handled_at = now() where id = ?", other);
        assertEquals(29, type(IGNORE, boss).path("total").asInt(), "类型「其他」不算");
        assertEquals("近 14 天只手动处理了 29 条，还差 1 条才能开启",
                fail(call(json(put(AUTO + "/1/enabled"), "{\"on\":true}"), boss)).path("message").asText());
        handledAds(1, 1);
        assertEquals("准确率 93.3%，达到 95% 才能开启",
                fail(call(json(put(AUTO + "/1/enabled"), "{\"on\":true}"), boss)).path("message").asText());
        handledAds(10, 0);
        ok(call(json(put(AUTO + "/1/enabled"), "{\"on\":true}"), boss));
        JsonNode t = type(IGNORE, boss);
        assertTrue(t.path("enabled").asBoolean());
        assertEquals("95.0", t.path("rate").asText());
        assertFalse(t.path("enabledAt").asText().isEmpty());
        ok(call(json(put(AUTO + "/1/enabled"), "{\"on\":false}"), boss));
        assertFalse(type(IGNORE, boss).path("enabled").asBoolean());
    }

    @Test
    void unlimited_opensAnytime_backToThresholdKeepsOpen() throws Exception {
        String boss = manager();
        open(INQUIRY, boss);
        assertTrue(type(INQUIRY, boss).path("enabled").asBoolean());
        ok(call(json(put(AUTO + "/3/unlimited"), "{\"on\":false}"), boss));
        assertTrue(type(INQUIRY, boss).path("enabled").asBoolean(), "改回门槛不关闭已开启的");
        ok(call(json(put(AUTO + "/3/enabled"), "{\"on\":false}"), boss));
        fail(call(json(put(AUTO + "/3/enabled"), "{\"on\":true}"), boss));
        fail(call(json(put(AUTO + "/9/enabled"), "{\"on\":true}"), boss));
    }

    // ---------------------------------------------------------------- 处理

    @Test
    void closedClass_staysPending() throws Exception {
        open(IGNORE, manager());
        long c = customer("Gulf Star", LINA);
        long id = inquiryLead(c, LINA);
        process(id);
        assertEquals(LeadConstants.STATUS_PENDING, status(id));
        assertEquals(0, live("customer_inquiry"));
    }

    @Test
    void ignore_thenUndoOrRestore() throws Exception {
        String boss = manager();
        open(IGNORE, boss);
        long a = lead(LeadConstants.TYPE_AD, LeadConstants.MATCH_UNKNOWN, null, LeadConstants.ACTION_IGNORE, 0);
        long b = lead(LeadConstants.TYPE_PLATFORM_NOTICE, LeadConstants.MATCH_UNKNOWN, null, LeadConstants.ACTION_IGNORE, 0);
        long other = lead(LeadConstants.TYPE_OTHER, LeadConstants.MATCH_UNKNOWN, null, LeadConstants.ACTION_IGNORE, 0);
        long fake = lead(LeadConstants.TYPE_AD, LeadConstants.MATCH_UNKNOWN, null, LeadConstants.ACTION_IGNORE, 0);
        jdbc.update("update lead_message set sender_verified = 0 where id = (select message_id from sales_lead where id = ?)", fake);
        for (long id : List.of(a, b, other, fake)) {
            process(id);
        }
        assertEquals(LeadConstants.STATUS_IGNORED, status(a));
        assertEquals(LeadConstants.STATUS_IGNORED, status(b));
        assertEquals(LeadConstants.STATUS_PENDING, status(other));
        assertEquals(LeadConstants.STATUS_PENDING, status(fake));
        assertEquals(0, jdbc.queryForObject("select count(*) from notification where tenant_id = 0", Integer.class));
        assertEquals(2, ok(call(json(post(LEADS + "/page"), "{\"auto\":true}"), boss)).path("total").asInt());
        assertEquals(2, ok(call(get(LEADS + "/pending-count"), boss)).path("auto").asInt());
        JsonNode d = ok(call(get(LEADS + "/" + a), boss));
        assertTrue(d.path("auto").asBoolean());
        assertFalse(d.hasNonNull("handledByName"));
        assertTrue(d.hasNonNull("undoUntil"));

        ok(call(json(post(LEADS + "/ignore/undo"), "{\"ids\":[" + a + "]}"), boss));
        assertEquals(LeadConstants.STATUS_IGNORED, status(a), "批量撤销忽略不动自动忽略的");
        ok(undo(a, boss));
        ok(call(post(LEADS + "/" + b + "/restore"), boss));
        for (long id : List.of(a, b)) {
            assertEquals(LeadConstants.STATUS_PENDING, status(id));
            assertTrue(row(id).get("auto_undone_at") != null, "恢复也算撤销");
            assertFalse(ok(call(get(LEADS + "/" + id), boss)).path("auto").asBoolean());
        }
        fail(undo(a, boss));
        assertEquals(2, type(IGNORE, boss).path("autoTotal").asInt());
        assertEquals(2, type(IGNORE, boss).path("autoUndone").asInt());
    }

    @Test
    void notifyOwner() throws Exception {
        String boss = manager();
        open(NOTIFY, boss);
        long c = customer("Gulf Star", LINA);
        long id = lead(LeadConstants.TYPE_REPLY, LeadConstants.MATCH_EXISTING, c, LeadConstants.ACTION_NOTIFY, LINA);
        process(id);
        assertEquals(LeadConstants.STATUS_NOTIFIED, status(id));
        assertEquals(1, notices("LEAD_CUSTOMER_MESSAGE"));
        assertEquals("", ok(undo(id, boss)).path("stopped").asText());
        assertEquals(LeadConstants.STATUS_PENDING, status(id));
    }

    @Test
    void inquiry_undoVoidsOnlyInquiry() throws Exception {
        String boss = manager();
        open(INQUIRY, boss);
        long c = customer("Gulf Star", LINA);
        long id = inquiryLead(c, LINA);
        process(id);
        Map<String, Object> l = row(id);
        assertEquals(LeadConstants.STATUS_CREATED, status(id), String.valueOf(l.get("auto_fail_reason")));
        assertEquals(0L, ((Number) l.get("handled_by")).longValue());
        assertEquals(INQUIRY, ((Number) l.get("auto_class")).intValue());
        assertEquals(LINA, jdbc.queryForObject("select owner_id from customer_inquiry where tenant_id = 0", Long.class));
        assertEquals(1, notices("LEAD_AUTO_INQUIRY"));
        assertEquals(LINA, jdbc.queryForObject("select recipient_id from notification where node_code = 'LEAD_AUTO_INQUIRY' and tenant_id = 0", Long.class));
        assertEquals(0, type(INQUIRY, boss).path("total").asInt(), "自动处理的不计入门槛统计");

        assertTrue(fail(undo(id, salesman())).path("message").asText().contains("线索不存在"), "别人的线索看不到，也不能撤销");
        boss = manager();
        ok(undo(id, boss));
        assertEquals(LeadConstants.STATUS_PENDING, status(id));
        assertNull(row(id).get("customer_inquiry_id"));
        assertEquals(0, live("customer_inquiry"));
        assertEquals(1, live("customer"));

        // 撤销后由人照常确认，不再标「自动」，也不计入门槛统计
        ok(call(json(post(LEADS + "/" + id + "/confirm"), "{\"action\":3,\"customerId\":" + c + "}"), boss));
        assertFalse(ok(call(get(LEADS + "/" + id), boss)).path("auto").asBoolean());
        assertEquals(0, type(INQUIRY, boss).path("total").asInt());
    }

    @Test
    void inquiry_afterSevenDaysOrQuoted_cannotUndo() throws Exception {
        String boss = manager();
        open(INQUIRY, boss);
        long id = inquiryLead(customer("Gulf Star", LINA), LINA);
        process(id);
        jdbc.update("update sales_lead set auto_processed_at = date_sub(now(), interval 8 day) where id = ?", id);
        assertEquals("已超过 7 天，不能撤销", fail(undo(id, boss)).path("message").asText());
        jdbc.update("update sales_lead set auto_processed_at = now() where id = ?", id);
        Long inquiry = jdbc.queryForObject("select customer_inquiry_id from sales_lead where id = ?", Long.class, id);
        jdbc.update("insert into quotation (tenant_id, quotation_no, customer_id, status) values (0, 'ITAQ1', 0, 1)");
        jdbc.update("insert into quotation_item (tenant_id, quotation_id, customer_inquiry_id) select 0, id, ? from quotation where quotation_no = 'ITAQ1'", inquiry);
        assertEquals("询盘已有报价，请在询盘里处理", ok(call(get(LEADS + "/" + id), boss)).path("undoBlocked").asText());
        assertEquals("询盘已有报价，请在询盘里处理", fail(undo(id, boss)).path("message").asText());
        assertEquals(LeadConstants.STATUS_CREATED, status(id));
        assertEquals(1, live("customer_inquiry"));
    }

    @Test
    void newCustomer_createsThreeAndUndoesThree() throws Exception {
        String boss = manager();
        open(OPPORTUNITY, boss);
        long id = newLead(LINA);
        process(id);
        assertEquals(LeadConstants.STATUS_CREATED, status(id), String.valueOf(row(id).get("auto_fail_reason")));
        assertEquals(List.of(1, 1, 1), List.of(live("customer"), live("opportunity"), live("customer_inquiry")));
        assertEquals(1, notices("LEAD_AUTO_OPPORTUNITY"));
        assertFalse(ok(call(get(LEADS + "/" + id), boss)).hasNonNull("undoBlocked"));
        ok(undo(id, boss));
        assertEquals(List.of(0, 0, 0), List.of(live("customer"), live("opportunity"), live("customer_inquiry")));
        assertEquals(LeadConstants.STATUS_PENDING, status(id));
    }

    @Test
    void newCustomerWithFollowup_cannotUndo() throws Exception {
        String boss = manager();
        open(OPPORTUNITY, boss);
        long id = newLead(LINA);
        jdbc.update("update sales_lead set suggest_action = 2 where id = ?", id);
        process(id);
        assertEquals(0, live("customer_inquiry"), "没有具体需求的不建询盘");
        jdbc.update("insert into customer_followup (tenant_id, record_type, customer_id, title) select 0, 1, customer_id, '打过电话' from sales_lead where id = ?", id);
        assertEquals("客户已有跟进记录，请在客户里处理", fail(undo(id, boss)).path("message").asText());
        assertEquals(1, live("customer"));
    }

    @Test
    void failure_rollsBackAndTellsWhy() throws Exception {
        String boss = manager();
        open(OPPORTUNITY, boss);
        customer("Gulf Star", LINA);
        long id = newLead(LINA);
        process(id);
        assertEquals(LeadConstants.STATUS_PENDING, status(id));
        assertEquals(1, live("customer"));
        assertEquals(0, live("opportunity"));
        assertEquals(0, notices("LEAD_AUTO_OPPORTUNITY"), "回滚后不发提醒");
        assertTrue(ok(call(get(LEADS + "/" + id), boss)).path("autoFailReason").asText().contains("客户已存在"));
        assertEquals(0, ((Number) row(id).get("auto_class")).intValue());
    }

    // ---------------------------------------------------------------- 识别后触发

    private void recognized(long id, String output) {
        SecurityContextHolder.clearContext();
        long task = 885_000_000L + id;
        jdbc.update("update sales_lead set status = 1, ai_task_id = ? where id = ?", task, id);
        TenantContext.runAs(0, () -> recognition.onResult(task, output));
    }

    private boolean becomes(long id, int status) throws Exception {
        for (int i = 0; i < 100 && status(id) != status; i++) {
            Thread.sleep(100);
        }
        return status(id) == status;
    }

    @Test
    void runsAfterFirstRecognition_notAfterRecognizeAgain() throws Exception {
        open(IGNORE, manager());
        long first = lead(LeadConstants.TYPE_AD, LeadConstants.MATCH_UNKNOWN, null, 0, 0);
        jdbc.update("update sales_lead set extracted = null where id = ?", first);
        long again = lead(LeadConstants.TYPE_AD, LeadConstants.MATCH_UNKNOWN, null, 0, 0);
        recognized(again, "{\"type\":\"ad\",\"fields\":{}}");
        recognized(first, "{\"type\":\"ad\",\"fields\":{}}");
        assertTrue(becomes(first, LeadConstants.STATUS_IGNORED));
        assertEquals(LeadConstants.STATUS_PENDING, status(again), "重新识别的由人处理");
    }

    // ---------------------------------------------------------------- 自动停用

    private long autoAd() {
        long id = lead(LeadConstants.TYPE_AD, LeadConstants.MATCH_UNKNOWN, null, LeadConstants.ACTION_IGNORE, 0);
        jdbc.update("update sales_lead set status = 5, auto_class = 1, handled_at = now() where id = ?", id);
        return id;
    }

    @Test
    void tooManyUndone_stopsAndNotifies_reopenCountsAfresh() throws Exception {
        ok(call(json(put("/api/v1/system/notification-receivers/LEAD_ASSIGNER"), write(Map.of("poBuyer", false, "userIds", List.of(LINA)))),
                adminToken()));
        String boss = manager();
        open(IGNORE, boss);
        long[] ids = new long[20];
        for (int i = 0; i < 20; i++) {
            ids[i] = autoAd();
        }
        jdbc.update("update sales_lead set auto_processed_at = date_add(now(), interval 1 second) where auto_class = 1 and tenant_id = 0");
        assertEquals("", ok(undo(ids[0], boss)).path("stopped").asText());
        assertEquals("", ok(undo(ids[1], boss)).path("stopped").asText(), "20 条撤销 2 条，正好 10%");
        assertEquals("忽略广告和平台通知", ok(undo(ids[2], boss)).path("stopped").asText());
        JsonNode t = type(IGNORE, boss);
        assertFalse(t.path("enabled").asBoolean());
        assertEquals(20, t.path("stopTotal").asInt());
        assertEquals(3, t.path("stopUndone").asInt());
        assertEquals("15.0", t.path("stopRate").asText());
        assertTrue(notices("LEAD_AUTO_STOPPED") >= 1);

        Thread.sleep(2100);
        ok(call(json(put(AUTO + "/1/enabled"), "{\"on\":true}"), boss));
        assertFalse(type(IGNORE, boss).hasNonNull("stoppedAt"));
        assertEquals("", ok(undo(ids[3], boss)).path("stopped").asText(), "重新打开后只算之后的");
        assertTrue(type(IGNORE, boss).path("enabled").asBoolean());
    }

    private String adminToken() {
        loginAsAdmin("it_auto_admin");
        return token("it_auto_admin", 0);
    }
}
