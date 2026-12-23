package com.zhul.erp.modules.inquiry;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.inquiry.customerinquiry.service.AutoConfirmJob;
import com.zhul.erp.modules.inquiry.customerinquiry.service.CustomerInquiryService;
import com.zhul.erp.modules.inquiry.support.PriceKeys;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.core.context.SecurityContextHolder;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** 询盘到时自动确认（spec inquiry/inquiry-intake「到时自动确认」）：设置、排期、系统确认、只提醒的情况、顺延、后台任务 */
class InquiryAutoConfirmContractTest extends InquiryContractSupport {

    private static final long ADMIN_ID = 99000002L;
    private static final int OTHER_TENANT = 9008;
    private static final int BTN_AUTO_CONFIRM = 110269;
    private static final String SETTING = INQ + "/auto-confirm";

    @Autowired private CustomerInquiryService service;
    @Autowired private AutoConfirmJob job;
    @Autowired private PriceKeys priceKeys;
    @Autowired private PlatformTransactionManager txManager;

    private String admin;

    @BeforeEach
    void setUp() {
        clean();
        loginAsAdmin("it_auto_admin");
        admin = token("it_auto_admin");
    }

    @AfterEach
    void clean() {
        jdbc.update("update sys_config set config_value = '0' where tenant_id = 0 and config_key = 'inquiry.confirm.auto-hours'");
        jdbc.update("delete from sys_config where tenant_id = ? and config_key = 'inquiry.confirm.auto-hours'", OTHER_TENANT);
        jdbc.update("delete from customer_inquiry where tenant_id = ?", OTHER_TENANT);
        jdbc.update("delete from notification where node_code in ('INQUIRY_AUTO_CONFIRMED', 'INQUIRY_UNCONFIRMED')");
        jdbc.update("delete from ai_task where output like '%it-auto%'");
    }

    // ---------------------------------------------------------------- 设置

    @Test
    void setting_acceptsZeroToSeventyTwo_andNeedsPermission() throws Exception {
        assertEquals(0, ok(call(get(SETTING), admin)).path("hours").asInt(), "默认关闭");
        assertEquals(72, ok(call(json(put(SETTING), "{\"hours\":72}"), admin)).path("hours").asInt());
        assertEquals(1, ok(call(json(put(SETTING), "{\"hours\":1}"), admin)).path("hours").asInt());
        for (String bad : new String[] {"73", "-1", "null"}) {
            assertTrue(call(json(put(SETTING), "{\"hours\":" + bad + "}"), admin).path("code").asInt() != 0, bad);
        }
        assertEquals(1, ok(call(get(SETTING), admin)).path("hours").asInt(), "填错时不改");
        assertEquals(0, ok(call(json(put(SETTING), "{\"hours\":0}"), admin)).path("hours").asInt());

        loginWithResources("it_auto_staff", MENU_INQUIRY);
        String staff = token("it_auto_staff");
        assertEquals(0, ok(call(get(SETTING), staff)).path("hours").asInt(), "没有按钮权限也能看到当前设置");
        assertEquals(403, perform(json(put(SETTING), "{\"hours\":2}"), staff).getStatus());
        loginWithResources("it_auto_staff", MENU_INQUIRY, BTN_AUTO_CONFIRM);
        assertEquals(2, ok(call(json(put(SETTING), "{\"hours\":2}"), token("it_auto_staff"))).path("hours").asInt());
    }

    @Test
    void setting_isPerTenant() throws Exception {
        hours(3);
        TenantContext.runAs(OTHER_TENANT, () -> {
            assertEquals(3, service.autoConfirmHours(), "没改过时用平台的默认值");
            service.setAutoConfirmHours(5);
            assertEquals(5, service.autoConfirmHours());
        });
        assertEquals("3", jdbc.queryForObject("select config_value from sys_config where tenant_id = 0 and config_key = 'inquiry.confirm.auto-hours'", String.class));
        assertEquals("5", jdbc.queryForObject("select config_value from sys_config where tenant_id = ? and config_key = 'inquiry.confirm.auto-hours'",
                String.class, OTHER_TENANT));
    }

