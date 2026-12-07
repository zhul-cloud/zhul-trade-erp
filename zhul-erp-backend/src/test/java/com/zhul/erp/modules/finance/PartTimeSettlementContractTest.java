package com.zhul.erp.modules.finance;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.modules.inquiry.InquiryContractSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** spec finance/part-time-settlement（openspec part-time-sourcing-settlement） */
class PartTimeSettlementContractTest extends InquiryContractSupport {

    private static final String PT = "/api/v1/finance/part-time-settlements";
    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D, 'I', 'H', 'D', 'R'};

    private String admin;
    private int privateAccount;

    @BeforeEach
    void setUp() {
        jdbc.update("delete from fin_part_time_piece where tenant_id = 0");
        jdbc.update("delete from fin_part_time_settlement where tenant_id = 0");
        jdbc.update("delete from sys_config where config_key = 'finance.part-time.piece-price' and tenant_id <> 0");
        jdbc.update("update sys_config set config_value = '3.00' where config_key = 'finance.part-time.piece-price' and tenant_id = 0");
        jdbc.update("insert into tenant_bank_account (tenant_id, account_type, pay_channel, currency_code, bank_name, account_name, account_no, is_default) "
                + "values (0, 2, 2, 'CNY', '支付宝', '张总', '13800008866', 0)");
        syncFundAccounts();
        // 我方用支付宝余额付给对方支付宝（BUS-112：之前不传付款渠道，一律按银行卡，钱包账户被拒）
        privateAccount = jdbc.queryForObject("select max(id) from tenant_bank_account where tenant_id = 0", Integer.class);
        loginAsAdmin("it_pt_admin");
        admin = token("it_pt_admin");
    }

    @AfterEach
    void tearDown() {
        jdbc.update("delete from fin_part_time_piece where tenant_id = 0");
        jdbc.update("delete from fin_part_time_settlement where tenant_id = 0");
        jdbc.update("update sys_config set config_value = '3.00' where config_key = 'finance.part-time.piece-price' and tenant_id = 0");
    }

    /** 业务错误：code 不为 0，返回整个响应（message 里是提示） */
    private static JsonNode fail(JsonNode res) {
        assertTrue(res.path("code").asInt() != 0, "应当失败：" + res);
        return res;
    }

    private static Map<String, Object> row(String model) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("brand", "Mitsubishi");
        m.put("category", "伺服电机");
        m.put("confirmedModel", model);
        m.put("quantity", 1);
        return m;
    }

    @SafeVarargs
    private long task(Map<String, Object>... rows) throws Exception {
        long c = customer("Wingrid Rocha", "Brazil");
        long id = ok(call(json(post(INQ), "{\"customerId\":" + c + ",\"source\":1,\"urgent\":false,\"rawContent\":\"rfq\"}"), admin)).path("id").asLong();
        ok(call(json(post(INQ + "/" + id + "/confirm"), write(Map.of("rows", List.of(rows)))), admin));
        long task = jdbc.queryForObject("select id from sourcing_task where customer_inquiry_id = ?", Long.class, id);
        ok(call(json(post(BOARD + "/assign"), "{\"taskIds\":[" + task + "],\"assigneeId\":" + PART_TIMER + "}"), admin));
        return task;
    }

    private List<Long> items(long task) {
        return jdbc.queryForList("select id from inquiry_item where sourcing_task_id = ? order by line_no", Long.class, task);
    }

    private void submitPrice(long task, long itemId, String price) throws Exception {
        Map<String, Object> q = new LinkedHashMap<>();
        q.put("channel", 2);
        q.put("shopName", "店");
        q.put("unitPrice", new BigDecimal(price));
        q.put("itemCondition", 1);
        q.put("leadTime", 1);
        q.put("recommended", false);
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("itemId", itemId);
        item.put("quotes", List.of(q));
        ok(call(json(put(MY + "/" + task + "/quotes"), write(Map.of("submit", true, "items", List.of(item)))), token("it_wang")));
    }

    private void submitNoStock(long task, long itemId) throws Exception {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("itemId", itemId);
        item.put("noStock", true);
        item.put("noStockReason", jdbc.queryForObject(
                "select cast(min(item_value) as signed) from dict_item where dict_type = 'inquiry_no_stock_reason' and tenant_id = 0", Integer.class));
        item.put("quotes", List.of());
        ok(call(json(put(MY + "/" + task + "/quotes"), write(Map.of("submit", true, "items", List.of(item)))), token("it_wang")));
    }

    private JsonNode approve(long task, long itemId, Long recommended) throws Exception {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("itemId", itemId);
        m.put("quotedBy", PART_TIMER);
        m.put("recommendedQuoteId", recommended);
        m.put("voids", List.of());
        return call(json(post(BOARD + "/reviews/" + task + "/approve"), write(Map.of("items", List.of(m)))), admin);
    }

    private long pendingQuote(long itemId) {
        return jdbc.queryForObject("select id from sourcing_quote where inquiry_item_id = ? and status = 3 and deleted_at is null", Long.class, itemId);
    }

    private int pieces(long task) {
        return jdbc.queryForObject("select count(*) from fin_part_time_piece where task_id = ? and user_id = ?", Integer.class, task, PART_TIMER);
    }

    private long voucher() throws Exception {
        return ok(call(multipart("/api/v1/attachments")
                .file(new MockMultipartFile("file", "alipay.png", "image/png", PNG))
                .param("ownerType", "PART_TIME"), admin)).path("id").asLong();
    }

    private Map<String, Object> settleBody(int count, String amount) throws Exception {
        Map<String, Object> b = new LinkedHashMap<>();
        b.put("userId", PART_TIMER);
        b.put("cutoff", LocalDate.now().toString());
        b.put("expectedCount", count);
        b.put("expectedAmount", amount);
        b.put("payDate", LocalDate.now().toString());
        b.put("bankAccountId", privateAccount);
        b.put("payeeChannel", 1);
        b.put("payeeAccountName", "王某");
        b.put("payeeAccountNo", "13800001234");
        b.put("attachmentIds", List.of(voucher()));
        return b;
    }

    @Test
    void onePiecePerTaskAndPartTimer_noStockCounts_rejectDoesNot_priceSnapshot() throws Exception {
        long t1 = task(row("MR-J4-70A"), row("MR-J4-350A"));
        List<Long> ids = items(t1);
        submitPrice(t1, ids.get(0), "100");
        submitPrice(t1, ids.get(1), "200");
        ok(approve(t1, ids.get(0), pendingQuote(ids.get(0))));
        assertEquals(1, pieces(t1));
        ok(approve(t1, ids.get(1), pendingQuote(ids.get(1))));
        assertEquals(1, pieces(t1), "同一任务分两次通过只记一件");

        long t2 = task(row("HG-KN43J-S100"));
        long n = items(t2).get(0);
        submitNoStock(t2, n);
        ok(approve(t2, n, null));
        assertEquals(1, pieces(t2), "无货通过也记件");

        long t3 = task(row("MR-PWCNS4"));
        long r = items(t3).get(0);
        submitPrice(t3, r, "50");
        ok(call(json(post(BOARD + "/reviews/" + t3 + "/reject"),
                write(Map.of("items", List.of(Map.of("itemId", r, "quotedBy", PART_TIMER)), "reason", "请找全新"))), admin));
        assertEquals(0, pieces(t3), "退回不记件");

        // 改价只影响之后通过的
        assertEquals(0, new BigDecimal("3.5").compareTo(new BigDecimal(ok(call(json(put(PT + "/price"), "{\"price\":3.5}"), admin))
                .path("price").asText())));
        approveAfterResubmit(t3, r);
        assertEquals(0, new BigDecimal("3.00").compareTo(jdbc.queryForObject(
                "select unit_price from fin_part_time_piece where task_id = ?", BigDecimal.class, t1)));
        assertEquals(0, new BigDecimal("3.50").compareTo(jdbc.queryForObject(
                "select unit_price from fin_part_time_piece where task_id = ?", BigDecimal.class, t3)));

        JsonNode pending = ok(call(get(PT + "/pending"), admin));
        assertEquals(1, pending.size());
        assertEquals(3, pending.get(0).path("pieceCount").asInt());
        assertEquals(0, new BigDecimal("9.50").compareTo(new BigDecimal(pending.get(0).path("amount").asText())));
        assertEquals("王某", pending.get(0).path("userName").asText());
    }

    /** 退回后兼职重新提交，再审核通过 */
    private JsonNode approveAfterResubmit(long task, long itemId) throws Exception {
        submitPrice(task, itemId, "48");
        return ok(approve(task, itemId, pendingQuote(itemId)));
    }

    @Test
    void settle_generatesPrivateExpense_wrongCountRejected_voidNeedsPaymentVoidFirst() throws Exception {
        long t1 = task(row("MR-J4-70A"));
        long a = items(t1).get(0);
        submitPrice(t1, a, "100");
        ok(approve(t1, a, pendingQuote(a)));
        long t2 = task(row("MR-J4-350A"));
        long b = items(t2).get(0);
        submitPrice(t2, b, "200");
        ok(approve(t2, b, pendingQuote(b)));

        assertTrue(fail(call(json(post(PT), write(settleBody(3, "9.00"))), admin)).path("message").asText().contains("请刷新后再试"));

        JsonNode s = ok(call(json(post(PT), write(settleBody(2, "6.00"))), admin));
        assertTrue(s.path("settleNo").asText().startsWith("JZ"));
        assertEquals(2, s.path("pieceCount").asInt());
        assertEquals(2, s.path("pieces").size());
        long expenseId = s.path("expenseId").asLong();
        Map<String, Object> e = jdbc.queryForMap("select category, method, amount, payee_name, business_unit_id, status from fin_expense where id = ?", expenseId);
        assertEquals("SALARY", e.get("category"));
        assertEquals(3, ((Number) e.get("method")).intValue(), "私对私");
        assertEquals(0, new BigDecimal("6.00").compareTo((BigDecimal) e.get("amount")));
        assertEquals("王某", e.get("payee_name"));
        assertEquals(null, e.get("business_unit_id"), "公共");
        long paymentId = s.path("paymentId").asLong();
        assertTrue(paymentId > 0, "生成私对私付款单");
        assertEquals(0, ok(call(get(PT + "/pending"), admin)).size(), "结算后不再待结算");
        assertEquals("13800001234", ok(call(get(PT + "/last-payee").param("userId", String.valueOf(PART_TIMER)), admin))
                .path("payeeAccountNo").asText(), "下次结算带出上次的账号");
        assertEquals("138****1234", s.path("payeeAccountNoMasked").asText());

        // 费用单不能单独作废
        assertTrue(fail(call(json(post("/api/v1/finance/expenses/" + expenseId + "/void"), "{\"reason\":\"x\"}"), admin))
                .path("message").asText().contains("请到兼职结算单作废"));
        // 付款没作废不能作废结算单
        long id = s.path("id").asLong();
        assertTrue(fail(call(json(post(PT + "/" + id + "/void"), "{\"reason\":\"金额算错\"}"), admin))
                .path("message").asText().contains("请先在付款单里作废这笔私对私付款"));
        ok(call(json(post("/api/v1/finance/payments/" + paymentId + "/void"), "{\"reason\":\"金额算错\"}"), admin));
        JsonNode voided = ok(call(json(post(PT + "/" + id + "/void"), "{\"reason\":\"金额算错\"}"), admin));
        assertEquals(2, voided.path("status").asInt());
        assertEquals(2, jdbc.queryForObject("select status from fin_expense where id = ?", Integer.class, expenseId), "费用单随之作废");
        JsonNode back = ok(call(get(PT + "/pending"), admin));
        assertEquals(2, back.get(0).path("pieceCount").asInt(), "计件回到待结算");
    }

    @Test
    void dailyCountsIncludeSettled() throws Exception {
        long t1 = task(row("MR-J4-70A"));
        long a = items(t1).get(0);
        submitPrice(t1, a, "100");
        ok(approve(t1, a, pendingQuote(a)));
        JsonNode d = ok(call(get(PT + "/daily"), admin));
        assertEquals(1, d.path("rows").size());
        assertEquals(1, d.path("total").path("count").asInt());
        assertEquals("王某", d.path("people").get(0).path("userName").asText());
    }
}
