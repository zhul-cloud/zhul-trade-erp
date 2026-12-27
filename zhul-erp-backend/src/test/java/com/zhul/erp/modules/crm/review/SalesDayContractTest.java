package com.zhul.erp.modules.crm.review;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.common.constants.RedisKeyConstants;
import com.zhul.erp.common.utils.JwtUtils;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.aitask.dto.AiTaskCallbackRequest;
import com.zhul.erp.modules.aitask.service.AiOrchestratorClient;
import com.zhul.erp.modules.aitask.service.AiTaskService;
import com.zhul.erp.modules.crm.followup.support.FollowupSync;
import com.zhul.erp.modules.crm.review.service.FocusService;
import com.zhul.erp.modules.crm.review.service.ReviewJob;
import com.zhul.erp.modules.crm.review.service.ReviewSettingService;
import com.zhul.erp.support.IntegrationTestBase;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.test.context.TestSecurityContextHolder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** 业务员的一天：今天重点、凭据、聊完点评、明天想跟（openspec salesperson-day tasks 2–5）。数据均为虚构 */
@AutoConfigureMockMvc
class SalesDayContractTest extends IntegrationTestBase {

    private static final String BASE = "/api/v1/daily-reviews";
    private static final String CHATS = "/api/v1/chat-uploads";
    private static final String FOLLOW = "/api/v1/followups";
    /** SELF 是业务员（登录账号），HOST 是负责人 */
    private static final long SELF = 99000002L;
    private static final long HOST = 99000003L;
    private static final long C1 = 99100041L;
    private static final long C2 = 99100042L;
    private static final long C3 = 99100043L;
    private static final long C4 = 99100044L;
    private static final long C5 = 99100045L;
    private static final int MENU = 100141;
    private static final int RES_HOST = 110272;
    private static final int RES_SETTING = 110273;
    private static final int FOLLOW_MENU = 110226;
    private static final int RES_RECORD = 110227;
    private static final int RES_TEAM = 110228;
    private static final LocalDate TODAY = LocalDate.now();
    private static final LocalDateTime CUTOFF = TODAY.atTime(23, 59);

    @Autowired private MockMvc mvc;
    @Autowired private JwtUtils jwtUtils;
    @Autowired private StringRedisTemplate redis;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private ReviewJob job;
    @Autowired private FocusService focus;
    @Autowired private ReviewSettingService settings;
    @Autowired private FollowupSync sync;
    @Autowired private AiTaskService aiTasks;
    @MockBean private AiOrchestratorClient orchestrator;
    @Value("${zhul.ai-task.callback-token}") private String callbackToken;

    private String sales;
    private String host;

    @BeforeEach
    void setUp() {
        cleanup();
        seedAiConfig(0);
        loginWithResources("it_day", MENU, FOLLOW_MENU, RES_RECORD);
        jdbc.update("insert into account (id, tenant_id, user_id, username, admin_flag) values (?, 0, ?, 'it_day_host', 0)", HOST, HOST);
        jdbc.update("insert into user_basic (id, tenant_id, name, username, role_code) values (?, 0, '负责人', 'it_day_host', 'IT_HOST')", HOST);
        jdbc.update("insert into role (tenant_id, code, name, permission_scope, status) values (0, 'IT_HOST', '复盘测试', 1, 1)");
        for (int r : new int[]{MENU, RES_HOST, RES_SETTING, FOLLOW_MENU, RES_TEAM}) {
            jdbc.update("insert into role_resource (role_code, resource_id, resource_code) values ('IT_HOST', ?, '')", r);
        }
        sales = token("it_day");
        host = token("it_day_host");
        customer(C1, "Acme Automation");
        customer(C2, "Beta Control");
        customer(C3, "Core Trading");
        customer(C4, "Delta PLC");
        customer(C5, "Echo Motion");
        when(orchestrator.submit(any(), anyLong(), any(), any())).thenReturn(new CompletableFuture<>());
        jdbc.update("insert into daily_review_setting (tenant_id, cutoff_time, review_days) values (0, '23:59', '1,2,3,4,5,6,7')");
        jdbc.update("insert into daily_review_member (tenant_id, user_id, mode, joined_at, focus_on, focus_since) values (0, ?, 1, ?, 1, ?)",
                SELF, TODAY.minusDays(20).atStartOfDay(), TODAY.minusDays(20).atStartOfDay());
    }

    @AfterEach
    void tearDown() {
        cleanup();
        removeAiConfig(0);
    }

    private void cleanup() {
        jdbc.update("delete from notification where tenant_id = 0 and (node_code like 'REVIEW_%' or node_code like 'CHAT_%')");
        jdbc.update("delete from ai_task where tenant_id = 0 and skill_id in ('daily-review', 'chat-coach', 'chat-extract', 'followup-extract', 'followup-reply')");
        jdbc.update("delete from biz_attachment where tenant_id = 0 and owner_type = 'CHAT_UPLOAD'");
        for (String t : new String[]{"chat_review", "daily_review_plan", "daily_review_item", "daily_review", "daily_review_member",
                "daily_review_setting", "customer_chat_message", "customer_chat_upload", "customer_followup", "followup_item",
                "payment_receipt", "sales_order", "proforma_invoice_version", "proforma_invoice", "quotation", "customer_inquiry",
                "opportunity_stage_log", "opportunity", "customer_contact", "customer"}) {
            jdbc.update("delete from " + t + " where tenant_id = 0");
        }
        jdbc.update("delete from role_resource where role_code = 'IT_HOST'");
        jdbc.update("delete from role where code = 'IT_HOST'");
        jdbc.update("delete from user_basic where id = ?", HOST);
        jdbc.update("delete from account where id = ?", HOST);
    }

    // ---------------------------------------------------------------- 数据

    private void customer(long id, String name) {
        jdbc.update("insert into customer (id, tenant_id, customer_code, name, country, owner_id) values (?, 0, ?, ?, 'Oman', ?)",
                id, "CU" + id, name, SELF);
    }