    @Test
    void closingSetting_clearsWaitingInquiries_onlyLaterParsesAreScheduled() throws Exception {
        long before = parsed(good("ITA-100"));
        assertNull(at(before), "没开启时不排期");
        hours(2);
        assertNull(at(before), "开启前已解析的不自动确认");
        long id = parsed(good("ITA-101"));
        long minutes = ChronoUnit.MINUTES.between(LocalDateTime.now(), at(id));
        assertTrue(minutes >= 118 && minutes <= 120, "解析完成后 2 小时：" + minutes);
        assertNotNull(ok(call(get(INQ + "/" + id + "/draft"), admin)).path("autoConfirmAt").textValue());

        ok(call(json(put(SETTING), "{\"hours\":0}"), admin));
        assertNull(at(id));
        assertFalse(ok(call(get(INQ + "/" + id + "/draft"), admin)).hasNonNull("autoConfirmAt"));
    }

    // ---------------------------------------------------------------- 系统确认

    @Test
    void due_confirmsWithDraftDefaults_oldHistoryPriceGoesToSourcing() throws Exception {
        hours(1);
        long fresh = quote("ITA-90", 90);
        quote("ITA-91", 91);
        long id = parsed(group("Siemens", item("ITA-90", 1, 2), item("ITA-91", 1, 1), item("ITA-NEW", 1, 4)));
        job.confirmDue();
        assertEquals(3, status(id), "没到时间不确认");

        due(id);
        runJobWithoutLogin();
        assertEquals(5, status(id));
        Map<String, Object> q = jdbc.queryForMap("select auto_confirmed, auto_confirm_at, total_item_count, total_quantity, priced_item_count, "
                + "total_order_count from customer_inquiry where id = ?", id);
        assertEquals(1, ((Number) q.get("auto_confirmed")).intValue());
        assertEquals(3, ((Number) q.get("total_item_count")).intValue());
        assertEquals(7, ((Number) q.get("total_quantity")).intValue());
        assertEquals(1, ((Number) q.get("priced_item_count")).intValue(), "90 天内的历史价复用");
        assertEquals(1, ((Number) q.get("total_order_count")).intValue());
        assertEquals(List.of("ITA-91", "ITA-NEW"), jdbc.queryForList("select confirmed_model from inquiry_item where customer_inquiry_id = ? "
                + "and sourcing_task_id is not null order by line_no", String.class, id), "超过 90 天的历史价改为待询价");
        assertEquals(fresh, jdbc.queryForObject("select selected_quote_id from inquiry_item where customer_inquiry_id = ? and confirmed_model = 'ITA-90'", Long.class, id));

        JsonNode vo = ok(call(get(INQ + "/" + id), admin)).path("inquiry");
        assertTrue(vo.path("autoConfirmed").asBoolean());
        assertNotNull(vo.path("autoConfirmedAt").textValue());
        assertEquals(1, notices("INQUIRY_AUTO_CONFIRMED", id));

        runJobWithoutLogin();
        assertEquals(3, jdbc.queryForObject("select count(*) from inquiry_item where customer_inquiry_id = ?", Integer.class, id), "不重复确认");
    }

    @Test
    void manualConfirm_clearsSchedule_andIsNotMarkedAuto() throws Exception {
        hours(1);
        long id = parsed(good("ITA-200"));
        manual(id, "ITA-200");
        assertNull(at(id));
        assertFalse(ok(call(get(INQ + "/" + id), admin)).path("inquiry").path("autoConfirmed").asBoolean());
        runJobWithoutLogin();
        assertEquals(0, notices("INQUIRY_AUTO_CONFIRMED", id));
    }

    // ---------------------------------------------------------------- 只提醒

