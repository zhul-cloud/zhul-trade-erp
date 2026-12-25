package com.zhul.erp.modules.crm.review;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.common.constants.RedisKeyConstants;
import com.zhul.erp.common.utils.JwtUtils;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.aitask.service.AiOrchestratorClient;
import com.zhul.erp.modules.crm.review.service.ReviewJob;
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
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.test.context.TestSecurityContextHolder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** 每日复盘的生成、处理、完成、待办、通知与可见范围（openspec daily-review tasks 2–5）。数据均为虚构 */
@AutoConfigureMockMvc
class DailyReviewContractTest extends IntegrationTestBase {

    private static final String BASE = "/api/v1/daily-reviews";
    /** SELF 是登录账号；A、B 是另外两名业务员 */
    private static final long SELF = 99000002L;
    private static final long A = 99000003L;
    private static final long B = 99000004L;
    private static final long C1 = 99100031L;
    private static final long C2 = 99100032L;
    private static final long C3 = 99100033L;
    private static final long C4 = 99100034L;
    private static final int MENU = 100141;
    private static final int HOST = 110272;
    private static final int SETTING = 110273;
    private static final int FOLLOW_MENU = 110226;
    private static final LocalDate TODAY = LocalDate.now();
    private static final LocalDateTime CUTOFF = TODAY.atTime(23, 59);

    @Autowired private MockMvc mvc;
    @Autowired private JwtUtils jwtUtils;
    @Autowired private StringRedisTemplate redis;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private ReviewJob job;
    @MockBean private AiOrchestratorClient orchestrator;
    @Value("${zhul.ai-task.callback-token}") private String callbackToken;

    private String token;

    @BeforeEach
    void setUp() {
        cleanup();
        for (long u : new long[]{A, B}) {
            jdbc.update("insert into account (id, tenant_id, user_id, username, admin_flag) values (?, 0, ?, ?, 0)", u, u, "it_rv" + u);
            jdbc.update("insert into user_basic (id, tenant_id, name, username, role_code) values (?, 0, ?, ?, 'IT_NONE')",
                    u, u == A ? "业务甲" : "业务乙", "it_rv" + u);
        }
        customer(C1, "Acme Automation", A);
        customer(C2, "Beta Control", A);
        customer(C3, "Core Trading", A);
        customer(C4, "Delta PLC", B);
        when(orchestrator.submit(any(), anyLong(), any(), any())).thenReturn(new CompletableFuture<>());
        host();
        setting("23:59", 1);
    }

    @AfterEach
    void tearDown() {
        cleanup();
        removeAiConfig(0);
    }

    private void cleanup() {
        jdbc.update("delete from notification where tenant_id = 0 and node_code like 'REVIEW_%'");
        for (String t : new String[]{"daily_review_plan", "daily_review_item", "daily_review", "daily_review_member", "daily_review_setting"}) {
            jdbc.update("delete from " + t + " where tenant_id in (0, 77)");
        }
        jdbc.update("delete from ai_task where tenant_id = 0 and skill_id = 'daily-review'");
        for (String t : new String[]{"customer_chat_message", "customer_chat_upload", "customer_followup", "followup_item", "payment_receipt",
                "sales_order", "proforma_invoice_version", "proforma_invoice", "quotation", "customer_inquiry", "opportunity_stage_log",
                "opportunity", "customer"}) {
            jdbc.update("delete from " + t + " where tenant_id = 0");
        }
        jdbc.update("delete from role where code = 'IT_ROLE'");
        jdbc.update("delete from user_basic where id in (?, ?)", A, B);
        jdbc.update("delete from account where id in (?, ?)", A, B);
    }

    // ---------------------------------------------------------------- 数据

    private void customer(long id, String name, long owner) {
        jdbc.update("insert into customer (id, tenant_id, customer_code, name, country, owner_id) values (?, 0, ?, ?, 'Oman', ?)",
                id, "CU" + id, name, owner);
    }

    private void opportunity(long id, long customer, String stage, int daysAgo) {
        LocalDateTime at = TODAY.minusDays(daysAgo).atTime(0, 1);
        jdbc.update("insert into opportunity (id, tenant_id, opportunity_code, customer_id, owner_id, stage_code, first_contact_date,"
                + " stage_changed_at, create_time) values (?, 0, ?, ?, ?, ?, ?, ?, ?)", id, "OPP" + id, customer, A, stage, at.toLocalDate(), at, at);
    }

    private void quote(long id, long customer, String usd, int daysAgo) {
        jdbc.update("insert into quotation (id, tenant_id, quotation_no, customer_id, owner_id, status, currency_code, total_amount,"
                + " exchange_rate, total_amount_cny, sent_at, current_version_no) values (?, 0, ?, ?, ?, 2, 'USD', ?, 7, ?, ?, 1)",
                id, "QT" + id, customer, A, new BigDecimal(usd), new BigDecimal(usd).multiply(BigDecimal.valueOf(7)),
                daysAgo == 0 ? LocalDateTime.now() : TODAY.minusDays(daysAgo).atTime(10, 0));
    }

    private void pi(long id, long customer, String usd, int daysAgo) {
        LocalDateTime at = TODAY.minusDays(daysAgo).atTime(daysAgo == 0 ? 0 : 10, 1);
        jdbc.update("insert into proforma_invoice (id, tenant_id, pi_no, customer_id, owner_id, status, receipt_status, currency_code,"
                + " total_amount, exchange_rate, total_amount_cny, sent_at, current_version_no) values (?, 0, ?, ?, ?, 2, 1, 'USD', ?, 7, ?, ?, 1)",
                id, "PI" + id, customer, A, new BigDecimal(usd), new BigDecimal(usd).multiply(BigDecimal.valueOf(7)), at);
        jdbc.update("insert into proforma_invoice_version (tenant_id, pi_id, version_no, sent_at, status) values (0, ?, 1, ?, 2)", id, at);
    }