    private void quote(long id, long customer, String usd, int daysAgo) {
        jdbc.update("insert into quotation (id, tenant_id, quotation_no, customer_id, owner_id, status, currency_code, total_amount,"
                + " exchange_rate, total_amount_cny, sent_at, current_version_no) values (?, 0, ?, ?, ?, 2, 'USD', ?, 7, ?, ?, 1)",
                id, "QT" + id, customer, SELF, new BigDecimal(usd), new BigDecimal(usd).multiply(BigDecimal.valueOf(7)),
                daysAgo == 0 ? LocalDateTime.now().withNano(0) : TODAY.minusDays(daysAgo).atTime(10, 0));
    }

    private void pi(long id, long customer, String usd, int daysAgo) {
        LocalDateTime at = daysAgo == 0 ? LocalDateTime.now().withNano(0) : TODAY.minusDays(daysAgo).atTime(10, 0);
        jdbc.update("insert into proforma_invoice (id, tenant_id, pi_no, customer_id, owner_id, status, receipt_status, currency_code,"
                + " total_amount, exchange_rate, total_amount_cny, sent_at, current_version_no) values (?, 0, ?, ?, ?, 2, 1, 'USD', ?, 7, ?, ?, 1)",
                id, "PI" + id, customer, SELF, new BigDecimal(usd), new BigDecimal(usd).multiply(BigDecimal.valueOf(7)), at);
        jdbc.update("insert into proforma_invoice_version (tenant_id, pi_id, version_no, sent_at, status) values (0, ?, 1, ?, 2)", id, at);
    }

    private void follow(long customer, int channel, String words, LocalDateTime at) {
        jdbc.update("insert into customer_followup (tenant_id, customer_id, operator_id, record_type, channel, customer_words, raw_content, create_time)"
                + " values (0, ?, ?, 1, ?, ?, '', ?)", customer, SELF, channel, words, at);
    }

    private long chat(long customer, LocalDate day, boolean mine) {
        jdbc.update("insert into customer_chat_upload (tenant_id, customer_id, uploader_id, status, saved_at, idempotency_key)"
                + " values (0, ?, ?, 3, ?, ?)", customer, SELF, LocalDateTime.now().withNano(0), UUID.randomUUID().toString());
        long up = count("select max(id) from customer_chat_upload");
        jdbc.update("insert into customer_chat_message (tenant_id, upload_id, customer_id, seq, direction, chat_date, content)"
                + " values (0, ?, ?, 1, 1, ?, 'Too expensive')", up, customer, day);
        if (mine) {
            jdbc.update("insert into customer_chat_message (tenant_id, upload_id, customer_id, seq, direction, chat_date, content)"
                    + " values (0, ?, ?, 2, 2, ?, 'OK, 10% off')", up, customer, day);
        }
        return up;
    }

    /** 已完成的点评，checks 里 PRICE 为给定结果 */
    private void coached(long upload, long customer, String result, int visible) {
        String quotes = "[{\"mine\":false,\"at\":\"\",\"text\":\"Too expensive\"}]";
        String point = "{\"key\":\"PRICE\",\"name\":\"守住价格\",\"text\":\"先问目标价\",\"better\":\"What is your target price?\",\"quotes\":" + quotes + "}";
        jdbc.update("insert into chat_review (tenant_id, upload_id, customer_id, uploader_id, status, visible, checks, good, fix, reply)"
                        + " values (0, ?, ?, ?, 2, ?, ?, ?, ?, 'Hi')", upload, customer, SELF, visible,
                "[{\"key\":\"PRICE\",\"name\":\"守住价格\",\"result\":\"" + result + "\",\"quotes\":" + quotes + "}]",
                "YES".equals(result) ? point : null, "NO".equals(result) ? point : null);
    }

    private long count(String sql, Object... args) {
        Long n = jdbc.queryForObject(sql, Long.class, args);
        return n == null ? 0 : n;
    }

    private void noLogin() {
        SecurityContextHolder.clearContext();
        TestSecurityContextHolder.clearContext();
        TenantContext.clear();
    }

    private void run(LocalDateTime at) {
        noLogin();
        job.run(at);
    }

    // ---------------------------------------------------------------- 请求

    private String token(String username) {
        String t = jwtUtils.generateToken(Map.of("tenantId", 0), username, 3600);
        redis.opsForValue().set(RedisKeyConstants.TOKEN_PREFIX + t, "1");
        return t;
    }