    @Test
    void blocked_remindsOwnerOnce_andTodoClosesAfterConfirm() throws Exception {
        hours(1);
        long id = parsed(group("Siemens", item("ITA-300", 3, 1), item("ITA-301", 4, 1), item("ITA-302", 2, 1)));
        assertEquals("有 2 个型号待核实", ok(call(get(INQ + "/" + id + "/draft"), admin)).path("autoConfirmBlock").asText());
        due(id);
        runJobWithoutLogin();
        assertEquals(3, status(id));
        assertNull(at(id), "同一次解析只提醒一次");
        assertEquals("有 2 个型号待核实", jdbc.queryForObject("select content from notification where node_code = 'INQUIRY_UNCONFIRMED' and recipient_id = ?",
                String.class, ADMIN_ID));
        runJobWithoutLogin();
        assertEquals(1, notices("INQUIRY_UNCONFIRMED", id));
        assertTrue(openTodo(), "确认前是待办");

        manual(id, "ITA-300");
        assertFalse(openTodo(), "确认后待办自动处理");
    }

    @Test
    void blocked_reasons() throws Exception {
        hours(1);
        assertBlocked("{\"groups\":[],\"note\":\"it-auto\"}", "没有解析出型号");
        assertBlocked("{\"groups\":[" + groupJson("Siemens", item("ITA-1", 1, 1)) + "],\"unparsed\":[{\"file\":\"a.xlsx\",\"reason\":\"it-auto\"}]}",
                "有内容没有解析出来");
        assertBlocked(group("", item("ITA-1", 1, 1)), "第 1 行请填写品牌");
        assertBlocked(group("Siemens", item("ITA-1", 1, 1), item("---", 1, 1)), "第 2 行型号无效");
        assertBlocked(group("Siemens", IntStream.rangeClosed(1, 501).mapToObj(i -> item("ITA-N" + i, 1, 1)).toArray(String[]::new)), "型号超过 500 个");
    }

    private void assertBlocked(String output, String reason) throws Exception {
        jdbc.update("delete from notification where node_code = 'INQUIRY_UNCONFIRMED'");
        long id = parsed(output);
        due(id);
        runJobWithoutLogin();
        assertEquals(3, status(id), reason);
        assertEquals(List.of(reason), jdbc.queryForList("select content from notification where node_code = 'INQUIRY_UNCONFIRMED'", String.class));
    }

    @Test
    void notScheduledCases_areLeftAlone() throws Exception {
        hours(1);
        // 设置被直接改成关闭：到时清掉时间，不确认也不提醒
        long off = parsed(good("ITA-400"));
        due(off);
        jdbc.update("update sys_config set config_value = '0' where tenant_id = 0 and config_key = 'inquiry.confirm.auto-hours'");
        runJobWithoutLogin();
        assertEquals(3, status(off));
        assertNull(at(off));

        // 手动录入的询盘不自动确认
        hours(1);
        long manual = parsed(good("ITA-401"));
        due(manual);
        jdbc.update("update customer_inquiry set parse_mode = 2 where id = ?", manual);
        runJobWithoutLogin();
        assertEquals(3, status(manual));
        assertEquals(0, jdbc.queryForObject("select count(*) from notification where node_code like 'INQUIRY\\_%CONFIRMED'", Integer.class));
    }

    @Test
    void reparse_reschedules() throws Exception {
        hours(1);
        long id = parsed(good("ITA-500"));
        due(id);
        hours(3);
        applyParse(id, good("ITA-501"));
        assertTrue(ChronoUnit.MINUTES.between(LocalDateTime.now(), at(id)) >= 178, "重新解析后按现在的设置重算");
    }

    // ---------------------------------------------------------------- 顺延

    @Test
    void defer_onlyPushesBack_neverEarlier() throws Exception {
        hours(1);
        long id = parsed(good("ITA-600"));
        LocalDateTime far = at(id);
        ok(call(post(INQ + "/" + id + "/defer-auto-confirm"), admin));
        assertEquals(far, at(id), "离得还远时不提前");

        jdbc.update("update customer_inquiry set auto_confirm_at = date_add(now(), interval 2 minute), update_time = '2026-01-01 00:00:00' where id = ?", id);
        assertNotNull(ok(call(post(INQ + "/" + id + "/defer-auto-confirm"), admin)).textValue());
        long minutes = ChronoUnit.SECONDS.between(LocalDateTime.now(), at(id));
        assertTrue(minutes > 13 * 60 && minutes <= 15 * 60, "推到 15 分钟后：" + minutes);
        assertEquals("2026-01-01 00:00:00", jdbc.queryForObject("select date_format(update_time, '%Y-%m-%d %H:%i:%s') from customer_inquiry where id = ?",
                String.class, id), "顺延不改更新时间");

        manual(id, "ITA-600");
        assertNull(ok(call(post(INQ + "/" + id + "/defer-auto-confirm"), admin)).textValue(), "已确认的没有计划");
        assertNull(at(id));
    }