    private void follow(long customer, long user) {
        jdbc.update("insert into customer_followup (tenant_id, customer_id, operator_id, record_type, raw_content, create_time)"
                + " values (0, ?, ?, 1, '客户说下周定', ?)", customer, user, LocalDateTime.now().withNano(0));
    }

    private void chat(long customer, String text, String reply) {
        jdbc.update("insert into customer_chat_upload (tenant_id, customer_id, uploader_id, status, saved_at, idempotency_key)"
                + " values (0, ?, ?, 3, ?, ?)", customer, A, LocalDateTime.now().withNano(0), "k" + customer + System.nanoTime());
        long up = count("select max(id) from customer_chat_upload");
        for (int i = 1; i <= 2; i++) {
            jdbc.update("insert into customer_chat_message (tenant_id, upload_id, customer_id, seq, direction, chat_date, content)"
                    + " values (0, ?, ?, ?, ?, ?, ?)", up, customer, i, i, TODAY, i == 1 ? text : reply);
        }
    }

    private void setting(String cutoff, int modeOfA) {
        jdbc.update("delete from daily_review_member");
        jdbc.update("delete from daily_review_setting");
        jdbc.update("insert into daily_review_setting (tenant_id, cutoff_time, review_days) values (0, ?, '1,2,3,4,5,6,7')", cutoff);
        jdbc.update("insert into daily_review_member (tenant_id, user_id, mode, joined_at) values (0, ?, ?, ?), (0, ?, 1, ?)",
                A, modeOfA, TODAY.minusDays(20).atStartOfDay(), B, TODAY.minusDays(20).atStartOfDay());
    }

    /** 与生产一致，定时任务没有登录和租户上下文 */
    private void generate() {
        SecurityContextHolder.clearContext();
        TenantContext.clear();
        job.run(CUTOFF);
    }

    /** 把已有的复盘整体往前挪一天，好在今天再生成下一份 */
    private void yesterday() {
        jdbc.update("update daily_review set review_date = date_sub(review_date, interval 1 day), period_start = date_sub(period_start,"
                + " interval 1 day), period_end = ?, chat_until = ?", TODAY.minusDays(1).atTime(23, 59), TODAY.minusDays(1).atTime(23, 59));
        jdbc.update("update daily_review_plan set plan_date = date_sub(plan_date, interval 1 day), effective_at = if(effective_at"
                + " is null, null, ?)", TODAY.atStartOfDay());
    }

    private long review(long owner) {
        return count("select id from daily_review where owner_id = ? and review_date = ?", owner, TODAY);
    }

    private long count(String sql, Object... args) {
        Long n = jdbc.queryForObject(sql, Long.class, args);
        return n == null ? 0 : n;
    }

    private int permission(String code) {
        return (int) count("select id from resource where permission = ? limit 1", code);
    }

    // ---------------------------------------------------------------- 请求

    private void login(int... resources) {
        loginWithResources("it_review", resources);
        token = token("it_review");
    }

    private String token(String username) {
        String t = jwtUtils.generateToken(Map.of("tenantId", 0), username, 3600);
        redis.opsForValue().set(RedisKeyConstants.TOKEN_PREFIX + t, "1");
        return t;
    }

    private void host() {
        login(MENU, HOST, SETTING, permission("crm:opportunity:edit"), permission("partner:customer:transfer"));
        scopeAll();
    }

    /** 主持人看全部：测试角色的数据权限设为全部 */
    private void scopeAll() {
        jdbc.update("delete from role where code = 'IT_ROLE'");
        jdbc.update("insert into role (tenant_id, code, name, permission_scope, status) values (0, 'IT_ROLE', '复盘测试', 1, 1)");
    }

    private JsonNode call(MockHttpServletRequestBuilder request) throws Exception {
        return call(request, token);
    }