    private JsonNode call(String as, MockHttpServletRequestBuilder request) throws Exception {
        request.header("Authorization", "Bearer " + as);
        return objectMapper.readTree(mvc.perform(request).andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private static MockHttpServletRequestBuilder json(MockHttpServletRequestBuilder b, String body) {
        return b.contentType(MediaType.APPLICATION_JSON).content(body);
    }

    private static JsonNode ok(JsonNode res) {
        assertEquals(0, res.path("code").asInt(-1), res.toString());
        return res.path("data");
    }

    private static String error(JsonNode res) {
        assertNotEquals(0, res.path("code").asInt(0), res.toString());
        return res.path("message").asText();
    }

    private JsonNode day() throws Exception {
        JsonNode d = ok(call(sales, get(BASE + "/my-day")));
        assertTrue(d.path("on").asBoolean(), d.toString());
        return d.path("plans");
    }

    private static List<Long> customers(JsonNode plans) {
        List<Long> out = new ArrayList<>();
        plans.forEach(p -> out.add(p.path("customers").path(0).path("id").asLong()));
        return out;
    }

    private static JsonNode of(JsonNode plans, long customer) {
        for (JsonNode p : plans) {
            if (p.path("customers").path(0).path("id").asLong() == customer) {
                return p;
            }
        }
        throw new AssertionError("没有这位客户：" + plans);
    }

    private long review() {
        return count("select id from daily_review where owner_id = ? order by review_date desc limit 1", SELF);
    }

    private JsonNode detail(String as) throws Exception {
        return ok(call(as, get(BASE + "/" + review())));
    }

    private static JsonNode commitment(JsonNode detail, long customer) {
        for (JsonNode i : detail.path("items")) {
            JsonNode c = i.path("evidence").path("commitment");
            if (c.path("customerIds").path(0).asLong() == customer) {
                return c;
            }
        }
        throw new AssertionError("检查承诺里没有这位客户：" + detail.path("items"));
    }

    private JsonNode plan(int type, String customers) throws Exception {
        return call(host, json(post(BASE + "/" + review() + "/plans"),
                "{\"type\":" + type + ",\"content\":\"跟进\",\"customerIds\":[" + customers + "]}"));
    }

    private void callback(long task, String body) throws Exception {
        noLogin();
        assertEquals(200, mvc.perform(post("/api/v1/ai-tasks/" + task + "/callback").header("X-AI-Callback-Token", callbackToken)
                .contentType(MediaType.APPLICATION_JSON).content(body)).andReturn().getResponse().getStatus());
    }

    // ---------------------------------------------------------------- 开关（2.2）

    @Test
    void switchOnPerPerson() throws Exception {
        jdbc.update("delete from daily_review_member");
        jdbc.update("delete from daily_review_setting");
        String body = "{\"cutoffTime\":\"23:59\",\"reviewDays\":[1,2,3,4,5,6,7],\"quoteThreshold\":5000,\"quoteIdleDays\":2,\"piIdleDays\":2,"
                + "\"observeDays\":7%s,\"members\":[{\"userId\":" + SELF + ",\"mode\":1%s}]}";
        error(call(sales, json(put(BASE + "/setting"), String.format(body, "", ",\"focusOn\":true"))));
        ok(call(host, json(put(BASE + "/setting"), String.format(body, "", ""))));
        assertEquals(0, count("select focus_on from daily_review_member where user_id = ?", SELF), "默认关闭");
        assertEquals(1, ok(call(host, get(BASE + "/setting"))).path("chatReviewTo").asInt(), "默认只给负责人");
        assertFalse(ok(call(sales, get(BASE + "/my-day"))).path("on").asBoolean());

        ok(call(host, json(put(BASE + "/setting"), String.format(body, ",\"chatReviewTo\":2", ",\"focusOn\":true"))));
        assertEquals(1, count("select count(*) from daily_review_member where user_id = ? and focus_on = 1 and focus_since is not null", SELF));
        assertEquals(2, ok(call(host, get(BASE + "/setting"))).path("chatReviewTo").asInt());
        LocalDateTime since = jdbc.queryForObject("select focus_since from daily_review_member where user_id = ?", LocalDateTime.class, SELF);
        jdbc.update("update daily_review_member set focus_since = ?", since.minusDays(1));
        ok(call(host, json(put(BASE + "/setting"), String.format(body, ",\"chatReviewTo\":2", ",\"focusOn\":true"))));
        assertEquals(since.minusDays(1), jdbc.queryForObject("select focus_since from daily_review_member where user_id = ?", LocalDateTime.class, SELF),
                "没有改动开关时，打开时间不变");

        pi(9951, C1, "300", 6);
        assertEquals(1, day().size());
        ok(call(host, json(put(BASE + "/setting"), String.format(body, "", ",\"focusOn\":false"))));
        JsonNode off = ok(call(sales, get(BASE + "/my-day")));
        assertFalse(off.path("on").asBoolean());
        assertEquals(0, off.path("plans").size(), "关闭后不显示系统挑选");
    }

    // ---------------------------------------------------------------- 今天重点（4.x）

    @Test
    void picksThreeInOrder_skippingNurturing_onlyOncePerDay() throws Exception {
        quote(9941, C3, "9000", 6);
        quote(9942, C4, "20000", 6);
        pi(9951, C1, "300", 6);
        pi(9952, C2, "800", 6);
        pi(9953, C5, "99999", 6);
        jdbc.update("insert into followup_item (tenant_id, board, target_type, target_id, customer_id, owner_id, doc_no, stage_code, stage_group,"
                + " nurture_until) values (0, 2, 4, 9953, ?, ?, 'PI9953', 'S7', 3, ?)", C5, SELF, TODAY.plusDays(30));
        run(TODAY.atTime(7, 59));
        assertEquals(0, count("select count(*) from daily_review_plan"), "8:00 前不生成");
        run(TODAY.atTime(8, 0));
        run(TODAY.atTime(8, 5));
        assertEquals(3, count("select count(*) from daily_review_plan where kind = 3"), "一天只生成一次");
        JsonNode plans = day();
        assertEquals(List.of(C2, C1, C4), customers(plans), "先 PI 后报价，同类按金额；培育中的不挑");
        JsonNode f = plans.get(0).path("focus");
        assertEquals(2, f.path("source").asInt());
        assertEquals("PI9952", f.path("doc").path("no").asText());
        assertFalse(f.path("reason").asText().isEmpty(), "写明为什么是今天");
    }

    @Test
    void howToTalk_followsTheSopOfTheStage() throws Exception {
        pi(9951, C1, "3000", 6);
        quote(9952, C2, "8000", 6);
        TenantContext.runAs(0, () -> {
            sync.resync(C1, TODAY, false);
            sync.resync(C2, TODAY, false);
        });
        JsonNode plans = day();
        assertTrue(of(plans, C1).path("focus").path("how").asText().contains("付款"), plans.toString());
        assertTrue(of(plans, C2).path("focus").path("how").asText().contains("价值"), plans.toString());
    }

    @Test
    void doesNotPad_andNotOnRestDays() throws Exception {
        pi(9951, C1, "300", 6);
        jdbc.update("update daily_review_setting set review_days = ?", String.valueOf(TODAY.plusDays(1).getDayOfWeek().getValue()));
        assertEquals(0, day().size(), "休息日不生成");
        jdbc.update("update daily_review_setting set review_days = '1,2,3,4,5,6,7'");
        assertEquals(1, day().size(), "只有 1 位符合就 1 位");
    }

    @Test
    void openingEarlyAndConcurrently_generatesOnce() throws Exception {
        pi(9951, C1, "300", 6);
        pi(9952, C2, "800", 6);
        CountDownLatch go = new CountDownLatch(1);
        List<CompletableFuture<Boolean>> all = new ArrayList<>();
        for (int i = 0; i < 4; i++) {
            all.add(CompletableFuture.supplyAsync(() -> {
                boolean[] made = new boolean[1];
                TenantContext.runAs(0, () -> {
                    try {
                        go.await();
                    } catch (InterruptedException e) {
                        throw new IllegalStateException(e);
                    }
                    made[0] = focus.generate(focus.member(SELF), LocalDateTime.now().withNano(0), settings.params());
                });
                return made[0];
            }));
        }
        go.countDown();
        assertEquals(1, all.stream().filter(CompletableFuture::join).count(), "只有一次真的生成");
        assertEquals(2, count("select count(*) from daily_review_plan"));
    }

    @Test
    void hostPlansFirst_andLateCompletionMakesRoom() throws Exception {
        run(CUTOFF);
        jdbc.update("update daily_review set review_date = ?, period_end = ?, chat_until = ?", TODAY.minusDays(1),
                TODAY.minusDays(1).atTime(23, 59), TODAY.minusDays(1).atTime(23, 59));
        pi(9951, C1, "3000", 6);
        pi(9952, C2, "2000", 6);
        pi(9953, C3, "1000", 6);
        assertEquals(List.of(C1, C2, C3), customers(day()));
        chat(C1, TODAY, true);
        assertTrue(of(day(), C1).path("done").asBoolean());

        ok(plan(3, String.valueOf(C4)));
        ok(plan(3, String.valueOf(C5)));
        ok(call(host, post(BASE + "/" + review() + "/complete")));
        JsonNode plans = day();
        assertEquals(List.of(C4, C5), customers(plans).subList(0, 2), "负责人定的在前");
        assertTrue(customers(plans).contains(C1), "做完的保留");
        assertEquals(4, plans.size(), "没做完的不超过 3 位，做完的不移除");
        assertFalse(customers(plans).contains(C3), "从最后一位起让出");
        assertEquals(1, of(plans, C4).path("focus").path("source").asInt());
        assertEquals("负责人", of(plans, C4).path("assignedByName").asText());
    }

    @Test
    void overduePiAlreadyUrged_isNotPickedEveryDay() throws Exception {
        pi(9951, C1, "300", 6);
        jdbc.update("insert into followup_item (tenant_id, board, target_type, target_id, customer_id, owner_id, doc_no, stage_code, stage_group,"
                + " expected_pay_date) values (0, 2, 4, 9951, ?, ?, 'PI9951', 'S7', 3, ?)", C1, SELF, TODAY.minusDays(2));
        assertTrue(of(day(), C1).path("focus").path("overdue").asBoolean());
        jdbc.update("delete from daily_review_plan");
        jdbc.update("update daily_review_member set focus_date = null");
        follow(C1, 3, "周四付 30% 定金", TODAY.minusDays(1).atTime(15, 0));
        assertEquals(0, day().size(), "昨天刚催过");
    }

    // ---------------------------------------------------------------- 今天不联系（4.3）

    @Test
    void skipToday() throws Exception {
        pi(9951, C1, "300", 6);
        long id = of(day(), C1).path("id").asLong();
        String url = BASE + "/my-plans/" + id + "/skip";
        assertTrue(error(call(sales, json(put(url), "{\"reason\":1}"))).contains("日期"));
        assertTrue(error(call(sales, json(put(url), "{\"reason\":4}"))).contains("原因"));
        error(call(sales, json(put(url), "{\"reason\":9}")));
        assertTrue(error(call(host, json(put(url), "{\"reason\":3}"))).contains("不存在"), "只能操作自己的");
        ok(call(sales, json(put(url), "{\"reason\":1,\"until\":\"" + TODAY.plusDays(3) + "\"}")));
        JsonNode f = of(day(), C1).path("focus");
        assertEquals(1, f.path("skipReason").asInt());
        assertTrue(f.path("skipText").asText().startsWith("客户约了"), f.toString());

        run(CUTOFF);
        JsonNode c = commitment(detail(host), C1);
        assertEquals("UNDONE", c.path("result").asText());
        assertTrue(c.path("skipText").asText().startsWith("客户约了"));
        assertTrue(c.path("daily").asBoolean());
        JsonNode need = detail(host).path("items");
        for (JsonNode i : need) {
            if (i.path("evidence").has("commitment") && !i.path("evidence").path("commitment").isNull()) {
                assertFalse(i.path("need").asBoolean(), "系统挑的没做，不要求顺延");
            }
        }
        // 第二天（把今天的挪到昨天）：约定日期前不再挑
        jdbc.update("update daily_review_plan set plan_date = date_sub(plan_date, interval 1 day)");
        jdbc.update("update daily_review_member set focus_date = ?", TODAY.minusDays(1));
        assertEquals(0, day().size());
        jdbc.update("update daily_review_plan set skip_until = ?", TODAY);
        jdbc.update("update daily_review_member set focus_date = ?", TODAY.minusDays(1));
        assertEquals(1, day().size(), "到了约定日期可以再挑");
    }

    @Test
    void skipCanBeWithdrawn_butNotAfterDone() throws Exception {
        pi(9951, C1, "300", 6);
        String url = BASE + "/my-plans/" + of(day(), C1).path("id").asLong() + "/skip";
        ok(call(sales, json(put(url), "{\"reason\":3}")));
        ok(call(sales, delete(url)));
        assertTrue(none(of(day(), C1).path("focus").path("skipReason")));
        chat(C1, TODAY, true);
        assertTrue(of(day(), C1).path("done").asBoolean());
        assertTrue(error(call(sales, json(put(url), "{\"reason\":3}"))).contains("已经做了"));
    }

    // ---------------------------------------------------------------- 凭据（3.x）

    @Test
    void evidenceKinds() throws Exception {
        pi(9951, C1, "3000", 6);
        pi(9952, C2, "2000", 6);
        pi(9953, C3, "1000", 6);
        assertEquals(3, day().size());
        // 只有客户消息、旧聊天、口头记录都不算
        chat(C1, TODAY, false);
        chat(C2, TODAY.minusDays(6), true);
        follow(C3, 1, "", LocalDateTime.now().withNano(0));
        JsonNode plans = day();
        assertFalse(of(plans, C1).path("done").asBoolean());
        assertEquals(TODAY.minusDays(6).toString(), of(plans, C2).path("focus").path("oldChatDay").asText());
        assertTrue(of(plans, C3).path("focus").path("oral").asBoolean());

        long up = chat(C1, TODAY, true);
        quote(9943, C2, "100", 0);
        follow(C3, 6, "下周一定付款", LocalDateTime.now().withNano(0));
        plans = day();
        assertEquals(1, of(plans, C1).path("focus").path("evidenceType").asInt());
        assertEquals(3, of(plans, C3).path("focus").path("evidenceType").asInt());
        assertEquals("下周一定付款", of(plans, C3).path("basis").asText(), "显示客户原话");
        assertEquals(up, count("select evidence_id from daily_review_plan where customer_ids like ?", "%" + C1 + "%"));

        ok(call(sales, post(CHATS + "/" + up + "/revoke")));
        assertFalse(of(day(), C1).path("done").asBoolean(), "撤销上传后凭据不算");
    }

    @Test
    void idleDaysIgnoreOralRecords_butKeepOldRules() throws Exception {
        pi(9951, C1, "300", 4);
        follow(C1, 1, "", TODAY.minusDays(1).atTime(10, 0));
        run(CUTOFF);
        JsonNode item = null;
        for (JsonNode i : detail(host).path("items")) {
            item = i.path("customerId").asLong() == C1 && i.path("step").asInt() == 3 ? i : item;
        }
        assertTrue(item != null && item.path("evidence").path("text").asText().contains("1 次口头记录"), String.valueOf(item));

        jdbc.update("delete from daily_review_item");
        jdbc.update("delete from daily_review_plan");
        jdbc.update("delete from daily_review");
        // 打开以前的跟进按原规则
        jdbc.update("update daily_review_member set focus_since = ?", TODAY.atStartOfDay());
        run(CUTOFF);
        for (JsonNode i : detail(host).path("items")) {
            assertFalse(i.path("customerId").asLong() == C1 && i.path("need").asBoolean(), i.toString());
        }
    }

    @Test
    void customerWordsOnlyForTalks() throws Exception {
        String body = "{\"customerId\":" + C1 + ",\"channel\":%d,\"customerWords\":\"周四付\",\"rawContent\":\"x\",\"nextAction\":\"催款\",\"nextActionDate\":\""
                + TODAY.plusDays(2) + "\",\"idempotencyKey\":\"%s\"}";
        error(call(sales, json(post(FOLLOW + "/records"), String.format(body, 1, "w1"))));
        ok(call(sales, json(post(FOLLOW + "/records"), String.format(body, 6, "w2"))));
        assertEquals("周四付", jdbc.queryForObject("select customer_words from customer_followup where customer_id = ? and channel = 6", String.class, C1));
    }

    // ---------------------------------------------------------------- 单据自动记录、小额报价（4.4）

    @Test
    void documentRenewsDueReminder_onlyWhenDue() {
        quote(9941, C1, "9000", 2);
        TenantContext.runAs(0, () -> {
            sync.resync(C1, TODAY, false);
            jdbc.update("update followup_item set next_action = '等客户回复', next_action_date = ?, next_action_source = 2 where target_id = 9941", TODAY);
            sync.event(C1, 3, 9941L, "发送报价单 QT9941");
        });
        assertEquals(1, count("select count(*) from followup_item where target_id = 9941 and next_action_date > ? and next_action <> '等客户回复'", TODAY));
        TenantContext.runAs(0, () -> {
            jdbc.update("update followup_item set next_action = '周五再问', next_action_date = ?, next_action_source = 2 where target_id = 9941",
                    TODAY.plusDays(3));
            sync.event(C1, 3, 9941L, "客户到账");
        });
        assertEquals(1, count("select count(*) from followup_item where target_id = 9941 and next_action = '周五再问' and next_action_date = ?",
                TODAY.plusDays(3)), "没到期的不改");
        jdbc.update("update daily_review_member set focus_on = 0");
        TenantContext.runAs(0, () -> {
            jdbc.update("update followup_item set next_action = '今天问', next_action_date = ? where target_id = 9941", TODAY);
            sync.event(C1, 3, 9941L, "客户到账");
        });
        assertEquals(1, count("select count(*) from followup_item where target_id = 9941 and next_action = '今天问'"), "没打开的人不变");
    }

    @Test
    void smallQuoteRemindsOnDay3And14() {
        quote(9941, C1, "4999.99", 1);
        quote(9942, C2, "5000", 1);
        TenantContext.runAs(0, () -> {
            sync.resync(C1, TODAY, false);
            sync.resync(C2, TODAY, false);
        });
        assertEquals(1, count("select count(*) from followup_item where target_id = 9941 and next_action_date = ?", TODAY.plusDays(2)), "第 3 天");
        assertEquals(1, count("select count(*) from followup_item where target_id = 9942 and next_action_date = ?", TODAY), "达到门槛的仍是第 1 天");
    }

    // ---------------------------------------------------------------- 聊完点评（5.x）

    private long saveChat(String... items) throws Exception {
        ByteArrayOutputStream png = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(20, 300, BufferedImage.TYPE_INT_RGB), "png", png);
        long image = ok(call(sales, multipart("/api/v1/attachments").file(new MockMultipartFile("file", "s.png", "image/png", png.toByteArray()))
                .param("ownerType", "CHAT_UPLOAD"))).path("id").asLong();
        long id = ok(call(sales, json(post(CHATS), "{\"customerId\":" + C1 + ",\"channel\":1,\"imageIds\":[" + image + "],\"shotDate\":\"" + TODAY
                + "\",\"idempotencyKey\":\"" + UUID.randomUUID() + "\"}"))).path("id").asLong();
        callback(count("select ai_task_id from customer_chat_upload where id = ?", id),
                "{\"status\":\"success\",\"output\":{\"parts\":[{\"image\":1,\"isChat\":true,\"contact\":\"Acme Automation\",\"items\":["
                        + "{\"kind\":\"date\",\"text\":\"今天\"}," + String.join(",", items) + "]}]}}");
        JsonNode r = ok(call(sales, json(post(CHATS + "/" + id + "/save"), "{\"edits\":[]}")));
        assertTrue(r.path("coach").asBoolean(), r.toString());
        assertEquals(0, count("select count(*) from customer_chat_upload where id = ? and saved_at > ?", id, LocalDateTime.now()),
                "保存时间不能进位到下一秒，否则马上生成的复盘读不到这次聊天");
        return id;
    }

    private static String message(String from, String text) {
        return "{\"kind\":\"message\",\"from\":\"" + from + "\",\"time\":\"09:00\",\"type\":\"text\",\"text\":\"" + text + "\"}";
    }

    private long coachTask(long upload) {
        return count("select ai_task_id from chat_review where upload_id = ?", upload);
    }

    private JsonNode coach(long upload) throws Exception {
        return ok(call(sales, get(CHATS + "/" + upload + "/coach")));
    }

    private static final String OUTPUT = "{\"status\":\"success\",\"output\":{\"checks\":["
            + "{\"key\":\"PRICE\",\"result\":\"NO\",\"quotes\":[\"Too expensive\",\"OK, 10% off\"]},"
            + "{\"key\":\"NEED\",\"result\":\"YES\",\"quotes\":[\"编出来的原话\"]}],"
            + "\"good\":{\"key\":\"NEED\",\"text\":\"问了数量\"},"
            + "\"fix\":{\"key\":\"PRICE\",\"text\":\"客户嫌贵先问目标价\",\"better\":\"What is your target price?\"},"
            + "\"reply\":\"Could you share your target price? [warranty]\",\"replyCn\":\"请问目标价？[质保多久]\"}}";

    @Test
    void coachAfterSaving_verifiesQuotes_andHidesFromSalesByDefault() throws Exception {
        pi(9951, C1, "300", 6);
        day();
        long up = saveChat(message("customer", "Too expensive"), message("me", "OK, 10% off"));
        ArgumentCaptor<String> input = ArgumentCaptor.forClass(String.class);
        verify(orchestrator, timeout(5000)).submit(eq("chat-coach"), anyLong(), input.capture(), any());
        verify(orchestrator, timeout(5000)).submit(eq("followup-extract"), anyLong(), any(), any());
        JsonNode sent = objectMapper.readTree(input.getValue());
        assertEquals("OK, 10% off", sent.path("messages").get(1).path("text").asText());
        assertFalse(sent.path("onlyCustomer").asBoolean());

        JsonNode c = coach(up);
        assertEquals(1, c.path("status").asInt());
        assertTrue(c.path("extractTaskId").asLong() > 0);
        JsonNode mine = of(day(), C1);
        assertTrue(mine.path("done").asBoolean(), "没有确认，聊天也算凭据");
        assertEquals(up, mine.path("focus").path("coach").path("uploadId").asLong());
        assertFalse(mine.path("focus").path("coach").path("confirmed").asBoolean());

        callback(coachTask(up), OUTPUT);
        c = coach(up);
        assertEquals(2, c.path("status").asInt());
        assertTrue(c.path("reply").asText().contains("[warranty]"));
        assertFalse(c.path("visible").asBoolean());
        assertTrue(none(c.path("fix")) && none(c.path("good")), "只给负责人时接口不返回点评");
        assertTrue(error(call(sales, json(put(CHATS + "/" + up + "/coach/objection"), "{\"note\":\"不对\"}"))).contains("没有可以"));
        assertTrue(error(call(host, get(CHATS + "/" + up + "/coach"))).length() > 0, "别人打不开");

        ok(call(sales, json(post(FOLLOW + "/records"), "{\"customerId\":" + C1 + ",\"channel\":1,\"chatUploadId\":" + up
                + ",\"rawContent\":\"x\",\"nextAction\":\"再问\",\"nextActionDate\":\"" + TODAY.plusDays(2) + "\",\"idempotencyKey\":\"c1\"}")));
        assertTrue(coach(up).path("confirmed").asBoolean());

        run(CUTOFF);
        verify(orchestrator, timeout(5000)).submit(eq("daily-review"), anyLong(), input.capture(), any());
        assertFalse(input.getValue().contains("OK, 10% off"), "复盘不再把聊天交给 AI");
        JsonNode h = chatItem(detail(host));
        assertEquals("PRICE", h.path("evidence").path("chat").path("checks").get(0).path("key").asText());
        assertEquals(1, h.path("evidence").path("chat").path("checks").size(), "原话对不上的检查不显示");
        JsonNode s = detail(sales);
        assertTrue(s.path("chatsToHost").asBoolean());
        assertEquals(null, chatItem(s), "业务员的复盘接口也不返回点评");
    }

    /** 空字段接口不返回 */
    private static boolean none(JsonNode n) {
        return n.isNull() || n.isMissingNode();
    }

    private static JsonNode chatItem(JsonNode detail) {
        for (JsonNode i : detail.path("items")) {
            if (i.path("evidence").path("chat").isObject()) {
                return i;
            }
        }
        return null;
    }

    @Test
    void coachVisibleToSales_objection_andHostVerdict() throws Exception {
        jdbc.update("update daily_review_setting set chat_review_to = 2");
        long up = saveChat(message("customer", "Too expensive"), message("me", "OK, 10% off"));
        // 改设置只影响之后保存的
        jdbc.update("update daily_review_setting set chat_review_to = 1");
        callback(coachTask(up), OUTPUT);
        JsonNode c = coach(up);
        assertTrue(none(c.path("good")), "原话对不上，不显示");
        assertEquals("What is your target price?", c.path("fix").path("better").asText());
        assertEquals(2, c.path("fix").path("quotes").size());
        ok(call(sales, json(put(CHATS + "/" + up + "/coach/objection"), "{\"note\":\"客户电话里说过\"}")));
        assertEquals("客户电话里说过", coach(up).path("objection").asText());
        error(call(sales, json(put(CHATS + "/" + up + "/coach/objection"), "{\"note\":\"" + "长".repeat(201) + "\"}")));

        run(CUTOFF);
        JsonNode item = chatItem(detail(host));
        assertEquals("客户电话里说过", item.path("evidence").path("chat").path("objection").asText());
        ok(call(host, json(post(BASE + "/items/" + item.path("id").asLong() + "/decision"), "{\"decision\":\"WRONG\"}")));
        assertEquals("WRONG", coach(up).path("verdict").asText());
    }

    @Test
    void onlyCustomerMessages_noReview() throws Exception {
        jdbc.update("update daily_review_setting set chat_review_to = 2");
        long up = saveChat(message("customer", "Too expensive"));
        callback(coachTask(up), OUTPUT);
        JsonNode c = coach(up);
        assertTrue(none(c.path("fix")) && none(c.path("good")));
        assertFalse(c.path("reply").asText().isEmpty());
        assertTrue(none(c.path("lastMineDate")));
    }

    @Test
    void coachFailed_canRetry_andStaleCallbackIgnored() throws Exception {
        long up = saveChat(message("customer", "Too expensive"), message("me", "OK, 10% off"));
        long first = coachTask(up);
        callback(first, "{\"status\":\"failed\",\"error\":\"x\"}");
        assertEquals(3, coach(up).path("status").asInt());
        ok(call(sales, post(CHATS + "/" + up + "/coach/retry")));
        assertNotEquals(first, coachTask(up));
        assertEquals(1, coach(up).path("status").asInt());
        callback(coachTask(up), OUTPUT);
        assertEquals(2, coach(up).path("status").asInt());
        assertEquals(1, count("select count(*) from chat_review where upload_id = ?", up), "保存、重试都只有一行");
    }

    @Test
    void switchedOff_savingChatKeepsOldFlow() throws Exception {
        jdbc.update("update daily_review_member set focus_on = 0");
        long up = chat(C1, TODAY, true);
        assertTrue(error(call(sales, get(CHATS + "/" + up + "/coach"))).contains("不存在"));
        run(CUTOFF);
        assertFalse(detail(host).path("focus").asBoolean());
        assertEquals(0, detail(host).path("talks").size());
    }

    // ---------------------------------------------------------------- 最该谈（5.3）

    @Test
    void talks_orderAndLimit_andWrongReviewExcluded() throws Exception {
        pi(9951, C1, "3000", 6);
        pi(9952, C2, "2000", 6);
        day();
        follow(C2, 1, "", LocalDateTime.now().withNano(0));
        coached(chat(C3, TODAY, true), C3, "NO", 0);
        coached(chat(C4, TODAY, true), C4, "NO", 0);
        run(CUTOFF);
        JsonNode talks = detail(host).path("talks");
        assertEquals(2, talks.size(), talks.toString());
        assertEquals("CHECK", talks.get(0).path("kind").asText());
        assertEquals("守住价格：2 位客户没做到", talks.get(0).path("text").asText());
        assertEquals(2, talks.get(0).path("quotes").size());
        assertEquals("ORAL", talks.get(1).path("kind").asText());
        JsonNode mine = detail(sales).path("talks");
        assertEquals("ORAL", mine.get(0).path("kind").asText(), "只给负责人时，业务员看不到来自点评的");
        jdbc.update("update daily_review_setting set chat_review_to = 2");
        assertEquals("ORAL", detail(sales).path("talks").get(0).path("kind").asText(), "之后才开放的，以前的仍不给看");
        assertTrue(detail(sales).path("chatsToHost").asBoolean());

        ok(call(host, json(post(BASE + "/items/" + chatItem(detail(host)).path("id").asLong() + "/decision"), "{\"decision\":\"WRONG\"}")));
        assertEquals("ORAL", detail(host).path("talks").get(0).path("kind").asText(), "判断不对的不计");
        assertEquals("PI", detail(host).path("talks").get(1).path("kind").asText());
    }

    @Test
    void talks_planUndoneTwoDaysComesFirst() throws Exception {
        jdbc.update("insert into daily_review_plan (tenant_id, review_id, kind, source, executor_id, assigned_by, type, content, customer_ids, plan_date,"
                + " status, effective_at, day_no) values (0, 1, 1, 1, ?, ?, 3, '催定金', ?, ?, 2, ?, 2)", SELF, HOST, "[" + C1 + "]", TODAY, TODAY.atStartOfDay());
        run(CUTOFF);
        JsonNode talks = detail(host).path("talks");
        assertEquals("PLAN", talks.get(0).path("kind").asText());
        assertEquals("连续 2 天没做：催定金", talks.get(0).path("text").asText());
    }

    // ---------------------------------------------------------------- 明天想跟（4.3）

    @Test
    void wishes() throws Exception {
        // 每分钟的定时任务也在跑：先占住今天，等日期改到昨天再放开，免得它在中间生成
        jdbc.update("update daily_review_member set focus_date = ? where user_id = ?", TODAY, SELF);
        run(CUTOFF);
        String url = BASE + "/" + review() + "/wishes";
        assertTrue(detail(sales).path("canWish").asBoolean());
        assertFalse(detail(host).path("canWish").asBoolean());
        String four = "{\"items\":[{\"customerId\":" + C1 + "},{\"customerId\":" + C2 + "},{\"customerId\":" + C3 + "},{\"customerId\":" + C4 + "}]}";
        assertTrue(error(call(sales, json(put(url), four))).contains("3"));
        error(call(host, json(put(url), "{\"items\":[]}")));
        ok(call(sales, json(put(url), "{\"items\":[{\"customerId\":" + C1 + ",\"content\":\"问交期\"},{\"customerId\":" + C2 + "}]}")));
        assertEquals(2, detail(host).path("wishes").size());
        ok(call(sales, json(put(url), "{\"items\":[{\"customerId\":" + C1 + ",\"content\":\"问交期\"}]}")));
        assertEquals(1, detail(host).path("wishes").size());

        // 负责人没完成：第二天进入今天重点
        jdbc.update("update daily_review set review_date = ?, period_end = ?, chat_until = ?", TODAY.minusDays(1),
                TODAY.minusDays(1).atTime(23, 59), TODAY.minusDays(1).atTime(23, 59));
        jdbc.update("update daily_review_plan set plan_date = ?", TODAY);
        jdbc.update("update daily_review_member set focus_date = null where user_id = ?", SELF);
        JsonNode p = of(day(), C1);
        assertEquals(3, p.path("focus").path("source").asInt());
        assertEquals("问交期", p.path("content").asText());
        ok(plan(3, String.valueOf(C1)));
        ok(call(host, post(BASE + "/" + review() + "/complete")));
        JsonNode after = day();
        assertEquals(1, customers(after).stream().filter(c -> c.equals(C1)).count(), "负责人也定了这一位，只出现一次");
        assertEquals(1, of(after, C1).path("focus").path("source").asInt());
        assertTrue(error(call(sales, json(put(url), "{\"items\":[]}"))).contains("复盘已完成"));
    }

    @Test
    void chatPlanForFocusedTakesOneCustomer() throws Exception {
        run(CUTOFF);
        assertTrue(error(plan(4, C1 + "," + C2)).contains("只能选 1 位客户"));
        ok(plan(4, String.valueOf(C1)));
    }

    // ---------------------------------------------------------------- 重新生成（5.4）

    private void replyWith(String reply) {
        doAnswer(inv -> {
            long task = inv.getArgument(1);
            new Thread(() -> {
                AiTaskCallbackRequest req = new AiTaskCallbackRequest();
                req.setStatus("success");
                req.setOutput(Map.of("reply", reply, "intent", "质保 12 个月"));
                aiTasks.handleCallback(task, req);
            }).start();
            return new CompletableFuture<>();
        }).when(orchestrator).submit(eq("followup-reply"), anyLong(), any(), any());
    }

    @Test
    void regenerate_carriesPreviousNoteAndChat_oneAtATime() throws Exception {
        long up = chat(C1, TODAY, true);
        replyWith("We offer 12 months warranty.");
        String body = "{\"customerId\":" + C1 + ",\"uploadId\":" + up + ",\"note\":\"质保 12 个月\",\"previous\":[\"Hi there\"]}";
        assertEquals("We offer 12 months warranty.", ok(call(sales, json(post(FOLLOW + "/reply-draft"), body))).path("reply").asText());
        ArgumentCaptor<String> input = ArgumentCaptor.forClass(String.class);
        verify(orchestrator).submit(eq("followup-reply"), anyLong(), input.capture(), any());
        JsonNode sent = objectMapper.readTree(input.getValue());
        assertEquals("质保 12 个月", sent.path("note").asText());
        assertEquals("Hi there", sent.path("previous").get(0).asText());
        assertEquals(2, sent.path("messages").size());

        String lock = "zhul:erp:lock:followup-reply:0:" + C1;
        assertFalse(Boolean.TRUE.equals(redis.hasKey(lock)), "写完就释放");
        redis.opsForValue().set(lock, "1");
        try {
            assertTrue(error(call(sales, json(post(FOLLOW + "/reply-draft"), body))).contains("正在写"));
        } finally {
            redis.delete(lock);
        }
        error(call(sales, json(post(FOLLOW + "/reply-draft"), "{\"customerId\":" + C1 + ",\"note\":\"" + "长".repeat(501) + "\"}")));
    }

    // ---------------------------------------------------------------- 团队视图

    @Test
    void team_showsCustomersWithEvidence() throws Exception {
        for (long c : new long[]{C1, C1, C2, C3}) {
            follow(c, 1, "", LocalDateTime.now().withNano(0));
        }
        chat(C1, TODAY, true);
        JsonNode o = ok(call(host, get(FOLLOW + "/team"))).path("owners").get(0);
        assertEquals(3, o.path("customers").asInt());
        assertEquals(1, o.path("proven").asInt());
        assertEquals(4, o.path("records").asInt());
        assertTrue(o.path("focus").asBoolean());
        assertFalse(o.path("attention").asBoolean());

        pi(9951, C1, "3000", 6);
        pi(9952, C2, "2000", 6);
        pi(9953, C3, "1000", 6);
        jdbc.update("delete from customer_chat_upload");
        day();
        run(CUTOFF);
        o = ok(call(host, get(FOLLOW + "/team"))).path("owners").get(0);
        assertTrue(o.path("attention").asBoolean(), "3 位重点没做");
        assertEquals(0, o.path("focusDone").asInt(-1));
        assertEquals(3, o.path("focusTotal").asInt(-1));
    }
}
