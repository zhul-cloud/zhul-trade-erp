package com.zhul.erp.modules.crm;

import com.zhul.erp.modules.aitask.support.AiTaskKeys;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.common.constants.RedisKeyConstants;
import com.zhul.erp.common.utils.JwtUtils;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.aitask.constants.AiTaskStatus;
import com.zhul.erp.modules.aitask.entity.AiTaskDO;
import com.zhul.erp.modules.aitask.translation.ContactNameTranslations;
import com.zhul.erp.support.IntegrationTestBase;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.charset.StandardCharsets;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * 商机接口契约（add-opportunity-management）：走完整的 HTTP + JWT + 权限 + 数据权限链路，连测试库执行真实 SQL。
 * 测试账号在平台租户（tenant 0）；非管理员没有配置数据权限，范围为「仅本人」。
 */
@AutoConfigureMockMvc
class OpportunityApiContractTest extends IntegrationTestBase {

    private static final String BASE = "/api/v1/crm/opportunities";
    private static final long SELF = 99000002L;
    private static final long OTHER_OWNER = 99000021L;
    private static final int MENU = 100053;
    private static final int MENU_STATS = 100071;
    private static final int RES_ADD = 110161;
    private static final int RES_EDIT = 110162;

    @Autowired private MockMvc mvc;
    @Autowired private JwtUtils jwtUtils;
    @Autowired private StringRedisTemplate redis;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private ContactNameTranslations contactNameTranslations;
    @Autowired private com.zhul.erp.modules.crm.service.OpportunityService opportunityService;
    @Autowired private TransactionTemplate tx;

    @BeforeEach
    void setUp() {
        cleanup();
        // 登记商机会顺带提交联系人名翻译，需要平台租户已配置 AI
        seedAiConfig(0);
        jdbc.update("insert into user_basic (id, tenant_id, name, username, role_code, status) values (?, 0, '李娜', 'it_lina', '', 1)",
                OTHER_OWNER);
    }

    @AfterEach
    void tearDown() {
        cleanup();
    }

    private void cleanup() {
        jdbc.update("delete from followup_item where tenant_id = 0");
        jdbc.update("delete from customer_followup where tenant_id = 0");
        jdbc.update("delete from customer_inquiry_attachment where tenant_id = 0");
        jdbc.update("delete from customer_inquiry where tenant_id = 0");
        jdbc.update("delete from opportunity_attachment where tenant_id = 0");
        jdbc.update("delete from opportunity_stage_log where tenant_id = 0");
        jdbc.update("delete from opportunity where tenant_id = 0");
        jdbc.update("delete from fin_expense where tenant_id = 0 and expense_no like 'IT-ROI-%'");
        jdbc.update("delete from sales_order where tenant_id = 0 and so_no like 'IT-ROI-%'");
        jdbc.update("delete from customer where tenant_id = 0");
        jdbc.update("delete from ai_task where tenant_id = 0 and skill_id = ?", ContactNameTranslations.SKILL_ID);
        jdbc.update("delete from user_basic where id = ?", OTHER_OWNER);
        removeAiConfig(0);
    }

    private String token(String username) {
        String token = jwtUtils.generateToken(Map.of("tenantId", 0), username, 3600);
        redis.opsForValue().set(RedisKeyConstants.TOKEN_PREFIX + token, "1");
        return token;
    }

    private MockHttpServletResponse perform(MockHttpServletRequestBuilder request, String token) throws Exception {
        request.header("Authorization", "Bearer " + token);
        return mvc.perform(request).andReturn().getResponse();
    }

    private JsonNode call(MockHttpServletRequestBuilder request, String token) throws Exception {
        return objectMapper.readTree(perform(request, token).getContentAsString(StandardCharsets.UTF_8));
    }

    private static MockHttpServletRequestBuilder json(MockHttpServletRequestBuilder b, String body) {
        return b.contentType(MediaType.APPLICATION_JSON).content(body);
    }

    private long register(String token, String body) throws Exception {
        JsonNode res = call(json(post(BASE), body), token);
        assertEquals(0, res.path("code").asInt(), res.toString());
        return res.path("data").path("id").asLong();
    }

    private static String lead(String contact, int channel, String date, String extra) {
        return "{\"contactName\":\"" + contact + "\",\"country\":\"germany\",\"sourceChannel\":" + channel
                + ",\"firstContactDate\":\"" + date + "\"" + extra + "}";
    }

    private JsonNode ok(JsonNode res) {
        assertEquals(0, res.path("code").asInt(), res.toString());
        return res.path("data");
    }