    // ---------------------------------------------------------------- 后台任务

    @Test
    void oneFailure_doesNotStopOthers_andIsRetriedLater() throws Exception {
        hours(1);
        long broken = parsed(good("ITA-700"));
        long fine = parsed(good("ITA-701"));
        long badJson = parsed(good("ITA-702"));
        // AI 任务找不到或结果损坏
        jdbc.update("update customer_inquiry set ai_task_id = 999999999 where id = ?", broken);
        jdbc.update("update ai_task set output = '{\"groups\":\"it-auto\"}' where id = (select ai_task_id from customer_inquiry where id = ?)", badJson);
        due(broken);
        due(badJson);
        due(fine);
        runJobWithoutLogin();
        assertEquals(5, status(fine));
        assertEquals(3, status(broken));
        assertEquals(3, status(badJson));
        assertTrue(at(broken) == null || at(broken).isAfter(LocalDateTime.now().plusMinutes(8)), "提醒负责人或推后重试，不会每分钟重试");
        assertNull(at(badJson), "结果损坏时提醒负责人");
        assertEquals(1, notices("INQUIRY_UNCONFIRMED", badJson));
    }

    @Test
    void concurrentWithManualConfirm_onlyOneSucceeds() throws Exception {
        hours(1);
        long id = parsed(good("ITA-800"));
        due(id);
        CountDownLatch start = new CountDownLatch(1);
        String body = write(Map.of("rows", List.of(Map.of("brand", "Siemens", "confirmedModel", "ITA-800", "quantity", 1))));
        Thread manual = new Thread(() -> {
            try {
                start.await();
                call(json(post(INQ + "/" + id + "/confirm"), body), admin);
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        });
        Thread auto = new Thread(() -> {
            try {
                start.await();
                job.confirmDue();
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        });
        manual.start();
        auto.start();
        start.countDown();
        manual.join(TimeUnit.SECONDS.toMillis(30));
        auto.join(TimeUnit.SECONDS.toMillis(30));
        assertEquals(5, status(id));
        assertEquals(1, jdbc.queryForObject("select count(*) from inquiry_item where customer_inquiry_id = ?", Integer.class, id));
        assertEquals(1, jdbc.queryForObject("select count(*) from sourcing_task where customer_inquiry_id = ?", Integer.class, id));
    }

    /** 自动确认还没提交时点「重新解析」、顺延：要等它提交再按最新状态判断 */
    @Test
    void retryAndDefer_waitForRunningAutoConfirm() throws Exception {
        hours(1);
        long id = parsed(good("ITA-810"));
        due(id);
        JsonNode[] retry = new JsonNode[1];
        JsonNode[] defer = new JsonNode[1];
        Thread t1 = new Thread(() -> retry[0] = quietly(INQ + "/" + id + "/retry-parse"));
        Thread t2 = new Thread(() -> defer[0] = quietly(INQ + "/" + id + "/defer-auto-confirm"));
        TransactionTemplate tx = new TransactionTemplate(txManager);
        tx.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
        tx.executeWithoutResult(s -> {
            TenantContext.runAs(0, () -> service.autoConfirm(id));
            t1.start();
            t2.start();
            try {
                Thread.sleep(1500);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        });
        t1.join(TimeUnit.SECONDS.toMillis(30));
        t2.join(TimeUnit.SECONDS.toMillis(30));
        assertEquals(5, status(id), "不能改回解析中");
        assertTrue(retry[0].path("code").asInt() != 0);
        assertNull(defer[0].path("data").textValue(), "已经确认，没有计划时间");
    }

    private JsonNode quietly(String url) {
        try {
            return call(post(url), admin);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    // ---------------------------------------------------------------- 数据

    private void hours(int n) {
        jdbc.update("update sys_config set config_value = ? where tenant_id = 0 and config_key = 'inquiry.confirm.auto-hours'", String.valueOf(n));
    }

    private static String item(String model, int confidence, int qty) {
        return "{\"originalModel\":\"" + model + "\",\"confidence\":" + confidence + ",\"quantity\":" + qty + "}";
    }

    private static String groupJson(String brand, String... items) {
        return "{\"brand\":\"" + brand + "\",\"category\":\"PLC\",\"inquiryTemplate\":\"it-auto\",\"items\":["
                + String.join(",", items) + "]}";
    }

    private static String group(String brand, String... items) {
        return "{\"groups\":[" + groupJson(brand, items) + "]}";
    }

    private static String good(String model) {
        return group("Siemens", item(model, 1, 1));
    }

    private long parsed(String output) throws Exception {
        long c = customer("Wingrid Rocha", "Brazil");
        long id = ok(call(json(post(INQ), "{\"customerId\":" + c + ",\"source\":1,\"rawContent\":\"rfq\"}"), admin)).path("id").asLong();
        applyParse(id, output);
        return id;
    }

    private void applyParse(long id, String output) {
        jdbc.update("insert into ai_task (tenant_id, skill_id, status, output, requested_by) values (0, 'inquiry-parse-and-split', 3, ?, ?)", output, ADMIN_ID);
        long task = jdbc.queryForObject("select max(id) from ai_task", Long.class);
        jdbc.update("update customer_inquiry set status = 2, ai_task_id = ? where id = ?", task, id);
        TenantContext.runAs(0, () -> service.applyParseSuccess(task, output));
    }

    private void manual(long id, String model) throws Exception {
        ok(call(json(post(INQ + "/" + id + "/confirm"), write(Map.of("rows",
                List.of(Map.of("brand", "Siemens", "confirmedModel", model, "quantity", 1))))), admin));
    }

    private long quote(String model, int daysAgo) {
        TenantContext.setTenantId(0);
        jdbc.update("insert into sourcing_quote (tenant_id, brand, brand_key, model, model_key, channel, shop_name, currency_code, unit_price, "
                        + "exchange_rate, unit_price_cny, item_condition, quoted_by, quoted_at, status) values (0, 'Siemens', ?, ?, ?, 2, '明和电气', 'CNY', 100, 1, 100, 1, ?, ?, 2)",
                priceKeys.brand("Siemens").brandKey(), model, PriceKeys.model(model), BUYER_LIN, LocalDate.now().minusDays(daysAgo).atTime(10, 0));
        return jdbc.queryForObject("select max(id) from sourcing_quote", Long.class);
    }

    private void due(long id) {
        jdbc.update("update customer_inquiry set auto_confirm_at = date_sub(now(), interval 1 minute) where id = ?", id);
    }

    /** 与生产的定时线程一致：没有登录人、没有租户上下文 */
    private void runJobWithoutLogin() {
        SecurityContextHolder.clearContext();
        TenantContext.clear();
        job.confirmDue();
    }

    private LocalDateTime at(long id) {
        return jdbc.queryForObject("select auto_confirm_at from customer_inquiry where id = ?", LocalDateTime.class, id);
    }

    private int status(long id) {
        return jdbc.queryForObject("select status from customer_inquiry where id = ?", Integer.class, id);
    }

    private int notices(String node, long inquiryId) {
        return jdbc.queryForObject("select count(*) from notification where node_code = ? and recipient_id = ? and merge_key = ?",
                Integer.class, node, ADMIN_ID, String.valueOf(inquiryId));
    }

    private boolean openTodo() throws Exception {
        JsonNode list = ok(call(get("/api/v1/notifications").param("tab", "todo"), admin));
        JsonNode rows = list.has("records") ? list.path("records") : list;
        return IntStream.range(0, rows.size()).mapToObj(rows::get)
                .map(n -> n.path("node").asText() + n.path("nodeCode").asText()).collect(Collectors.joining(",")).contains("INQUIRY_UNCONFIRMED");
    }
}