    private JsonNode call(MockHttpServletRequestBuilder request, String as) throws Exception {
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

    private JsonNode detail(long id) throws Exception {
        return ok(call(get(BASE + "/" + id)));
    }

    private static JsonNode item(JsonNode detail, String reason) {
        for (JsonNode i : detail.path("items")) {
            if (reason.equals(i.path("reason").asText())) {
                return i;
            }
        }
        throw new AssertionError("没有条目 " + reason + "：" + detail.path("items"));
    }

    private JsonNode decide(JsonNode item, String decision, String extra) throws Exception {
        return call(json(post(BASE + "/items/" + item.path("id").asLong() + "/decision"), "{\"decision\":\"" + decision + "\"" + extra + "}"));
    }

    private JsonNode addPlan(long review, int type, String content, String customers) throws Exception {
        return call(json(post(BASE + "/" + review + "/plans"), "{\"type\":" + type + ",\"content\":\"" + content + "\",\"customerIds\":["
                + customers + "]}"));
    }

    private void callback(long review, String output) throws Exception {
        TestSecurityContextHolder.clearContext();
        long task = count("select ai_task_id from daily_review where id = ?", review);
        assertEquals(200, mvc.perform(post("/api/v1/ai-tasks/" + task + "/callback").header("X-AI-Callback-Token", callbackToken)
                .contentType(MediaType.APPLICATION_JSON).content(output)).andReturn().getResponse().getStatus());
    }

    // ---------------------------------------------------------------- 生成（3.x）

    @Test
    void generatesOncePerPerson_withFacts() throws Exception {
        opportunity(9901, C1, "S1", 0);
        pi(9911, C2, "300.00", 6);
        quote(9921, C3, "5000.00", 6);
        pi(9912, C2, "1200.00", 0);
        generate();
        assertEquals(2, count("select count(*) from daily_review"));
        generate();
        assertEquals(2, count("select count(*) from daily_review"), "重复触发不生成第二份");

        JsonNode d = detail(review(A));
        assertEquals(1, d.path("stats").path("results").path("pis").path("count").asInt());
        assertEquals(0, new BigDecimal("1200.00").compareTo(d.path("stats").path("results").path("pis").path("amounts").get(0).path("amount").decimalValue()));
        assertEquals(1, d.path("stats").path("newcomers").path("registered").asInt());
        assertEquals(3, item(d, "PI_IDLE").path("step").asInt());
        assertEquals(C3, item(d, "QUOTE_IDLE").path("customerId").asLong());
        assertEquals(4, item(d, "OPP_NO_RECORD").path("step").asInt());
        assertTrue(item(d, "OPP_NO_RECORD").path("canInvalidate").asBoolean());
        assertEquals(3, d.path("plans").size(), "拟 3 件草稿");
        assertEquals(TODAY.plusDays(1).toString(), d.path("plans").get(0).path("planDate").asText());
        assertEquals(3, d.path("aiStatus").asInt(), "没有配置 AI 照样生成");
        assertFalse(d.path("conclusion").asText().isEmpty());

        JsonNode day = ok(call(get(BASE)));
        assertEquals(TODAY.toString(), day.path("date").asText());
        assertEquals(3, day.path("people").get(0).path("need").asInt());
        assertEquals(0, day.path("people").get(1).path("need").asInt());
        assertEquals(2, ok(call(get(BASE + "/pending-count"))).path("total").asInt());
    }

    @Test
    void notGeneratedBeforeCutoff_norOnOtherDays_norWithoutMembers() {
        SecurityContextHolder.clearContext();
        TenantContext.clear();
        job.run(CUTOFF.minusMinutes(1));
        assertEquals(0, count("select count(*) from daily_review"));
        jdbc.update("update daily_review_setting set review_days = ?", String.valueOf(TODAY.plusDays(1).getDayOfWeek().getValue()));
        generate();
        assertEquals(0, count("select count(*) from daily_review"));
        jdbc.update("update daily_review_setting set review_days = '1,2,3,4,5,6,7'");
        jdbc.update("update daily_review_member set joined_at = ? where user_id = ?", CUTOFF.plusSeconds(30), A);
        jdbc.update("update user_basic set status = 0 where id = ?", B);
        generate();
        assertEquals(0, count("select count(*) from daily_review"), "截止后加入的、停用的都不生成");
    }

    @Test
    void periodContinuesFromPrevious_andResultsExcludeResendAndCredit() throws Exception {
        generate();
        yesterday();
        jdbc.update("update daily_review set review_date = ?, period_end = ? where owner_id = ?", TODAY.minusDays(3),
                TODAY.minusDays(3).atTime(23, 59), A);
        for (int source : new int[]{1, 3}) {
            jdbc.update("insert into sales_order (id, tenant_id, so_no, customer_id, owner_id, status, source, currency_code, total_amount,"
                    + " exchange_rate, total_amount_cny, create_time) values (?, 0, ?, ?, ?, 1, ?, 'USD', 1200, 7, 8400, ?)", 9930 + source,
                    "SO" + source, C1, A, source, TODAY.minusDays(1).atTime(10, 0));
        }
        int n = 0;
        for (String method : new String[]{"TT", "CREDIT"}) {
            jdbc.update("insert into payment_receipt (tenant_id, receipt_no, so_id, kind, payment_method, currency_code, amount, exchange_rate,"
                    + " amount_cny, status, create_time) values (0, ?, 9931, 2, ?, 'USD', 1200, 7, 8400, 1, ?)", "RC" + n++, method,
                    TODAY.minusDays(1).atTime(11, 0));
        }
        generate();
        JsonNode r = detail(review(A)).path("stats").path("results");
        assertEquals(1, r.path("orders").path("count").asInt(), "停机两天的都算进来，补发不算");
        assertEquals(1, r.path("receipts").path("count").asInt(), "余额抵扣不算");
        assertEquals(0, new BigDecimal("8400.00").compareTo(r.path("receipts").path("amountCny").decimalValue()));
        assertEquals(TODAY.minusDays(3).atTime(23, 59), jdbc.queryForObject("select period_start from daily_review where id = ?",
                LocalDateTime.class, review(A)));
    }

    // ---------------------------------------------------------------- 决定与计划（5.1、5.2）

    @Test
    void decisions() throws Exception {
        opportunity(9901, C1, "S2", 0);
        pi(9911, C2, "300.00", 6);
        generate();
        long id = review(A);
        JsonNode d = detail(id);

        JsonNode pi = item(d, "PI_IDLE");
        assertFalse(pi.path("canInvalidate").asBoolean());
        error(decide(pi, "INVALID", ",\"invalidReason\":4"));
        ok(decide(pi, "SKIP", ",\"note\":\"等客户回来\""));
        assertTrue(error(decide(pi, "SKIP", "")).contains("已经处理过"));
        d = detail(id);
        assertEquals("SKIP", item(d, "PI_IDLE").path("decision").asText());
        assertEquals("IT", item(d, "PI_IDLE").path("decidedByName").asText());
        assertEquals(1, d.path("plans").size(), "暂不处理时草稿一并去掉");
        ok(call(delete(BASE + "/items/" + pi.path("id").asLong() + "/decision")));
        ok(decide(pi, "PLAN", ""));
        assertEquals(2, detail(id).path("plans").size());
        ok(call(delete(BASE + "/items/" + pi.path("id").asLong() + "/decision")));
        ok(decide(pi, "JOIN", ""));
        d = detail(id);
        assertEquals(1, d.path("plans").size(), "介入不占业务员的名额");
        JsonNode mine = ok(call(get(BASE + "/my-plans")));
        assertEquals(1, mine.size(), "进自己的今日待办");
        assertTrue(mine.get(0).path("joined").asBoolean());
        assertTrue(mine.get(0).path("canFinish").asBoolean());
        ok(call(delete(BASE + "/items/" + pi.path("id").asLong() + "/decision")));
        assertEquals(0, ok(call(get(BASE + "/my-plans"))).size());

        JsonNode opp = item(d, "OPP_NO_RECORD");
        error(decide(opp, "INVALID", ""));
        assertEquals("S2", jdbc.queryForObject("select stage_code from opportunity where id = 9901", String.class), "没选原因不保存");
        assertEquals("", item(detail(id), "OPP_NO_RECORD").path("decision").asText());
        ok(decide(opp, "INVALID", ",\"invalidReason\":4,\"note\":\"要的是耗材\""));
        assertEquals("INVALID", jdbc.queryForObject("select stage_code from opportunity where id = 9901", String.class));
        assertTrue(error(call(delete(BASE + "/items/" + opp.path("id").asLong() + "/decision"))).contains("不能撤销"));

        error(decide(pi, "TRANSFER", ""));
        ok(decide(pi, "TRANSFER", ",\"ownerId\":" + B + ",\"note\":\"乙熟悉当地\""));
        assertEquals(B, count("select owner_id from customer where id = ?", C2));
        assertEquals(A, count("select owner_id from proforma_invoice where id = 9911"), "单据负责人不变");
        yesterday();
        generate();
        assertEquals(1, detail(review(B)).path("items").size(), "下一份归新负责人");
        assertEquals(0, detail(review(A)).path("items").size());
    }

    @Test
    void decisionPermissions() throws Exception {
        opportunity(9901, C1, "S1", 0);
        generate();
        long id = review(A);
        login(MENU, HOST);
        JsonNode i = item(detail(id), "OPP_NO_RECORD");
        assertFalse(i.path("canInvalidate").asBoolean());
        assertFalse(i.path("canTransfer").asBoolean());
        assertTrue(error(decide(i, "INVALID", ",\"invalidReason\":4")).contains("权限"));
        assertTrue(error(decide(i, "TRANSFER", ",\"ownerId\":" + B)).contains("权限"));
        assertEquals("", item(detail(id), "OPP_NO_RECORD").path("decision").asText());
        error(call(get(BASE + "/setting")));
    }

    @Test
    void plansAtMostThree() throws Exception {
        generate();
        long id = review(A);
        assertTrue(error(addPlan(id, 1, "报价", "")).contains("选择客户"));
        assertTrue(error(addPlan(id, 5, " ", "")).contains("内容"));
        assertTrue(error(addPlan(id, 5, "字".repeat(201), "")).contains("200"));
        assertTrue(error(addPlan(id, 1, "报价", C1 + "," + C2)).contains("多位"));
        ok(addPlan(id, 4, "补聊天", C1 + "," + C2));
        ok(addPlan(id, 5, "整理样品", ""));
        ok(addPlan(id, 3, "跟进", "" + C3));
        assertEquals("最多 3 件，请先删掉一件", error(addPlan(id, 5, "第四件", "")));
        long plan = detail(id).path("plans").get(0).path("id").asLong();
        ok(call(json(put(BASE + "/plans/" + plan), "{\"type\":2,\"content\":\"催款\",\"customerIds\":[" + C1 + "],\"planDate\":\""
                + TODAY.plusDays(3) + "\"}")));
        assertEquals("催付款", detail(id).path("plans").get(0).path("typeName").asText());
        error(call(json(put(BASE + "/plans/" + plan), "{\"type\":5,\"content\":\"x\",\"planDate\":\"" + TODAY.minusDays(1) + "\"}")));
        ok(call(delete(BASE + "/plans/" + plan)));
        assertEquals(2, detail(id).path("plans").size());
    }

    // ---------------------------------------------------------------- 完成、重新打开、第二天（5.3、5.4、5.5、3.2）

    @Test
    void completeThenCheckNextDay() throws Exception {
        generate();
        assertEquals(1, count("select count(*) from notification where node_code = 'REVIEW_READY' and recipient_id = ?", SELF));
        long id = review(A);
        ok(addPlan(id, 1, "给 Acme 报价", "" + C1));
        ok(addPlan(id, 3, "跟进 Beta", "" + C2));
        ok(addPlan(id, 5, "整理样品", ""));
        ok(call(post(BASE + "/" + id + "/complete")));
        assertEquals(1, count("select count(*) from notification where node_code = 'REVIEW_PLAN' and recipient_id = ?", A));
        assertTrue(error(call(post(BASE + "/" + id + "/complete"))).startsWith("已由 IT 完成"));
        assertTrue(error(addPlan(id, 5, "x", "")).startsWith("已由"));
        JsonNode d = detail(id);
        assertEquals(2, d.path("status").asInt());
        assertTrue(d.path("canReopen").asBoolean());

        ok(call(post(BASE + "/" + id + "/reopen")));
        assertTrue(detail(id).path("completedAt").isNull() || detail(id).path("completedAt").isMissingNode());
        long other = detail(id).path("plans").get(2).path("id").asLong();
        ok(call(json(put(BASE + "/plans/" + other), "{\"type\":5,\"content\":\"整理样品并拍照\"}")));
        assertEquals("整理样品并拍照", jdbc.queryForObject("select content from daily_review_plan where id = ?", String.class, other), "同步到待办");
        ok(call(post(BASE + "/" + id + "/complete")));
        assertEquals(1, count("select count(*) from notification where node_code = 'REVIEW_PLAN' and recipient_id = ?", A), "没有新计划不再通知");

        // 第二天：报价做了、跟进没做、其他待确认
        yesterday();
        quote(9921, C1, "100.00", 0);
        generate();
        assertEquals(TODAY.minusDays(1).toString(), ok(call(get(BASE))).path("previousDate").asText());
        long next = review(A);
        d = detail(next);
        assertEquals(3, d.path("stats").path("commitment").path("total").asInt());
        JsonNode[] c = new JsonNode[]{d.path("items").get(0), d.path("items").get(1), d.path("items").get(2)};
        assertEquals("DONE", c[0].path("evidence").path("commitment").path("result").asText());
        assertEquals("发出报价单 QT9921", c[0].path("evidence").path("commitment").path("basis").asText());
        assertEquals("UNDONE", c[1].path("evidence").path("commitment").path("result").asText());
        assertEquals("PENDING", c[2].path("evidence").path("commitment").path("result").asText());
        assertEquals("下一份复盘已经生成，不能重新打开", error(call(post(BASE + "/" + id + "/reopen"))));

        ok(decide(c[1], "POSTPONE", ""));
        d = detail(next);
        assertEquals(2, d.path("plans").get(0).path("dayNo").asInt());
        long moved = d.path("plans").get(0).path("id").asLong();
        assertTrue(error(call(delete(BASE + "/plans/" + moved))).contains("撤销顺延"));
        ok(call(delete(BASE + "/items/" + c[1].path("id").asLong() + "/decision")));
        assertEquals(0, detail(next).path("plans").size());
        ok(decide(c[1], "POSTPONE", ""));
        ok(call(json(put(BASE + "/items/" + c[2].path("id").asLong() + "/judge"), "{\"done\":false}")));
        assertEquals("UNDONE", detail(next).path("items").get(2).path("evidence").path("commitment").path("result").asText());
        ok(call(json(put(BASE + "/items/" + c[2].path("id").asLong() + "/judge"), "{\"done\":true}")));
        ok(call(post(BASE + "/" + next + "/refresh")));
        d = detail(next);
        assertEquals("DONE", d.path("items").get(2).path("evidence").path("commitment").path("result").asText(), "更新不改负责人的判断");
        assertEquals("POSTPONE", d.path("items").get(1).path("decision").asText());

        ok(call(post(BASE + "/" + next + "/complete")));
        assertTrue(ok(call(get(BASE))).path("summary").isNull() || ok(call(get(BASE))).path("summary").isMissingNode(), "还有人没完成");
        ok(call(post(BASE + "/" + review(B) + "/complete")));
        JsonNode sum = ok(call(get(BASE))).path("summary");
        assertEquals(2, sum.size());
        assertEquals(2, sum.get(0).path("commitmentDone").asInt());
        assertEquals(3, sum.get(0).path("commitmentTotal").asInt());
        assertEquals(1, sum.get(0).path("plans").asInt());
    }

    /** 五种类型各一例做了、没做（tasks 3.2）；「其他」在 completeThenCheckNextDay */
    @Test
    void commitmentTypes() throws Exception {
        generate();
        long a = review(A);
        ok(addPlan(a, 2, "催 Acme", "" + C1));
        ok(addPlan(a, 2, "催 Beta", "" + C2));
        ok(addPlan(a, 4, "补两位的聊天", C1 + "," + C3));
        ok(call(post(BASE + "/" + a + "/complete")));
        long b = review(B);
        ok(addPlan(b, 1, "给 Delta 报价", "" + C4));
        ok(addPlan(b, 4, "补 Delta 的聊天", "" + C4));
        ok(addPlan(b, 3, "跟进 Delta", "" + C4));
        ok(call(post(BASE + "/" + b + "/complete")));
        yesterday();
        pi(9911, C1, "1200.00", 3);
        jdbc.update("insert into payment_receipt (tenant_id, receipt_no, pi_id, kind, currency_code, amount, exchange_rate, amount_cny, status,"
                + " create_time) values (0, 'RC1', 9911, 2, 'USD', 1200, 7, 8400, 1, ?)", LocalDateTime.now().withNano(0));
        chat(C1, "hello", "hi");
        chat(C4, "hello", "hi");
        // 别人记的跟进不算业务员做了
        follow(C4, A);
        generate();
        List<String> got = new ArrayList<>();
        for (long id : new long[]{review(A), review(B)}) {
            for (JsonNode i : detail(id).path("items")) {
                if (i.path("step").asInt() == 1) {
                    JsonNode c = i.path("evidence").path("commitment");
                    got.add(c.path("result").asText() + " " + c.path("basis").asText());
                }
            }
        }
        assertEquals(List.of("DONE 到账 USD 1,200.00", "UNDONE ", "UNDONE 还差 1 位客户", "UNDONE ", "DONE 聊天已补上", "UNDONE "), got);
    }

    /** 每个公司按自己的截止时间（tasks 3.6） */
    @Test
    void companiesHaveTheirOwnCutoff() {
        jdbc.update("insert into daily_review_setting (tenant_id, cutoff_time, review_days) values (77, '08:00', '1,2,3,4,5,6,7')");
        jdbc.update("insert into daily_review_member (tenant_id, user_id, mode, joined_at) values (77, ?, 1, ?)", B,
                TODAY.minusDays(5).atStartOfDay());
        jdbc.update("update user_basic set tenant_id = 77 where id = ?", B);
        SecurityContextHolder.clearContext();
        TenantContext.clear();
        job.run(TODAY.atTime(8, 0));
        assertEquals(1, count("select count(*) from daily_review where tenant_id = 77"));
        assertEquals(0, count("select count(*) from daily_review where tenant_id = 0"));
        generate();
        assertEquals(1, count("select count(*) from daily_review where tenant_id = 0"));
        assertEquals(1, count("select count(*) from daily_review where tenant_id = 77"));
    }

    @Test
    void draftsNeverReachSales_andUnfinishedReviewCanStillComplete() throws Exception {
        generate();
        long id = review(A);
        ok(addPlan(id, 3, "跟进 Beta", "" + C2));
        yesterday();
        generate();
        assertEquals(0, detail(review(A)).path("items").size(), "草稿不进下一次检查承诺");
        assertEquals(2, ok(call(get(BASE + "/pending-count"))).path("total").asInt(), "只数最近一次");
        ok(call(post(BASE + "/" + id + "/complete")));
        assertEquals(TODAY, jdbc.queryForObject("select plan_date from daily_review_plan where review_id = ?", LocalDate.class, id));
    }

    @Test
    void completeConcurrently() throws Exception {
        generate();
        long id = review(A);
        ok(addPlan(id, 3, "跟进 Beta", "" + C2));
        CountDownLatch go = new CountDownLatch(1);
        List<CompletableFuture<JsonNode>> all = new ArrayList<>();
        for (int i = 0; i < 2; i++) {
            all.add(CompletableFuture.supplyAsync(() -> {
                try {
                    go.await();
                    return call(post(BASE + "/" + id + "/complete"), token);
                } catch (Exception e) {
                    throw new IllegalStateException(e);
                }
            }));
        }
        go.countDown();
        long success = 0;
        for (CompletableFuture<JsonNode> f : all) {
            JsonNode r = f.get();
            if (r.path("code").asInt(-1) == 0) {
                success++;
            } else {
                assertTrue(r.path("message").asText().startsWith("已由 IT 完成"), r.toString());
            }
        }
        assertEquals(1, success);
        assertEquals(1, count("select count(*) from daily_review_plan where review_id = ?", id));
    }

    @Test
    void myPlans() throws Exception {
        setting("23:59", 1);
        jdbc.update("update daily_review_member set user_id = ? where user_id = ?", SELF, A);
        jdbc.update("update customer set owner_id = ? where id in (?, ?)", SELF, C1, C2);
        generate();
        long id = review(SELF);
        ok(addPlan(id, 3, "跟进 Acme", "" + C1));
        ok(addPlan(id, 5, "整理样品", ""));
        assertEquals(0, ok(call(get(BASE + "/my-plans"))).size(), "完成前看不到");
        ok(call(post(BASE + "/" + id + "/complete")));
        assertEquals(0, count("select count(*) from notification where node_code = 'REVIEW_PLAN'"), "安排人是自己不通知");
        assertEquals(0, ok(call(get(BASE + "/my-plans"))).size(), "日期没到");
        yesterday();
        JsonNode p = ok(call(get(BASE + "/my-plans")));
        assertEquals(2, p.size());
        assertFalse(p.get(0).path("canFinish").asBoolean());
        assertTrue(error(call(post(BASE + "/my-plans/" + p.get(0).path("id").asLong() + "/finish"))).contains("系统判断"));
        ok(call(post(BASE + "/my-plans/" + p.get(1).path("id").asLong() + "/finish")));
        follow(C1, SELF);
        p = ok(call(get(BASE + "/my-plans")));
        assertEquals(2, p.size());
        assertTrue(p.get(0).path("done").asBoolean() && p.get(1).path("done").asBoolean(), p.toString());
        assertTrue(p.get(0).path("basis").asText().contains("记了跟进"));
        jdbc.update("update daily_review_plan set executor_id = ? where type = 5", B);
        error(call(post(BASE + "/my-plans/" + p.get(1).path("id").asLong() + "/finish")));
        assertEquals(0, count("select count(*) from followup_item where tenant_id = 0"), "不改原有跟进待办");
    }

    // ---------------------------------------------------------------- AI（4.2）

    private static String chatOut(long customer, String key, String result, String quote) {
        return "{\"customer\":\"{C" + customer + "}\",\"checks\":[{\"key\":\"" + key + "\",\"result\":\"" + result + "\",\"quotes\":[\"" + quote
                + "\"]}],\"advice\":\"先问目标价\",\"reply\":\"What is your target price?\"}";
    }

    @Test
    void aiResult() throws Exception {
        seedAiConfig(0);
        opportunity(9901, C1, "S2", 0);
        opportunity(9902, C2, "S2", 0);
        opportunity(9903, C3, "S2", 0);
        chat(C1, "Your price is  too high", "OK, 10% off");
        chat(C2, "Need 5 pcs FX5U", "Which voltage do you need?");
        follow(C3, A);
        generate();
        long id = review(A);
        JsonNode d = detail(id);
        assertEquals(1, d.path("aiStatus").asInt());
        assertEquals(1, item(d, "CHAT_MISSING").path("evidence").path("customerIds").size());
        long draft = d.path("plans").get(0).path("itemId").asLong();
        ArgumentCaptor<String> sent = ArgumentCaptor.forClass(String.class);
        verify(orchestrator, timeout(5000).atLeastOnce()).submit(any(), anyLong(), sent.capture(), any());
        String input = String.join("", sent.getAllValues());
        assertTrue(input.contains("too high") && input.contains("{C" + C1 + "}"), input);

        callback(id, "{\"status\":\"success\",\"output\":{\"conclusion\":\"先管 {C" + C1 + "} 的压价\",\"chats\":["
                + chatOut(C2, "NEED", "YES", "Which voltage do you need?") + "," + chatOut(C1, "PRICE", "NO", "price is too high") + ","
                + chatOut(C3, "NEXT", "NO", "made up") + "],\"drafts\":[{\"itemId\":" + draft + ",\"text\":\"请甲补 {C" + C3
                + "} 的聊天\"},{\"itemId\":1,\"text\":\"不存在的\"}]}}");
        d = detail(id);
        assertEquals("先管 Acme Automation 的压价", d.path("conclusion").asText());
        assertEquals("请甲补 Core Trading 的聊天", d.path("plans").get(0).path("content").asText());
        List<Long> reviewed = new ArrayList<>();
        for (JsonNode i : d.path("items")) {
            if ("CHAT_REVIEW".equals(i.path("reason").asText())) {
                reviewed.add(i.path("customerId").asLong());
            }
        }
        assertEquals(List.of(C1, C2), reviewed, "先列有问题的，没有聊天的客户不要");
        JsonNode first = item(d, "CHAT_REVIEW");
        error(decide(first, "SKIP", ""));
        assertFalse(first.path("evidence").path("chat").path("checks").get(0).path("quotes").get(0).path("mine").asBoolean());
        ok(decide(first, "WRONG", ",\"note\":\"客户是老板介绍的\""));

        // 重跑：改过的草稿、标过的点评都保留；原文对不上、提到别的客户的结论不用
        long plan = d.path("plans").get(0).path("id").asLong();
        ok(call(json(put(BASE + "/plans/" + plan), "{\"type\":4,\"content\":\"我改过的\",\"customerIds\":[" + C3 + "]}")));
        ok(call(post(BASE + "/" + id + "/refresh")));
        callback(id, "{\"status\":\"success\",\"output\":{\"conclusion\":\"{C1} 很好\",\"chats\":[" + chatOut(C1, "PRICE", "YES", "too high") + ","
                + chatOut(C2, "NEED", "YES", "not in chat") + "],\"drafts\":[{\"itemId\":" + draft + ",\"text\":\"覆盖\"}]}}");
        d = detail(id);
        assertFalse(d.path("conclusion").asText().contains("很好"));
        assertEquals("我改过的", d.path("plans").get(0).path("content").asText());
        assertEquals("WRONG", item(d, "CHAT_REVIEW").path("decision").asText());
        assertEquals("NO", item(d, "CHAT_REVIEW").path("evidence").path("chat").path("checks").get(0).path("result").asText());
        assertEquals(1, count("select count(*) from daily_review_item where reason_code = 'CHAT_REVIEW' and deleted_at is null"));

        callback2Failed(id);
    }

    private void callback2Failed(long id) throws Exception {
        ok(call(post(BASE + "/" + id + "/ai-retry")));
        assertEquals("AI 正在检查，请稍等", error(call(post(BASE + "/" + id + "/ai-retry"))));
        callback(id, "{\"status\":\"failed\",\"error\":\"AI 处理超过 600 秒未完成\"}");
        assertEquals(3, detail(id).path("aiStatus").asInt());
    }

    @Test
    void refreshMarksResolved_andPicksLateChat() throws Exception {
        opportunity(9901, C1, "S2", 0);
        opportunity(9903, C3, "S2", 0);
        follow(C3, A);
        generate();
        long id = review(A);
        assertEquals(1, item(detail(id), "CHAT_MISSING").path("evidence").path("customerIds").size());
        ok(decide(item(detail(id), "OPP_NO_RECORD"), "SKIP", ""));
        chat(C3, "hello", "hi");
        ok(call(post(BASE + "/" + id + "/refresh")));
        JsonNode d = detail(id);
        assertTrue(item(d, "CHAT_MISSING").path("resolved").asBoolean());
        assertEquals("SKIP", item(d, "OPP_NO_RECORD").path("decision").asText());
        assertEquals(C3, d.path("stats").path("chats").path("customerIds").get(0).asLong());
    }

    // ---------------------------------------------------------------- 可见范围与设置（5.6、2.2）

    @Test
    void salesSeeOnlyTheirOwn() throws Exception {
        opportunity(9901, C1, "S1", 0);
        generate();
        long id = review(A);
        ok(decide(item(detail(id), "OPP_NO_RECORD"), "PLAN", ",\"note\":\"先问型号\""));
        jdbc.update("update user_basic set role_code = 'IT_ROLE' where id in (?, ?)", A, B);
        jdbc.update("delete from role_resource where role_code = 'IT_ROLE' and resource_id <> ?", MENU);
        String a = token("it_rv" + A);
        JsonNode day = ok(call(get(BASE), a));
        assertEquals(1, day.path("people").size());
        assertEquals("业务甲", day.path("people").get(0).path("name").asText());
        assertFalse(day.path("host").asBoolean());
        assertEquals(0, ok(call(get(BASE + "/pending-count"), a)).path("total").asInt());
        JsonNode mine = ok(call(get(BASE + "/" + id), a));
        assertTrue(mine.path("plansHidden").asBoolean());
        assertEquals(0, mine.path("plans").size());
        assertEquals("", item(mine, "OPP_NO_RECORD").path("decision").asText(), "完成前看不到决定");
        assertFalse(mine.path("editable").asBoolean());
        assertEquals("复盘不存在", error(call(get(BASE + "/" + review(B)), a)));
        error(call(post(BASE + "/" + id + "/complete"), a));
        jdbc.update("update daily_review set status = 2 where id = ?", id);
        assertEquals("先问型号", item(ok(call(get(BASE + "/" + id), a)), "OPP_NO_RECORD").path("decisionNote").asText());

        // 别的公司的复盘
        jdbc.update("update daily_review set tenant_id = 77 where id = ?", id);
        host();
        assertEquals("复盘不存在", error(call(get(BASE + "/" + id))));
    }

    @Test
    void hostWithOwnScopeSeesOnlySelf() throws Exception {
        generate();
        jdbc.update("update role set permission_scope = 3 where code = 'IT_ROLE'");
        assertEquals(0, ok(call(get(BASE + "?date=" + TODAY))).path("people").size());
        assertEquals("复盘不存在", error(call(post(BASE + "/" + review(A) + "/complete"))));
    }

    @Test
    void hostWithDepartmentScope() throws Exception {
        jdbc.update("insert into department (tenant_id, pid, code, name, level, status) values (0, 0, 'IT_RV', '复盘测试部', 1, 1)");
        jdbc.update("update user_basic set dept_id = (select max(id) from department where code = 'IT_RV') where id = ?", A);
        jdbc.update("insert into role_org (role_code, org_code) values ('IT_ROLE', 'IT_RV')");
        jdbc.update("update role set permission_scope = 2 where code = 'IT_ROLE'");
        try {
            generate();
            JsonNode people = ok(call(get(BASE))).path("people");
            assertEquals(1, people.size());
            assertEquals("业务甲", people.get(0).path("name").asText());
            assertEquals(1, ok(call(get(BASE + "/pending-count"))).path("total").asInt());
            assertEquals("复盘不存在", error(call(get(BASE + "/" + review(B)))));
            assertEquals(1, jdbc.queryForObject("select item_count from notification where node_code = 'REVIEW_READY' and recipient_id = ?",
                    Integer.class, SELF));
        } finally {
            jdbc.update("delete from role_org where org_code = 'IT_RV'");
            jdbc.update("delete from department where code = 'IT_RV'");
        }
    }

    @Test
    void settings() throws Exception {
        jdbc.update("delete from daily_review_setting");
        jdbc.update("delete from daily_review_member");
        JsonNode s = ok(call(get(BASE + "/setting")));
        assertEquals("17:30", s.path("cutoffTime").asText());
        assertEquals(0, new BigDecimal("5000.00").compareTo(s.path("quoteThreshold").decimalValue()));
        assertEquals(5, s.path("reviewDays").size());
        assertFalse(ok(call(get(BASE))).path("hasMembers").asBoolean());
        String body = "{\"cutoffTime\":\"18:00\",\"reviewDays\":%s,\"quoteThreshold\":%s,\"quoteIdleDays\":%d,\"piIdleDays\":1,\"observeDays\":%d,"
                + "\"members\":[%s]}";
        assertTrue(error(save(String.format(body, "[]", "100", 2, 7, ""))).contains("至少选一天"));
        error(save(String.format(body, "[1]", "-1", 2, 7, "")));
        error(save(String.format(body, "[1]", "1.234", 2, 7, "")));
        error(save(String.format(body, "[1]", "1", 0, 7, "")));
        error(save(String.format(body, "[1]", "1", 2, 2, "")));
        ok(save(String.format(body, "[1,6]", "0", 2, 7, "{\"userId\":" + A + ",\"mode\":1},{\"userId\":" + B + ",\"mode\":2}")));
        assertEquals("18:00", ok(call(get(BASE + "/setting"))).path("cutoffTime").asText());
        assertEquals(2, count("select mode from daily_review_member where user_id = ? and deleted_at is null", B));
        ok(save(String.format(body, "[1,6]", "0", 2, 7, "{\"userId\":" + B + ",\"mode\":1}")));
        assertEquals(1, count("select count(*) from daily_review_member where deleted_at is null"));
        assertTrue(ok(call(get(BASE))).path("hasMembers").asBoolean());
        error(save(String.format(body, "[1]", "1", 2, 7, "{\"userId\":12345,\"mode\":1}")));
    }

    private JsonNode save(String body) throws Exception {
        return call(json(put(BASE + "/setting"), body));
    }

    /** 上次没做的先留位置：草稿不占满 3 件，同一位客户不另拟，顺延一定放得下 */
    @Test
    void draftsLeaveRoomForPostponing() throws Exception {
        pi(9941, C1, "1000.00", 6);
        pi(9942, C2, "2000.00", 6);
        pi(9943, C3, "3000.00", 6);
        generate();
        assertEquals(3, detail(review(A)).path("plans").size());
        ok(call(post(BASE + "/" + review(A) + "/complete")));
        yesterday();
        follow(C1, A);
        generate();
        long next = review(A);
        assertEquals(0, detail(next).path("plans").size(), "没做的两位已在检查承诺，做了的不再提醒");
        for (JsonNode i : detail(next).path("items")) {
            if ("UNDONE".equals(i.path("evidence").path("commitment").path("result").asText())) {
                ok(decide(i, "POSTPONE", ""));
            }
        }
        JsonNode d = detail(next);
        assertEquals(2, d.path("plans").size());
        for (JsonNode i : d.path("items")) {
            if (i.path("step").asInt() == 3 && i.path("customerId").asLong() == C2) {
                assertTrue(i.path("planned").asBoolean(), "顺延后同一位客户不再提示加到明天");
            }
        }
        assertEquals(3, detail(reviewOn(TODAY.minusDays(1), A)).path("plans").size(), "前一天的计划件数不因顺延变少");
    }

    private long reviewOn(LocalDate date, long owner) {
        return count("select id from daily_review where owner_id = ? and review_date = ?", owner, date);
    }
}