    @Test
    void register_namelessSocialLead_thenDuplicateWhatsappBlocked() throws Exception {
        loginAsAdmin("opp_admin");
        String admin = token("opp_admin");
        String today = LocalDate.now().toString();
        long id = register(admin, lead("John", 5, today, ",\"whatsapp\":\"+49 151 2345 6789\",\"demandSummary\":\"S7-1200 × 50\""));

        JsonNode detail = ok(call(get(BASE + "/" + id), admin));
        assertEquals("John", detail.path("customerName").asText());
        assertTrue(detail.path("customerNameMissing").asBoolean());
        assertEquals("S1", detail.path("stageCode").asText());
        assertEquals("Germany", detail.path("country").asText());
        assertEquals(1, detail.path("stageLogs").size());
        assertTrue(detail.path("opportunityCode").asText().startsWith("OPP"));
        assertEquals("", jdbc.queryForObject("select name from customer where id = ?", String.class,
                detail.path("customerId").asLong()));

        JsonNode dup = call(json(post(BASE), lead("Johnny", 1, today, ",\"whatsapp\":\"0049-151-23456789\"")), admin);
        assertEquals("CUSTOMER_DUPLICATE", dup.path("data").path("errorCode").asText(), dup.toString());
        assertEquals("该客户已存在（John，负责人 IT），老客户的新需求请新建询盘", dup.path("message").asText());

        // 已有客户在公海：提示上一任负责人与原因，可以认领（openspec feedback-1223-flow）
        long pooled = detail.path("customerId").asLong();
        Map<String, Object> before = jdbc.queryForMap("select owner_id, in_pool from customer where id = ?", pooled);
        jdbc.update("update customer set in_pool = 1, last_owner_id = owner_id, owner_id = 0, pool_reason = '长期无回复' where id = ?", pooled);
        JsonNode inPool = call(json(post(BASE), lead("Johnny", 1, today, ",\"whatsapp\":\"0049-151-23456789\"")), admin);
        assertEquals("该客户（John）在公海，上一任负责人：IT，放入原因：长期无回复", inPool.path("message").asText(), inPool.toString());
        assertEquals("whatsapp", inPool.path("data").path("detail").path("matchedBy").asText());
        assertTrue(inPool.path("data").path("detail").path("inPool").asBoolean());
        jdbc.update("update customer set in_pool = ?, owner_id = ?, last_owner_id = 0, pool_reason = '' where id = ?",
                before.get("in_pool"), before.get("owner_id"), pooled);
        assertEquals(1, jdbc.queryForObject("select count(*) from opportunity where tenant_id = 0", Integer.class));

        String tomorrow = LocalDate.now().plusDays(1).toString();
        assertEquals(400, perform(json(post(BASE), lead("Anna", 5, tomorrow, "")), admin).getStatus());
        assertEquals(400, perform(json(post(BASE), "{\"country\":\"germany\",\"sourceChannel\":5,\"firstContactDate\":\""
                + today + "\"}"), admin).getStatus(), "联系人名称必填");
    }

    @Test
    void register_whenAiNotConfigured_savesWithoutTranslation() throws Exception {
        removeAiConfig(0);
        loginAsAdmin("opp_admin");
        String admin = token("opp_admin");
        long id = register(admin, lead("John", 1, LocalDate.now().toString(), ",\"email\":\"john@a.com\""));

        assertTrue(id > 0);
        assertEquals(1, jdbc.queryForObject("select count(*) from opportunity where tenant_id = 0", Integer.class));
        assertEquals(0, jdbc.queryForObject("select count(*) from ai_task where tenant_id = 0 and skill_id = ?", Integer.class,
                ContactNameTranslations.SKILL_ID));
    }

    @Test
    void aliLevel_updateTimeOrder_contactNameTranslatedOnlyWhenEmpty() throws Exception {
        loginAsAdmin("opp_admin");
        String admin = token("opp_admin");
        String today = LocalDate.now().toString();
        long ali = register(admin, lead("John", 1, today, ",\"aliLevel\":\"L1+\",\"email\":\"john@a.com\""));
        long social = register(admin, lead("Anna", 5, today, ",\"aliLevel\":\"L2\",\"email\":\"anna@b.com\""));
        assertEquals("L1+", ok(call(get(BASE + "/" + ali), admin)).path("aliLevel").asText());
        assertEquals("", ok(call(get(BASE + "/" + social), admin)).path("aliLevel").asText(), "非阿里渠道不保存等级");
        JsonNode bad = call(json(post(BASE), lead("Max", 1, today, ",\"aliLevel\":\"L9\",\"email\":\"max@c.com\"")), admin);
        assertEquals("阿里等级不正确", bad.path("message").asText());

        // 列表按更新时间倒序：修改较早登记的那条后它排到最前
        jdbc.update("update opportunity set update_time = NOW() - INTERVAL 1 HOUR where tenant_id = 0");
        ok(call(json(put(BASE + "/" + ali), "{\"sourceChannel\":1,\"aliLevel\":\"L3\",\"firstContactDate\":\"" + today + "\"}"), admin));
        JsonNode list = ok(call(get(BASE + "/page"), admin)).path("records");
        assertEquals(ali, list.get(0).path("id").asLong());
        assertEquals("L3", list.get(0).path("aliLevel").asText());

        // 阿里等级带入客户资料：登记时写入，修改商机等级时同步
        long aliCustomer = jdbc.queryForObject("select customer_id from opportunity where id = ?", Long.class, ali);
        assertEquals("L3", jdbc.queryForObject("select ali_level from customer where id = ?", String.class, aliCustomer));
        long annaCustomer0 = jdbc.queryForObject("select customer_id from opportunity where id = ?", Long.class, social);
        assertEquals("", jdbc.queryForObject("select ali_level from customer where id = ?", String.class, annaCustomer0), "非阿里渠道不写");

        // 登记时提交了联系人名称翻译（客户中文名称、主联系人中文名各一个）；回调只填仍为空的中文名称
        assertEquals(4, jdbc.queryForObject("select count(*) from ai_task where tenant_id = 0 and skill_id = ?", Integer.class,
                ContactNameTranslations.SKILL_ID));
        long johnCustomer = jdbc.queryForObject("select customer_id from opportunity where id = ?", Long.class, ali);
        long annaCustomer = jdbc.queryForObject("select customer_id from opportunity where id = ?", Long.class, social);
        jdbc.update("update customer set name_cn = '安娜手填' where id = ?", annaCustomer);
        AiTaskDO task = new AiTaskDO();
        task.setTenantId(0);
        task.setSkillId(ContactNameTranslations.SKILL_ID);
        task.setStatus(AiTaskStatus.COMPLETED);
        task.setOutput("{\"items\":[{\"key\":\"" + AiTaskKeys.sign(String.valueOf(johnCustomer)) + "\",\"text\":\"约翰\"},"
                + "{\"key\":\"" + AiTaskKeys.sign(String.valueOf(annaCustomer)) + "\",\"text\":\"安娜\"}]}");
        // 真实回调按任务所属租户处理（AiTaskServiceImpl.handleCallback）
        TenantContext.runAs(task.getTenantId(), () -> contactNameTranslations.handle(task));
        assertEquals("约翰", jdbc.queryForObject("select name_cn from customer where id = ?", String.class, johnCustomer));
        assertEquals("安娜手填", jdbc.queryForObject("select name_cn from customer where id = ?", String.class, annaCustomer));
    }

    /**
     * BUS-013：编辑基本信息与阶段流转交错。B 已把商机推进到 S3 但还没提交，A 此时保存基本信息；
     * A 必须等 B 提交后按最新值处理，不能把阶段写回 S2、把「曾有效」清回 0。
     */
    @Test
    void editWhileStageChanging_keepsNewStageAndReachedValid() throws Exception {
        loginAsAdmin("opp_admin");
        String admin = token("opp_admin");
        String day = LocalDate.now().minusDays(1).toString();
        long id = register(admin, lead("Race", 2, day, ",\"email\":\"race@x.com\""));
        ok(call(json(post(BASE + "/" + id + "/stage"), "{\"toStage\":\"S2\"}"), admin));

        CountDownLatch bHoldsLock = new CountDownLatch(1);
        Thread b = new Thread(() -> tx.executeWithoutResult(s -> {
            jdbc.update("update opportunity set stage_code = 'S3', reached_valid = 1 where id = ?", id);
            bHoldsLock.countDown();
            try {
                Thread.sleep(800);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        }), "opp-stage-b");
        b.start();
        assertTrue(bHoldsLock.await(10, TimeUnit.SECONDS));
        ok(call(json(put(BASE + "/" + id), "{\"sourceChannel\":2,\"firstContactDate\":\"" + day
                + "\",\"demandSummary\":\"edited while moving\"}"), admin));
        b.join(10_000);

        JsonNode d = ok(call(get(BASE + "/" + id), admin));
        assertEquals("S3", d.path("stageCode").asText(), "编辑不能把阶段写回旧值");
        assertEquals(1, jdbc.queryForObject("select reached_valid from opportunity where id = ?", Integer.class, id));
        assertEquals("edited while moving", d.path("demandSummary").asText());
    }

    @Test
    void stageFlow_invalidLostWonReopen_andStats() throws Exception {
        loginAsAdmin("opp_admin");
        String admin = token("opp_admin");
        String day = LocalDate.now().minusDays(1).toString();
        long a = register(admin, lead("A", 2, day, ",\"email\":\"a@x.com\""));
        long b = register(admin, lead("B", 2, day, ",\"email\":\"b@x.com\""));
        long c = register(admin, lead("C", 1, day, ",\"email\":\"c@x.com\""));

        // A：S2 标无效
        ok(call(json(post(BASE + "/" + a + "/stage"), "{\"toStage\":\"S2\"}"), admin));
        ok(call(json(post(BASE + "/" + a + "/close"), "{\"result\":\"INVALID\",\"reason\":1,\"note\":\"只要报价单\"}"), admin));
        // B：推进到 S4，不能标无效；输单后重新打开回到 S4
        ok(call(json(post(BASE + "/" + b + "/stage"), "{\"toStage\":\"S4\"}"), admin));
        assertEquals("S3 及以后请标记为输单",
                call(json(post(BASE + "/" + b + "/close"), "{\"result\":\"INVALID\",\"reason\":1}"), admin).path("message").asText());
        assertEquals("收款到账后系统自动赢单",
                call(json(post(BASE + "/" + b + "/close"), "{\"result\":\"WON\"}"), admin).path("message").asText());
        ok(call(json(post(BASE + "/" + b + "/close"), "{\"result\":\"LOST\",\"reason\":15}"), admin));
        ok(call(post(BASE + "/" + b + "/reopen"), admin));
        JsonNode bd = ok(call(get(BASE + "/" + b), admin));
        assertEquals("S4", bd.path("stageCode").asText());
        assertEquals(4, bd.path("stageLogs").size(), "登记、推进、输单、重新打开");
        ok(call(json(post(BASE + "/" + b + "/close"), "{\"result\":\"LOST\",\"reason\":11}"), admin));
        // C：S7 也不能手动赢单；收款到账自动赢单（PaymentReceiptServiceImpl.confirm 调用 autoWin）
        ok(call(json(post(BASE + "/" + c + "/stage"), "{\"toStage\":\"S7\"}"), admin));
        assertEquals("收款到账后系统自动赢单",
                call(json(post(BASE + "/" + c + "/close"), "{\"result\":\"WON\"}"), admin).path("message").asText());
        Map<String, Object> cRow = jdbc.queryForMap("select tenant_id, customer_id from opportunity where id = ?", c);
        TenantContext.runAs(((Number) cRow.get("tenant_id")).intValue(),
                () -> opportunityService.autoWin(((Number) cRow.get("customer_id")).longValue(), "PI FWPI-IT-0001"));
        JsonNode cd = ok(call(get(BASE + "/" + c), admin));
        assertEquals("WON", cd.path("stageCode").asText());
        assertEquals("PI FWPI-IT-0001 收款到账，自动赢单",
                cd.path("stageLogs").get(0).path("note").asText(), "阶段记录最新的在前");

        JsonNode stats = ok(call(get(BASE + "/stats").param("from", day).param("to", day).param("groupBy", "channel"), admin));
        JsonNode mic = stats.path("rows").get(0);
        assertEquals("中国制造网", mic.path("label").asText());
        assertEquals(2, mic.path("total").asInt());
        assertEquals(1, mic.path("invalid").asInt());
        assertEquals(1, mic.path("valid").asInt(), "输单的 B 进入过 S4，仍计为有效");
        assertEquals(1, mic.path("lost").asInt());
        JsonNode sum = stats.path("summary");
        assertEquals(3, sum.path("total").asInt());
        assertEquals(2, sum.path("valid").asInt());
        assertEquals(1, sum.path("won").asInt());

        JsonNode byDate = ok(call(get(BASE + "/stats").param("from", day).param("to", day).param("groupBy", "date"), admin));
        assertEquals(day, byDate.path("rows").get(0).path("label").asText());

        JsonNode page = ok(call(get(BASE + "/page").param("stage", "CLOSED"), admin));
        assertEquals(3, page.path("total").asInt());
        assertEquals(1, ok(call(get(BASE + "/page").param("keyword", "b@x"), admin)).path("total").asInt());
    }

    /**
     * 12-04 反馈第 6 条：首次接触满 20 天还在进行中的商机自动结束（到过有效阶段的输单、没到过的无效，原因超期未确认），
     * 出现在「待补原因」；补原因后移出；超期结束的客户再付款，商机重新打开后自动赢单。满 19 天的不动。
     */
    @Test
    void autoClose_after20Days_fillReason_andPaymentStillWins() throws Exception {
        loginAsAdmin("opp_admin");
        String admin = token("opp_admin");
        LocalDate today = LocalDate.now();
        String old = today.minusDays(20).toString();
        long valid = register(admin, lead("V", 2, old, ",\"email\":\"v@x.com\""));
        long early = register(admin, lead("E", 2, old, ",\"email\":\"e@x.com\""));
        long paid = register(admin, lead("P", 2, old, ",\"email\":\"p@x.com\""));
        long fresh = register(admin, lead("F", 2, today.minusDays(19).toString(), ",\"email\":\"f@x.com\""));
        ok(call(json(post(BASE + "/" + valid + "/stage"), "{\"toStage\":\"S4\"}"), admin));
        ok(call(json(post(BASE + "/" + paid + "/stage"), "{\"toStage\":\"S4\"}"), admin));

        int[] closed = new int[1];
        TenantContext.runAs(0, () -> closed[0] = opportunityService.autoCloseDue(today, null));
        assertEquals(3, closed[0]);
        JsonNode vd = ok(call(get(BASE + "/" + valid), admin));
        assertEquals("LOST", vd.path("stageCode").asText());
        assertEquals("超期未确认", vd.path("closeReasonLabel").asText());
        assertTrue(vd.path("pendingReason").asBoolean());
        assertEquals("系统", vd.path("stageLogs").get(0).path("operator").asText());
        assertEquals("INVALID", ok(call(get(BASE + "/" + early), admin)).path("stageCode").asText(), "没到过有效阶段的记无效");
        JsonNode fd = ok(call(get(BASE + "/" + fresh), admin));
        assertEquals("S1", fd.path("stageCode").asText(), "满 19 天的不动");
        assertEquals(today.plusDays(1).toString(), fd.path("autoCloseOn").asText());
        TenantContext.runAs(0, () -> closed[0] = opportunityService.autoCloseDue(today, null));
        assertEquals(0, closed[0], "再跑一次不重复处理");

        assertEquals(3, ok(call(get(BASE + "/page").param("stage", "PENDING_REASON"), admin)).path("total").asInt());
        assertEquals(3, ok(call(get(BASE + "/summary"), admin)).path("pendingReason").asInt());

        // 补原因：输单只能选输单原因；补完移出待补原因，阶段不变
        assertEquals("请选择输单原因",
                call(json(post(BASE + "/" + valid + "/fill-reason"), "{\"result\":\"LOST\",\"reason\":1}"), admin).path("message").asText());
        ok(call(json(post(BASE + "/" + valid + "/fill-reason"), "{\"result\":\"LOST\",\"reason\":15,\"note\":\"价格高\"}"), admin));
        JsonNode vd2 = ok(call(get(BASE + "/" + valid), admin));
        assertEquals("LOST", vd2.path("stageCode").asText());
        assertEquals(15, vd2.path("closeReason").asInt());
        assertFalse(vd2.path("pendingReason").asBoolean());
        assertEquals("这条商机不需要补原因，请刷新后再试",
                call(json(post(BASE + "/" + valid + "/fill-reason"), "{\"result\":\"LOST\",\"reason\":15}"), admin).path("message").asText());
        ok(call(json(post(BASE + "/" + early + "/fill-reason"), "{\"result\":\"INVALID\",\"reason\":1}"), admin));

        // 超期结束、还没补原因的 P 收到客户付款：重新打开后自动赢单
        long pCustomer = jdbc.queryForObject("select customer_id from opportunity where id = ?", Long.class, paid);
        TenantContext.runAs(0, () -> opportunityService.autoWin(pCustomer, "订单 SO-IT-1"));
        JsonNode pd = ok(call(get(BASE + "/" + paid), admin));
        assertEquals("WON", pd.path("stageCode").asText());
        assertEquals(0, pd.path("closeReason").asInt());
        assertEquals(0, ok(call(get(BASE + "/page").param("stage", "PENDING_REASON"), admin)).path("total").asInt());
    }

    /**
     * 起算超过 60 天的历史商机记「历史超期」，不进待补原因，付款照样自动赢单；
     * 重新打开的商机从重新打开当天重新算 20 天，当晚不会又被自动结束。
     */
    @Test
    void autoClose_historyNotPending_reopenRestartsClock() throws Exception {
        loginAsAdmin("opp_admin");
        String admin = token("opp_admin");
        LocalDate today = LocalDate.now();
        long hist = register(admin, lead("H", 2, today.minusDays(61).toString(), ",\"email\":\"h@x.com\""));
        long edge = register(admin, lead("G", 2, today.minusDays(60).toString(), ",\"email\":\"g@x.com\""));
        long paid = register(admin, lead("HP", 2, today.minusDays(200).toString(), ",\"email\":\"hp@x.com\""));
        ok(call(json(post(BASE + "/" + hist + "/stage"), "{\"toStage\":\"S4\"}"), admin));

        int[] closed = new int[1];
        TenantContext.runAs(0, () -> closed[0] = opportunityService.autoCloseDue(today, null));
        assertEquals(3, closed[0]);
        JsonNode hd = ok(call(get(BASE + "/" + hist), admin));
        assertEquals("LOST", hd.path("stageCode").asText());
        assertEquals("历史超期", hd.path("closeReasonLabel").asText());
        assertFalse(hd.path("pendingReason").asBoolean());
        assertTrue(ok(call(get(BASE + "/" + edge), admin)).path("pendingReason").asBoolean(), "满 60 天的仍要补原因");
        assertEquals(1, ok(call(get(BASE + "/summary"), admin)).path("pendingReason").asInt());

        long hpCustomer = jdbc.queryForObject("select customer_id from opportunity where id = ?", Long.class, paid);
        TenantContext.runAs(0, () -> opportunityService.autoWin(hpCustomer, "订单 SO-IT-2"));
        assertEquals("WON", ok(call(get(BASE + "/" + paid), admin)).path("stageCode").asText());

        // 业务员说客户还在谈，重新打开：从今天起算，当晚不再自动结束
        ok(call(post(BASE + "/" + hist + "/reopen"), admin));
        TenantContext.runAs(0, () -> closed[0] = opportunityService.autoCloseDue(today, null));
        assertEquals(0, closed[0]);
        JsonNode rd = ok(call(get(BASE + "/" + hist), admin));
        assertEquals("S4", rd.path("stageCode").asText());
        assertEquals(today.plusDays(20).toString(), rd.path("autoCloseOn").asText());
        TenantContext.runAs(0, () -> closed[0] = opportunityService.autoCloseDue(today.plusDays(20), null));
        assertEquals(1, closed[0]);
        JsonNode rd2 = ok(call(get(BASE + "/" + hist), admin));
        assertTrue(rd2.path("pendingReason").asBoolean(), "重新打开后再超期的要补原因");
    }

    /**
     * 12-04 反馈第 7 条：渠道投入产出。年费按分摊月数平摊（尾差在最后一个月），平台费没指定渠道的列「未分渠道」；
     * 商机按首次接触月份归属；客户首次接触起 12 个月内的订单（含复购）算这个渠道，超过 12 个月的不算。
     */
    @Test
    void channelRoi_costSpread_ordersWithin12Months() throws Exception {
        loginAsAdmin("opp_admin");
        String admin = token("opp_admin");
        int year = LocalDate.now().getYear() - 1;
        long a = register(admin, lead("RA", 2, year + "-01-10", ",\"email\":\"ra@x.com\""));
        register(admin, lead("RB", 2, year + "-03-02", ",\"email\":\"rb@x.com\""));
        jdbc.update("insert into fin_expense (tenant_id, expense_no, name, category, amortize_months, source_channel, occur_date,"
                + " currency_code, amount, exchange_rate, amount_cny, status) values (0, 'IT-ROI-1', '中国制造网年费', 'PLATFORM', 12, 2, ?,"
                + " 'CNY', 63800, 1, 63800, 1)", LocalDate.of(year, 1, 5));
        jdbc.update("insert into fin_expense (tenant_id, expense_no, name, category, amortize_months, source_channel, occur_date,"
                + " currency_code, amount, exchange_rate, amount_cny, status) values (0, 'IT-ROI-2', '推广', 'MARKETING', 1, 0, ?,"
                + " 'CNY', 1200, 1, 1200, 1)", LocalDate.of(year, 2, 1));
        long customer = jdbc.queryForObject("select customer_id from opportunity where id = ?", Long.class, a);
        for (String[] so : new String[][] {{"IT-ROI-1", year + "-02-01"}, {"IT-ROI-2", year + "-12-20"}, {"IT-ROI-3", (year + 1) + "-01-10"}}) {
            jdbc.update("insert into sales_order (tenant_id, so_no, sales_date, customer_id, currency_code, exchange_rate,"
                    + " total_amount, total_amount_cny, status) values (0, ?, ?, ?, 'CNY', 1, 1000, 1000, 1)", so[0], so[1], customer);
        }

        JsonNode roi = ok(call(get(BASE + "/roi").param("year", String.valueOf(year)), admin));
        JsonNode mic = null;
        JsonNode unassigned = null;
        for (JsonNode r : roi.path("rows")) {
            if ("2".equals(r.path("key").asText())) mic = r;
            if ("unassigned".equals(r.path("key").asText())) unassigned = r;
        }
        assertEquals("中国制造网", mic.path("label").asText());
        assertEquals(0, new BigDecimal("63800").compareTo(mic.path("cost").decimalValue()));
        assertEquals(0, new BigDecimal("5316.67").compareTo(mic.path("months").get(0).path("cost").decimalValue()));
        assertEquals(0, new BigDecimal("5316.63").compareTo(mic.path("months").get(11).path("cost").decimalValue()), "尾差在最后一个月");
        assertEquals(2, mic.path("opportunities").asInt());
        assertEquals(1, mic.path("months").get(0).path("opportunities").asInt());
        assertEquals(1, mic.path("months").get(2).path("opportunities").asInt());
        assertEquals(2, mic.path("orders").asInt(), "12 个月内两单（含复购）；下一年 1 月 10 日的那单超过 12 个月不算");
        assertEquals(2, mic.path("months").get(0).path("orders").asInt(), "订单归到商机首次接触的 1 月");
        assertEquals(0, mic.path("profit").decimalValue().divide(mic.path("cost").decimalValue(), 2, java.math.RoundingMode.HALF_UP)
                .compareTo(mic.path("roi").decimalValue()));
        assertEquals("未分渠道", unassigned.path("label").asText());
        assertEquals(0, new BigDecimal("1200").compareTo(unassigned.path("cost").decimalValue()));
        assertEquals("unassigned", roi.path("rows").get(roi.path("rows").size() - 1).path("key").asText(), "未分渠道在最后");
        assertEquals(0, new BigDecimal("65000").compareTo(roi.path("summary").path("cost").decimalValue()));
        assertEquals(2, roi.path("summary").path("orders").asInt());
    }

    /** 12-15 反馈第 3、5 条（feedback-1215）：登记时带地址；中国制造网 RFQ 单列，不分摊中国制造网的投入 */
    @Test
    void register_withAddress_andMicRfqChannelSeparate() throws Exception {
        loginAsAdmin("opp_admin");
        String admin = token("opp_admin");
        String today = LocalDate.now().toString();
        long id = register(admin, lead("Max", 2, today, ",\"email\":\"max@x.com\",\"address\":\" Hauptstrasse 5, 10115 Berlin \""));
        long customer = jdbc.queryForObject("select customer_id from opportunity where id = ?", Long.class, id);
        assertEquals("Hauptstrasse 5, 10115 Berlin", jdbc.queryForObject("select address from customer where id = ?", String.class, customer));
        assertEquals(400, perform(json(post(BASE), lead("Lin", 2, today, ",\"address\":\"柏林主街 5 号\"")), admin).getStatus(),
                "地址要英文");

        int rfq = Integer.parseInt(jdbc.queryForObject("select item_value from dict_item where item_code = 'MADE_IN_CHINA_RFQ'"
                + " and tenant_id = 0", String.class));
        register(admin, lead("Rfq", rfq, today, ",\"email\":\"rfq@x.com\""));
        jdbc.update("insert into fin_expense (tenant_id, expense_no, name, category, amortize_months, source_channel, occur_date,"
                + " currency_code, amount, exchange_rate, amount_cny, status) values (0, 'IT-RFQ-1', '中国制造网年费', 'PLATFORM', 1, 2, ?,"
                + " 'CNY', 3000, 1, 3000, 1)", LocalDate.now());
        JsonNode roi = ok(call(get(BASE + "/roi").param("year", String.valueOf(LocalDate.now().getYear())), admin));
        JsonNode mic = null;
        JsonNode micRfq = null;
        for (JsonNode r : roi.path("rows")) {
            if ("2".equals(r.path("key").asText())) mic = r;
            if (String.valueOf(rfq).equals(r.path("key").asText())) micRfq = r;
        }
        assertEquals(1, mic.path("opportunities").asInt());
        assertEquals(0, new BigDecimal("3000").compareTo(mic.path("costPerOpportunity").decimalValue()), "RFQ 不摊低中国制造网的商机成本");
        assertEquals("中国制造网 RFQ", micRfq.path("label").asText());
        assertEquals(1, micRfq.path("opportunities").asInt());
        assertTrue(micRfq.path("costPerOpportunity").isNull() || micRfq.path("costPerOpportunity").isMissingNode());
    }

    /** UI-103：关键词也能搜商机编号和客户编号（列表显示了这两个编号，之前只匹配客户名称、联系人、邮箱、WhatsApp） */
    @Test
    void page_keywordMatchesOpportunityAndCustomerCode() throws Exception {
        loginAsAdmin("opp_admin");
        String admin = token("opp_admin");
        String day = LocalDate.now().toString();
        long a = register(admin, lead("Kim", 2, day, ",\"email\":\"kim@x.com\""));
        register(admin, lead("Lee", 2, day, ",\"email\":\"lee@x.com\""));
        String code = ok(call(get(BASE + "/" + a), admin)).path("opportunityCode").asText();
        String customerCode = jdbc.queryForObject(
                "select c.customer_code from customer c join opportunity o on o.customer_id = c.id where o.id = ?", String.class, a);

        JsonNode byCode = ok(call(get(BASE + "/page").param("keyword", code), admin));
        assertEquals(1, byCode.path("total").asInt(), "按商机编号搜到这一条");
        assertEquals(a, byCode.path("records").get(0).path("id").asLong());
        assertEquals(1, ok(call(get(BASE + "/page").param("keyword", " " + code.toLowerCase() + " "), admin)).path("total").asInt(),
                "编号不分大小写、去掉首尾空格");
        assertEquals(1, ok(call(get(BASE + "/page").param("keyword", customerCode), admin)).path("total").asInt(), "按客户编号");
        assertEquals(1, ok(call(get(BASE + "/page").param("keyword", "kim@x"), admin)).path("total").asInt(), "原有的邮箱搜索不变");
        assertEquals(0, ok(call(get(BASE + "/page").param("keyword", "OPP19990101999"), admin)).path("total").asInt());
    }

    @Test
    void delete_onlyWithoutLinkedInquiries_keepsCustomer_needsButton() throws Exception {
        loginAsAdmin("opp_admin");
        String admin = token("opp_admin");
        String today = LocalDate.now().toString();
        long lone = register(admin, lead("Lone", 5, today, ",\"email\":\"lone@x.com\""));
        long customerId = ok(call(get(BASE + "/" + lone), admin)).path("customerId").asLong();
        ok(call(delete(BASE + "/" + lone), admin));
        assertEquals("商机不存在", call(get(BASE + "/" + lone), admin).path("message").asText());
        assertEquals(1, jdbc.queryForObject("select count(*) from opportunity where id = ? and deleted_at is not null", Integer.class, lone), "软删除");
        assertEquals(1, jdbc.queryForObject("select count(*) from customer where id = ? and deleted_at is null", Integer.class, customerId), "客户档案保留");

        long linked = register(admin, lead("Linked", 5, today, ",\"email\":\"linked@x.com\""));
        long linkedCustomer = ok(call(get(BASE + "/" + linked), admin)).path("customerId").asLong();
        long inquiryId = ok(call(json(post("/api/v1/inquiry/customer-inquiries"), "{\"customerId\":" + linkedCustomer
                + ",\"source\":1,\"rawContent\":\"rfq\",\"opportunityId\":" + linked + "}"), admin)).path("id").asLong();
        assertEquals("这条商机已有关联的询盘，不能删除", call(delete(BASE + "/" + linked), admin).path("message").asText());
        jdbc.update("update customer_inquiry set deleted_at = now() where id = ?", inquiryId);
        ok(call(delete(BASE + "/" + linked), admin));

        long own = register(admin, lead("Own", 5, today, ",\"email\":\"own2@x.com\""));
        jdbc.update("update opportunity set owner_id = ? where id = ?", SELF, own);
        loginWithResources("opp_editor", MENU, RES_EDIT);
        assertEquals(403, perform(delete(BASE + "/" + own), token("opp_editor")).getStatus(), "没有删除按钮权限");
    }

    /** audit BUS-055：删除商机后跟进对象随即移出商机成交，不等夜间核对 */
    @Test
    void delete_closesFollowupItemImmediately() throws Exception {
        loginAsAdmin("opp_admin");
        String admin = token("opp_admin");
        long id = register(admin, lead("Gone", 5, LocalDate.now().toString(), ",\"email\":\"gone@x.com\""));
        String open = "select count(*) from followup_item where tenant_id = 0 and board = 2 and target_type = 1 and target_id = ?"
                + " and closed_at is null";
        assertEquals(1, jdbc.queryForObject(open, Integer.class, id), "登记后出现在商机成交");
        ok(call(delete(BASE + "/" + id), admin));
        assertEquals(0, jdbc.queryForObject(open, Integer.class, id), "删除后跟进对象随即结束");
    }

    /** audit UI-068：输单弹窗显示的培育天数取租户参数，与实际激活日期一致 */
    @Test
    void detail_returnsTenantNurtureDefaultDays_matchingCloseNurtureDate() throws Exception {
        loginAsAdmin("opp_admin");
        String admin = token("opp_admin");
        String key = "sales.followup.nurture.default-days";
        String before = jdbc.queryForObject("select config_value from sys_config where tenant_id = 0 and config_key = ?",
                String.class, key);
        jdbc.update("update sys_config set config_value = '30' where tenant_id = 0 and config_key = ?", key);
        try {
            long id = register(admin, lead("Nurture", 5, LocalDate.now().toString(), ",\"email\":\"nurture@x.com\""));
            ok(call(json(post(BASE + "/" + id + "/stage"), "{\"toStage\":\"S3\"}"), admin));
            assertEquals(30, ok(call(get(BASE + "/" + id), admin)).path("nurtureDefaultDays").asInt());
            ok(call(json(post(BASE + "/" + id + "/close"), "{\"result\":\"LOST\",\"reason\":15,\"nurture\":true}"), admin));
            assertEquals(java.sql.Date.valueOf(LocalDate.now().plusDays(30)), jdbc.queryForObject(
                    "select nurture_until from followup_item where tenant_id = 0 and target_type = 1 and target_id = ?",
                    java.sql.Date.class, id), "实际激活日期与弹窗提示一致");
        } finally {
            jdbc.update("update sys_config set config_value = ? where tenant_id = 0 and config_key = ?", before, key);
        }
    }

    @Test
    void selfScope_andPermissions() throws Exception {
        loginAsAdmin("opp_admin");
        String admin = token("opp_admin");
        String today = LocalDate.now().toString();
        long own = register(admin, lead("Own", 5, today, ",\"email\":\"own@x.com\""));
        long others = register(admin, lead("Others", 5, today, ",\"email\":\"others@x.com\""));
        jdbc.update("update opportunity set owner_id = ? where id = ?", SELF, own);
        jdbc.update("update opportunity set owner_id = ? where id = ?", OTHER_OWNER, others);

        loginWithResources("opp_staff", MENU, MENU_STATS);
        String staff = token("opp_staff");
        JsonNode page = ok(call(get(BASE + "/page"), staff));
        assertEquals(1, page.path("total").asInt());
        assertEquals(own, page.path("records").get(0).path("id").asLong());
        assertEquals("商机不存在", call(get(BASE + "/" + others), staff).path("message").asText());
        assertEquals(1, ok(call(get(BASE + "/stats").param("from", today).param("to", today), staff)).path("summary").path("total").asInt());
        assertEquals(403, perform(json(post(BASE), lead("X", 5, today, "")), staff).getStatus(), "没有登记按钮权限");
        assertEquals(403, perform(json(post(BASE + "/" + own + "/stage"), "{\"toStage\":\"S2\"}"), staff).getStatus());

        loginWithResources("opp_nomenu", RES_EDIT);
        assertEquals(403, perform(get(BASE + "/page"), token("opp_nomenu")).getStatus(), "查看要求能访问商机列表菜单");

        loginWithResources("opp_liststaff", MENU);
        assertEquals(403, perform(get(BASE + "/stats").param("from", today).param("to", today), token("opp_liststaff")).getStatus(),
                "统计要求能访问商机统计菜单");
    }

    @Test
    void attachments_uploadRegisterDownload() throws Exception {
        loginAsAdmin("opp_admin");
        String admin = token("opp_admin");
        byte[] png = {(byte) 0x89, 'P', 'N', 'G', 1, 2, 3};
        JsonNode pdf = call(multipart(BASE + "/attachments").file(new MockMultipartFile("file", "需求.pdf",
                "application/pdf", "%PDF-1.4".getBytes(StandardCharsets.US_ASCII))), admin);
        assertEquals("只支持图片（JPG、PNG）和 Excel", pdf.path("message").asText());
        JsonNode up = ok(call(multipart(BASE + "/attachments").file(new MockMultipartFile("file", "询价.png", "image/png", png)), admin));
        String key = up.path("fileKey").asText();
        assertTrue(key.startsWith("tenant/0/opportunity/"), key);

        long id = register(admin, lead("Pic", 5, LocalDate.now().toString(), ",\"email\":\"pic@x.com\",\"attachments\":[{\"fileName\":\"询价.png\",\"fileKey\":\""
                + key + "\"}]"));
        JsonNode att = ok(call(get(BASE + "/" + id), admin)).path("attachments").get(0);
        assertEquals("询价.png", att.path("fileName").asText());
        assertFalse(att.has("fileKey"));
        String url = ok(call(get(BASE + "/" + id + "/attachments/" + att.path("id").asLong() + "/url"), admin)).path("url").asText();
        MockHttpServletResponse dl = mvc.perform(get(java.net.URI.create(url))).andReturn().getResponse();
        assertEquals(200, dl.getStatus());
        assertEquals("image/png", dl.getContentType());
        assertEquals(att.path("fileSize").asLong(), dl.getContentAsByteArray().length);

        JsonNode forged = call(json(put(BASE + "/" + id), "{\"sourceChannel\":5,\"firstContactDate\":\"" + LocalDate.now()
                + "\",\"attachments\":[{\"fileKey\":\"supplier/0/202609/" + "a".repeat(32) + ".png\"}]}"), admin);
        assertEquals("附件不存在，请重新上传", forged.path("message").asText());
    }

    @Test
    void createInquiryFromOpportunity_linksBothWays() throws Exception {
        loginAsAdmin("opp_admin");
        String admin = token("opp_admin");
        String key = ok(call(multipart(BASE + "/attachments").file(new MockMultipartFile("file", "bom.csv", "text/csv",
                "model,qty\n6ES7,50".getBytes(StandardCharsets.UTF_8))), admin)).path("fileKey").asText();
        long id = register(admin, lead("Conv", 5, LocalDate.now().toString(), ",\"email\":\"conv@x.com\",\"attachments\":[{\"fileName\":\"bom.csv\",\"fileKey\":\""
                + key + "\"}]"));
        JsonNode opp = ok(call(get(BASE + "/" + id), admin));
        long customerId = opp.path("customerId").asLong();
        long attId = opp.path("attachments").get(0).path("id").asLong();

        String inquiryBase = "/api/v1/inquiry/customer-inquiries";
        JsonNode options = ok(call(get(inquiryBase + "/opportunity-options").param("customerId", String.valueOf(customerId)), admin));
        assertEquals(1, options.size(), "新建询盘时可关联这个客户进行中的商机");
        assertEquals(id, options.get(0).path("id").asLong());
        assertEquals("bom.csv", options.get(0).path("attachments").get(0).path("fileName").asText());
        JsonNode copied = ok(call(json(post(inquiryBase + "/attachments/from-opportunity"),
                "{\"opportunityId\":" + id + ",\"attachmentId\":" + attId + "}"), admin));
        assertTrue(copied.path("fileKey").asText().startsWith("tenant/0/inquiry/"), copied.toString());

        JsonNode wrong = call(json(post(inquiryBase), "{\"customerId\":" + (customerId + 999) + ",\"source\":2,\"opportunityId\":" + id + "}"), admin);
        assertFalse(wrong.path("code").asInt() == 0, "客户不存在或与商机不一致都应拒绝");

        long inquiryId = ok(call(json(post(inquiryBase), "{\"customerId\":" + customerId + ",\"source\":2,\"attachments\":[{\"fileKey\":\""
                + copied.path("fileKey").asText() + "\",\"fileName\":\"bom.csv\"}],\"opportunityId\":" + id + "}"), admin)).path("id").asLong();
        JsonNode detail = ok(call(get(inquiryBase + "/" + inquiryId), admin));
        JsonNode inquiry = detail.path("inquiry");
        assertEquals(opp.path("opportunityCode").asText(), detail.path("opportunityCode").asText());
        assertEquals("有效商机", detail.path("opportunityStageName").asText());
        assertEquals("bom.csv", detail.path("attachments").get(0).path("fileName").asText());
        JsonNode after = ok(call(get(BASE + "/" + id), admin));
        assertEquals(inquiryId, after.path("inquiries").get(0).path("id").asLong());
        assertEquals("S3", after.path("stageCode").asText(), "S1 创建询盘后自动推进到 S3");
        JsonNode autoLog = after.path("stageLogs").get(0);
        assertEquals(2, after.path("stageLogs").size(), "登记、自动推进");
        assertTrue(autoLog.path("note").asText().startsWith("创建询盘单 " + inquiry.path("inquiryCode").asText()), autoLog.toString());

        // 已在有效阶段：再建询盘不改阶段
        ok(call(json(post(BASE + "/" + id + "/stage"), "{\"toStage\":\"S4\"}"), admin));
        ok(call(json(post(inquiryBase), "{\"customerId\":" + customerId + ",\"source\":1,\"rawContent\":\"追加 10 台\",\"opportunityId\":" + id + "}"), admin));
        assertEquals("S4", ok(call(get(BASE + "/" + id), admin)).path("stageCode").asText());

        // 已结束：不能再从商机创建询盘，询盘也不会写入
        ok(call(json(post(BASE + "/" + id + "/close"), "{\"result\":\"LOST\",\"reason\":11}"), admin));
        JsonNode closed = call(json(post(inquiryBase), "{\"customerId\":" + customerId + ",\"source\":1,\"rawContent\":\"x\",\"opportunityId\":" + id + "}"), admin);
        assertEquals("商机已结束，不能再创建询盘；老客户的新需求请在询盘单列表新建", closed.path("message").asText());
        assertEquals(0, ok(call(get(inquiryBase + "/opportunity-options").param("customerId", String.valueOf(customerId)), admin)).size(),
                "已结束的商机不再列出");
        assertEquals(2, jdbc.queryForObject("select count(*) from customer_inquiry where opportunity_id = ?", Integer.class, id));
    }
}
