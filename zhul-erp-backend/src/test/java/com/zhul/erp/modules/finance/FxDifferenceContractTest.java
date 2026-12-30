package com.zhul.erp.modules.finance;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.modules.finance.dto.FxCutoverVO;
import com.zhul.erp.modules.finance.service.FxCutoverService;
import com.zhul.erp.modules.sales.SalesContractSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** 汇兑差异单（spec finance/fx-difference）：生成、偏离拦截、确认、联动作废、列表详情、结账拦截、启用切换。测试环境 USD 系统汇率 7.15 */
class FxDifferenceContractTest extends SalesContractSupport {

    private static final String FX = "/api/v1/finance/fx-settlements";
    private static final String HD = "/api/v1/finance/fx-differences";
    private static final String FIN = "/api/v1/finance/receipts";
    private static final String OI = "/api/v1/finance/other-incomes";

    @Autowired private FxCutoverService cutover;

    private int usd;
    private int cny;

    @BeforeEach
    void banks() {
        usd = account("USD");
        cny = account("CNY");
    }

    @AfterEach
    void cleanup() {
        jdbc.update("delete from sys_config where tenant_id = 0 and config_key = 'finance.fx.deviation-limit' and create_by = 'it'");
    }

    private int account(String currency) {
        jdbc.update("insert into tenant_bank_account (tenant_id, account_type, currency_code, bank_name, account_name, account_no, is_default,"
                + " status) values (0, 1, ?, '招商银行', '福唯', ?, 0, 1)", currency, "6214" + System.nanoTime() % 100_000_000L);
        syncFundAccounts();
        return jdbc.queryForObject("select max(id) from tenant_bank_account where tenant_id = 0", Integer.class);
    }

    private long receipt(String amount, LocalDate date) throws Exception {
        Map<String, Object> b = new LinkedHashMap<>();
        b.put("currencyCode", "USD");
        b.put("amount", amount);
        b.put("receiptDate", date.toString());
        b.put("bankAccountId", usd);
        b.put("payer", "ACME");
        return ok(call(json(post(FIN + "/unclaimed"), write(b)), admin)).path("id").asLong();
    }

    private Map<String, Object> body(String amount, String amountCny, String fee, LocalDate date) {
        Map<String, Object> b = new LinkedHashMap<>();
        b.put("settleDate", date.toString());
        b.put("currencyCode", "USD");
        b.put("amount", amount);
        b.put("amountCny", amountCny);
        b.put("feeAmount", fee);
        b.put("bankAccountId", cny);
        b.put("idempotencyKey", UUID.randomUUID().toString());
        return b;
    }

    private JsonNode settle(Map<String, Object> b) throws Exception {
        return call(json(post(FX), write(b)), admin);
    }

    private JsonNode difference(JsonNode settlement) throws Exception {
        return ok(call(get(HD + "/" + settlement.path("difference").path("id").asLong()), admin));
    }

    private JsonNode confirm(long id, String note, String token) throws Exception {
        return call(json(post(HD + "/" + id + "/confirm"), write(Map.of("note", note))), token);
    }

    private BigDecimal income() {
        return jdbc.queryForObject("select coalesce(sum(amount), 0) from fin_other_income where tenant_id = 0 and category = 'FX_GAIN'"
                + " and status = 1 and deleted_at is null", BigDecimal.class);
    }

    private static void eq(String expected, BigDecimal actual) {
        assertEquals(0, new BigDecimal(expected).compareTo(actual), "期望 " + expected + "，实际 " + actual);
    }

    @Test
    void 生成_有手续费_确认生成其他收入_作废结汇单联动() throws Exception {
        long r1 = receipt("600", LocalDate.now().minusDays(2));
        receipt("400", LocalDate.now().minusDays(1));
        JsonNode s = ok(settle(body("1000", "7128", "10", LocalDate.now())));
        JsonNode d = difference(s);
        assertTrue(d.path("differenceNo").asText().startsWith("HD"));
        assertEquals("待确认", d.path("statusName").asText());
        money("7150.00", d.path("bookCny"));
        money("7128.00", d.path("actualCny"));
        money("-22.00", d.path("gainCny"));
        money("50.00", d.path("rateDiffCny"));
        money("72.00", d.path("feeCny"));
        money("0.70", d.path("deviation"));
        assertEquals(2, d.path("items").size());
        money("-13.20", d.path("items").get(0).path("diffCny"));
        money("-8.80", d.path("items").get(1).path("diffCny"));
        eq("0", income());
        // 收款单详情：结汇分摊带汇兑差额，未结汇余额按记账汇率
        JsonNode receipt = ok(call(get(FIN + "/" + r1), admin));
        money("-13.20", receipt.path("settlements").get(0).path("diffCny"));
        assertEquals("HD", receipt.path("related").get(receipt.path("related").size() - 1).path("type").asText());

        long id = d.path("id").asLong();
        JsonNode done = ok(confirm(id, "", admin));
        assertEquals("已确认", done.path("statusName").asText());
        assertFalse(done.path("confirmable").asBoolean());
        assertEquals("OI", done.path("related").get(3).path("type").asText());
        eq("-22.00", income());
        Map<String, Object> oi = jdbc.queryForMap("select id, income_date, remark, source_type from fin_other_income where tenant_id = 0 and status = 1");
        assertEquals(LocalDate.now().toString(), oi.get("income_date").toString());
        assertEquals("USD 1,000.00 结汇差异 " + d.path("differenceNo").asText(), oi.get("remark"));
        assertEquals("汇兑损益由系统自动生成，请作废来源单据 " + s.path("settleNo").asText(), fail(call(json(post(OI + "/" + oi.get("id") + "/void"),
                "{\"reason\":\"x\"}"), admin)).path("message").asText());
        assertEquals("这张差异单已确认", fail(confirm(id, "", admin)).path("message").asText());

        ok(call(json(post(FX + "/" + s.path("id").asLong() + "/void"), "{\"reason\":\"金额填错\"}"), admin));
        eq("0", income());
        JsonNode voided = ok(call(get(HD + "/" + id), admin));
        assertEquals("已作废", voided.path("statusName").asText());
        assertFalse(voided.path("editable").asBoolean());
        assertEquals("差异单 " + d.path("differenceNo").asText() + " 已作废", fail(confirm(id, "", admin)).path("message").asText());
        // 重新登记后有新的差异单
        assertFalse(difference(ok(settle(body("1000", "7200", "0", LocalDate.now())))).path("id").asLong() == id);
    }

    @Test
    void 没有差额不生成_待确认时作废() throws Exception {
        receipt("1000", LocalDate.now());
        JsonNode same = ok(settle(body("400", "2860", "0", LocalDate.now())));
        assertTrue(same.path("difference").isMissingNode() || same.path("difference").isNull());
        JsonNode s = ok(settle(body("600", "4300", "0", LocalDate.now())));
        long id = s.path("difference").path("id").asLong();
        ok(call(json(post(FX + "/" + s.path("id").asLong() + "/void"), "{\"reason\":\"x\"}"), admin));
        assertEquals(3, jdbc.queryForObject("select status from fin_fx_difference where id = ?", Integer.class, id));
        assertEquals(0, jdbc.queryForObject("select count(*) from fin_other_income where tenant_id = 0", Integer.class));
    }

    /** 启用切换前的收款 exchange_rate 可能被旧逻辑按结汇改写过：待结汇的账面人民币仍与差异单同一口径 */
    @Test
    void 待结汇账面人民币按记账汇率_与差异单一致() throws Exception {
        long r = receipt("1000", LocalDate.now().minusDays(1));
        jdbc.update("update payment_receipt set exchange_rate = 6.6, amount_cny = 6600, net_amount_cny = 6600 where id = ?", r);
        JsonNode pool = ok(call(get("/api/v1/finance/fx-settlements/pending"), admin)).get(0);
        money("7150.00", pool.path("bookCny"));
        eq("7.15", pool.path("receipts").get(0).path("exchangeRate").decimalValue());
        money("7150.00", difference(ok(settle(body("1000", "7130", "0", LocalDate.now())))).path("bookCny"));
    }

    @Test
    void 偏离过大_预览_拦下保存_须填原因_不影响之后的到账() throws Exception {
        receipt("1000", LocalDate.now());
        ok(settle(body("100", "712", "0", LocalDate.now())));
        JsonNode p = ok(call(get(FX + "/preview").param("currencyCode", "USD").param("amount", "500").param("amountCny", "2567.15"), admin));
        assertTrue(p.path("overLimit").asBoolean());
        money("-28.19", p.path("deviation"));
        money("-1007.85", p.path("gainCny"));
        assertTrue(ok(call(get(FX + "/preview").param("currencyCode", "USD").param("amount", "5000").param("amountCny", "35000"), admin)).path("deviation").isMissingNode(),
                "超过待结汇余额时不预览");
        Map<String, Object> b = body("500", "2567.15", "0", LocalDate.now());
        assertTrue(fail(settle(b)).path("message").asText().contains("偏离 -28.19%"));
        assertEquals(1, jdbc.queryForObject("select count(*) from fin_fx_settlement where tenant_id = 0", Integer.class));
        b.put("slipVerified", true);
        JsonNode d = difference(ok(settle(b)));
        assertTrue(d.path("overLimit").asBoolean());
        long id = d.path("id").asLong();

        // 未认领到账用系统汇率，与结汇单无关
        eq("7.150000", rate(receipt("10", LocalDate.now())));
        assertEquals("汇率偏离过大，请填写原因", fail(confirm(id, " ", admin)).path("message").asText());
        assertEquals("差异单 " + d.path("differenceNo").asText() + " 汇率偏离过大，请单独确认并填写原因",
                fail(call(json(post(HD + "/confirm"), write(Map.of("ids", List.of(id)))), admin)).path("message").asText());
        ok(confirm(id, "银行水单确认无误", admin));
        eq("7.150000", rate(receipt("10", LocalDate.now())));
    }

    @Test
    void 偏离上限可设置() throws Exception {
        receipt("1000", LocalDate.now());
        jdbc.update("insert into sys_config (tenant_id, config_key, config_name, config_value, config_type, config_group, create_by)"
                + " select 0, 'finance.fx.deviation-limit', 'x', '0.5', 'STRING', 'finance', 'it' from dual"
                + " where not exists (select 1 from sys_config where tenant_id = 0 and config_key = 'finance.fx.deviation-limit')");
        String before = jdbc.queryForObject("select config_value from sys_config where tenant_id = 0 and config_key = 'finance.fx.deviation-limit'"
                + " and deleted_at is null", String.class);
        jdbc.update("update sys_config set config_value = '0.5' where tenant_id = 0 and config_key = 'finance.fx.deviation-limit'");
        try {
            Map<String, Object> b = body("100", "710", "0", LocalDate.now());
            fail(settle(b));
            b.put("slipVerified", true);
            ok(settle(b));
        } finally {
            jdbc.update("update sys_config set config_value = ? where tenant_id = 0 and config_key = 'finance.fx.deviation-limit'", before);
        }
    }

    private BigDecimal rate(long receiptId) {
        return jdbc.queryForObject("select exchange_rate from payment_receipt where id = ?", BigDecimal.class, receiptId);
    }

    @Test
    void 列表_状态数量与筛选_批量确认_权限_备注() throws Exception {
        long r = receipt("1000", LocalDate.now());
        long a = ok(settle(body("100", "716", "0", LocalDate.now()))).path("difference").path("id").asLong();
        JsonNode s2 = ok(settle(body("100", "717", "0", LocalDate.now())));
        long b = s2.path("difference").path("id").asLong();
        long c = ok(settle(body("100", "718", "0", LocalDate.now()))).path("difference").path("id").asLong();
        ok(confirm(c, "", admin));

        JsonNode page = ok(call(get(HD).param("status", "1"), admin));
        assertEquals(2, page.path("total").asInt());
        assertEquals(2, page.path("statusCounts").path("1").asInt());
        assertEquals(1, page.path("statusCounts").path("2").asInt());
        assertEquals(2, ok(call(get(HD + "/pending-count"), admin)).asInt());
        assertEquals(1, ok(call(get(HD).param("keyword", s2.path("settleNo").asText()), admin)).path("total").asInt());
        String sk = jdbc.queryForObject("select receipt_no from payment_receipt where id = ?", String.class, r);
        assertEquals(3, ok(call(get(HD).param("keyword", sk), admin)).path("total").asInt());
        assertEquals(0, ok(call(get(HD).param("overLimit", "true"), admin)).path("total").asInt());
        assertEquals(0, ok(call(get(HD).param("dateTo", LocalDate.now().minusDays(1).toString()), admin)).path("total").asInt());

        String lin = token("it_lin");
        assertEquals(403, perform(get(HD), lin).getStatus());
        assertEquals(403, perform(json(post(HD + "/" + a + "/confirm"), "{}"), lin).getStatus());

        assertEquals("招行水单", ok(call(json(post(HD + "/" + a + "/remark"), "{\"remark\":\"招行水单\"}"), admin)).path("remark").asText());
        // 有一张已确认时整批不生效
        fail(call(json(post(HD + "/confirm"), write(Map.of("ids", List.of(a, c)))), admin));
        assertEquals(1, jdbc.queryForObject("select status from fin_fx_difference where id = ?", Integer.class, a));
        assertEquals(2, ok(call(json(post(HD + "/confirm"), write(Map.of("ids", List.of(a, b)))), admin)).asInt());
        eq("6.00", income());
    }

    @Test
    void 同时确认只生成一笔其他收入() throws Exception {
        receipt("1000", LocalDate.now());
        long id = ok(settle(body("1000", "7200", "0", LocalDate.now()))).path("difference").path("id").asLong();
        AtomicInteger success = new AtomicInteger();
        CountDownLatch go = new CountDownLatch(1);
        List<Thread> threads = new ArrayList<>();
        for (int i = 0; i < 4; i++) {
            Thread t = new Thread(() -> {
                try {
                    go.await();
                    if (confirm(id, "", admin).path("code").asInt() == 0) {
                        success.incrementAndGet();
                    }
                } catch (Exception e) {
                    throw new IllegalStateException(e);
                }
            });
            threads.add(t);
            t.start();
        }
        go.countDown();
        for (Thread t : threads) {
            t.join();
        }
        assertEquals(1, success.get());
        assertEquals(1, jdbc.queryForObject("select count(*) from fin_other_income where tenant_id = 0 and category = 'FX_GAIN'", Integer.class));
    }

    /** 差异单与业务凭证的口径（openspec fx-order-rate 决策 3）：同月到账同月结汇，凭证没有汇兑损益；跨月结汇两边相等 */
    @Test
    void 同月结汇凭证没有汇兑损益_跨月与差异单相等_待确认时拦住结账() throws Exception {
        YearMonth month = YearMonth.now().minusMonths(1);
        // 金额取会产生舍入尾差的数
        receipt("333.33", month.minusMonths(1).atDay(2));
        receipt("66.68", month.minusMonths(1).atDay(3));
        receipt("111.11", month.atDay(3));
        receipt("11.09", month.atDay(4));
        List<JsonNode> settlements = List.of(ok(settle(body("400.01", "2863.33", "1.23", month.atDay(10)))),
                ok(settle(body("122.20", "870.07", "0", month.atDay(11)))));

        // 预览只看上一个已结账月份之后的
        ok(call(post("/api/v1/finance/periods/" + month.minusMonths(1) + "/close"), admin));
        JsonNode preview = ok(call(get("/api/v1/finance/vouchers/months/" + month), admin));
        assertEquals(2, preview.path("pendingFxDifferences").asInt(), preview.toString());
        for (JsonNode s : settlements) {
            JsonNode d = difference(s);
            BigDecimal gain = BigDecimal.ZERO;
            BigDecimal fee = BigDecimal.ZERO;
            int found = 0;
            for (JsonNode v : preview.path("vouchers")) {
                if (!v.path("summary").asText().startsWith("结汇 " + s.path("settleNo").asText())) {
                    continue;
                }
                found++;
                for (JsonNode e : v.path("entries")) {
                    BigDecimal net = e.path("credit").decimalValue().subtract(e.path("debit").decimalValue());
                    if ("FX_GAIN".equals(e.path("itemKey").asText())) {
                        gain = gain.add(net);
                    } else if ("FIN_FEE".equals(e.path("itemKey").asText())) {
                        fee = fee.subtract(net);
                    }
                }
            }
            assertEquals(1, found);
            // 第一张分摊到上月的到账，第二张分摊到当月的
            eq(s == settlements.get(0) ? d.path("rateDiffCny").asText() : "0", gain);
            eq(d.path("feeCny").asText(), fee);
        }

        String close = "/api/v1/finance/periods/" + month + "/close";
        assertEquals("还有 2 张汇兑差异单没确认", fail(call(post(close), admin)).path("message").asText());
        List<Long> ids = settlements.stream().map(s -> s.path("difference").path("id").asLong()).toList();
        ok(call(json(post(HD + "/confirm"), write(Map.of("ids", ids))), admin));
        ok(call(post(close), admin));
    }

    // ---------------------------------------------------------------- 启用切换

    /** 旧数据：把收款单与结汇单改回旧口径的样子（汇率被结汇改写、没有差异单） */
    private void legacy(long receiptId, String rate) {
        jdbc.update("update payment_receipt set exchange_rate = ?, amount_cny = round(amount * ?, 2), net_amount_cny = round(net_amount * ?, 2),"
                + " rate_source = 4 where id = ?", new BigDecimal(rate), new BigDecimal(rate), new BigDecimal(rate), receiptId);
    }

    private Map<String, Object> row(long id) {
        return jdbc.queryForMap("select exchange_rate, book_rate, amount_cny, net_amount_cny, rate_source, fx_legacy from payment_receipt where id = ?", id);
    }

    @Test
    void 切换_已结账月份不变_未结账恢复并补差异单_可重复_可恢复() throws Exception {
        YearMonth closed = YearMonth.now().minusMonths(2);
        long old = receipt("1000", closed.atDay(3));
        long cross = receipt("500", closed.atDay(4));
        long now = receipt("300", LocalDate.now());
        // 第一张结完 old 并结掉 cross 的 200（已结账月份）；第二张结 cross 剩下的 300 与 now 的 100（未结账）
        ok(settle(body("1200", "8520", "0", closed.atDay(10))));
        JsonNode s2 = ok(settle(body("400", "2808", "0", LocalDate.now())));
        jdbc.update("delete from fin_fx_difference_item where tenant_id = 0");
        jdbc.update("delete from fin_fx_difference where tenant_id = 0");
        legacy(old, "7.100000");
        legacy(cross, "7.040000");
        legacy(now, "7.020000");
        jdbc.update("insert into inv_period (tenant_id, period_month, status) values (0, ?, 1)", closed.toString());
        Map<Long, Map<String, Object>> before = Map.of(old, row(old), cross, row(cross), now, row(now));

        FxCutoverVO preview = cutover.preview(0);
        assertEquals(List.of(closed.toString()), preview.getClosedMonths());
        assertEquals(2, preview.getLegacy().size());
        assertEquals(1, preview.getRestored().size());
        assertEquals(1, preview.getDifferences().size());
        before.forEach((id, r) -> assertEquals(r, row(id), "预览不改数据"));
        assertEquals(0, jdbc.queryForObject("select count(*) from fin_fx_difference where tenant_id = 0", Integer.class));

        FxCutoverVO done = cutover.execute(0);
        eq(preview.getGainTotal().toPlainString(), done.getGainTotal());
        eq("7.100000", (BigDecimal) row(old).get("exchange_rate"));
        eq("7.040000", (BigDecimal) row(cross).get("exchange_rate"));
        assertEquals(1, ((Number) row(cross).get("fx_legacy")).intValue());
        eq("7.150000", (BigDecimal) row(now).get("exchange_rate"));
        eq("2145.00", (BigDecimal) row(now).get("net_amount_cny"));
        // 差异只来自 now 的 100：702 − 715；cross 是旧口径，不产生差异
        JsonNode d = difference(ok(call(get(FX + "/" + s2.path("id").asLong()), admin)));
        money("-13.00", d.path("gainCny"));
        assertTrue(d.path("items").get(0).path("legacy").asBoolean());
        money("0.00", d.path("items").get(0).path("diffCny"));

        FxCutoverVO again = cutover.execute(0);
        assertEquals(0, again.getRestored().size() + again.getLegacy().size() + again.getDifferences().size(), "重复执行没有变化");

        ok(confirm(d.path("id").asLong(), "", admin));
        assertEquals(4, cutover.revert(0));
        before.forEach((id, r) -> assertEquals(r, row(id), "恢复后与原值一致"));
        eq("0", income());
        assertEquals(0, cutover.revert(0));
        assertEquals(1, cutover.execute(0).getDifferences().size(), "恢复后可以重新切换");
    }

    @Test
    void 切换前登记的结汇含旧口径收款_须先作废() throws Exception {
        YearMonth closed = YearMonth.now().minusMonths(2);
        long cross = receipt("500", closed.atDay(4));
        ok(settle(body("200", "1420", "0", closed.atDay(10))));
        jdbc.update("delete from fin_fx_difference_item where tenant_id = 0");
        jdbc.update("delete from fin_fx_difference where tenant_id = 0");
        legacy(cross, "7.120000");
        jdbc.update("insert into inv_period (tenant_id, period_month, status) values (0, ?, 1)", closed.toString());
        JsonNode early = ok(settle(body("300", "2106", "0", LocalDate.now())));
        BizException e = assertThrows(BizException.class, () -> cutover.preview(0));
        assertTrue(e.getMessage().contains(early.path("settleNo").asText()), e.getMessage());
        ok(call(json(post(FX + "/" + early.path("id").asLong() + "/void"), write(Map.of("reason", "切换后重登"))), admin));
        assertEquals(1, cutover.execute(0).getLegacy().size());
        JsonNode again = ok(settle(body("300", "2106", "0", LocalDate.now())));
        assertTrue(again.path("difference").isMissingNode() || again.path("difference").isNull(), "旧口径没有差额，不生成差异单");
    }

    @Test
    void 切换后又登记结汇_恢复前须先作废() throws Exception {
        long now = receipt("300", LocalDate.now());
        ok(settle(body("100", "702", "0", LocalDate.now())));
        jdbc.update("delete from fin_fx_difference_item where tenant_id = 0");
        jdbc.update("delete from fin_fx_difference where tenant_id = 0");
        legacy(now, "7.020000");
        assertEquals(1, cutover.execute(0).getRestored().size());
        JsonNode later = ok(settle(body("200", "1410", "0", LocalDate.now())));
        BizException e = assertThrows(BizException.class, () -> cutover.revert(0));
        assertTrue(e.getMessage().contains(later.path("settleNo").asText()), e.getMessage());
        eq("7.150000", (BigDecimal) row(now).get("exchange_rate"));
        ok(call(json(post(FX + "/" + later.path("id").asLong() + "/void"), write(Map.of("reason", "恢复切换"))), admin));
        assertEquals(2, cutover.revert(0));
        eq("7.020000", (BigDecimal) row(now).get("exchange_rate"));
        eq("100", jdbc.queryForObject("select settled_amount from payment_receipt where id = ?", BigDecimal.class, now));
    }

    // ---------------------------------------------------------------- 改用下单汇率（openspec fx-order-rate）

    private static final String SO = "/api/v1/sales/orders";

    /** 手动订单，下单汇率改成 6.55 */
    private long order(String total) throws Exception {
        Map<String, Object> line = Map.of("productId", manualProduct("6ES7214-1AG40-0XB0"), "model", "6ES7214-1AG40-0XB0",
                "quantity", 1, "unitPrice", total);
        Map<String, Object> b = Map.of("customerId", customer("ACME " + UUID.randomUUID(), "US"), "currencyCode", "USD",
                "items", List.of(line));
        long id = ok(call(json(post(SO), write(b)), admin)).path("id").asLong();
        jdbc.update("update sales_order set exchange_rate = 6.55 where id = ?", id);
        return id;
    }

    private void claim(long so, long receiptId) throws Exception {
        ok(call(json(post(SO + "/" + so + "/claim"), write(Map.of("receiptId", receiptId))), admin));
    }

    @Test
    void 认领改用下单汇率_已结汇与已结账月份不改() throws Exception {
        long so = order("5000");
        long open = receipt("1000", LocalDate.now().minusDays(1));
        claim(so, open);
        eq("6.55", rate(open));
        eq("6.55", (BigDecimal) row(open).get("book_rate"));
        eq("6550.00", (BigDecimal) row(open).get("net_amount_cny"));

        long settled = receipt("500", LocalDate.now().minusDays(3));
        ok(settle(body("100", "716", "0", LocalDate.now())));
        claim(so, settled);
        eq("7.15", rate(settled));

        YearMonth closed = YearMonth.now().minusMonths(2);
        long locked = receipt("300", closed.atDay(4));
        jdbc.update("insert into inv_period (tenant_id, period_month, status) values (0, ?, 1)", closed.toString());
        claim(so, locked);
        eq("7.15", rate(locked));
    }

    /** spec finance/order-profit：部分结汇只算已结汇部分；直接退客户的外币不用再结汇 */
    @Test
    void 订单利润_部分结汇列出未结汇金额_直接退款不再等结汇() throws Exception {
        long so = order("1000");
        long r = receipt("1000", LocalDate.now().minusDays(1));
        claim(so, r);
        Map<String, Object> b = body("400", "2680", "0", LocalDate.now());
        b.put("slipVerified", true);
        JsonNode s = ok(settle(b));
        ok(confirm(s.path("difference").path("id").asLong(), "核对过水单", admin));
        JsonNode p = ok(call(get("/api/v1/finance/order-profits/" + so), admin));
        money("60.00", p.path("fxDiff"));
        assertTrue(p.path("pending").toString().contains("USD 600.00 还没结汇"), p.path("pending").toString());
        assertEquals(2, p.path("fxRows").size());
        money("600.00", p.path("fxRows").get(1).path("amount"));
        assertFalse(p.path("fxRows").get(1).hasNonNull("settlementId"));

        jdbc.update("insert into fin_customer_refund (tenant_id, refund_no, so_id, currency_code, amount, exchange_rate, amount_cny,"
                + " refund_date, method, bank_account_id, reason) values (0, 'ITTK1', ?, 'USD', 600, 6.55, 3930, curdate(), 3, null, 'OTHER')", so);
        assertTrue(ok(call(get("/api/v1/finance/order-profits/" + so), admin)).path("pending").toString().contains("还没结汇"), "转客户余额的钱还在账上");
        jdbc.update("update fin_customer_refund set method = 2, bank_account_id = ? where refund_no = 'ITTK1'", usd);
        assertFalse(ok(call(get("/api/v1/finance/order-profits/" + so), admin)).path("pending").toString().contains("还没结汇"));
    }

    @Test
    void 登记到账用订单汇率_不看系统汇率与结汇单() throws Exception {
        receipt("100", LocalDate.now());
        ok(settle(body("100", "716", "0", LocalDate.now())));
        long so = order("1000");
        ok(call(json(post(SO + "/" + so + "/receipts"), write(Map.of("amount", "1000", "receiptDate", LocalDate.now().toString(),
                "bankAccountId", usd))), admin));
        long id = jdbc.queryForObject("select id from payment_receipt where so_id = ? and kind = 2", Long.class, so);
        eq("6.55", rate(id));
        eq("6550.00", (BigDecimal) row(id).get("net_amount_cny"));
    }

    @Test
    void 切换到下单汇率_差异单原单重算_可重复_可恢复_已确认时拒绝() throws Exception {
        long so = order("1000");
        long id = receipt("1000", LocalDate.now());
        claim(so, id);
        // 上一版登记的样子：记账汇率取最近结汇汇率
        jdbc.update("update payment_receipt set exchange_rate = 6.6673, book_rate = 6.6673, amount_cny = 6667.30, net_amount_cny = 6667.30"
                + " where id = ?", id);
        Map<String, Object> before = row(id);
        JsonNode s = ok(settle(body("400", "2681.44", "0", LocalDate.now())));
        JsonNode old = difference(s);
        money("14.52", old.path("gainCny"));
        assertFalse(old.path("overLimit").asBoolean());

        FxCutoverVO preview = cutover.preview(0);
        assertEquals(before, row(id), "预览不改数据");
        money("14.52", difference(s).path("gainCny"));
        FxCutoverVO done = cutover.execute(0);
        assertEquals(1, done.getRestored().size());
        assertEquals(0, done.getDifferences().size());
        assertEquals(old.path("differenceNo").asText(), done.getRecalculated().get(0).getDifferenceNo());
        eq("14.52", done.getRecalculated().get(0).getOldGainCny());
        eq("46.92", done.getGainChange());
        eq(preview.getGainChange().toPlainString(), done.getGainChange());
        eq("-117.30", done.getRevenueChange());
        eq("6550.00", (BigDecimal) row(id).get("net_amount_cny"));
        JsonNode d = difference(s);
        assertEquals(old.path("differenceNo").asText(), d.path("differenceNo").asText());
        money("2620.00", d.path("bookCny"));
        money("61.44", d.path("gainCny"));
        money("61.44", d.path("items").get(0).path("diffCny"));
        assertTrue(d.path("overLimit").asBoolean(), "偏离 2.35%");
        assertEquals(0, cutover.execute(0).getRecalculated().size(), "重复执行没有变化");

        assertEquals(2, cutover.revert(0));
        assertEquals(before, row(id));
        JsonNode back = difference(s);
        money("14.52", back.path("gainCny"));
        assertFalse(back.path("overLimit").asBoolean());

        ok(confirm(back.path("id").asLong(), "", admin));
        BizException e = assertThrows(BizException.class, () -> cutover.preview(0));
        assertTrue(e.getMessage().contains(old.path("differenceNo").asText()), e.getMessage());
        assertEquals(before, row(id));
    }

    @Test
    void 切换后确认了差异单_不能恢复_上一批次不能恢复() throws Exception {
        long id = receipt("1000", LocalDate.now());
        claim(order("1000"), id);
        jdbc.update("update payment_receipt set exchange_rate = 6.6673, book_rate = 6.6673 where id = ?", id);
        JsonNode s = ok(settle(body("400", "2681.44", "0", LocalDate.now())));
        cutover.execute(0);
        ok(confirm(s.path("difference").path("id").asLong(), "已核对水单", admin));
        assertTrue(assertThrows(BizException.class, () -> cutover.revert(0)).getMessage().contains("已确认"));
        eq("6.55", rate(id));

        jdbc.update("update fin_fx_cutover_item set batch = 1 where tenant_id = 0");
        assertTrue(assertThrows(BizException.class, () -> cutover.revert(0)).getMessage().contains("已不能恢复"));
    }

    /** 把收款单改成上一版登记的样子：按 rate 记账并锁定 */
    private void booked(long id, String rate) {
        BigDecimal r = new BigDecimal(rate);
        jdbc.update("update payment_receipt set exchange_rate = ?, book_rate = ?, amount_cny = round(amount * ?, 2),"
                + " net_amount_cny = round(net_amount * ?, 2) where id = ?", r, r, r, r, id);
    }

    @Test
    void 切换两次后恢复_补生成的差异单保持作废() throws Exception {
        long a = receipt("1000", LocalDate.now().minusDays(1));
        long b = receipt("500", LocalDate.now());
        Map<String, Object> before = row(a);
        long settlement = ok(settle(body("1500", "10725", "0", LocalDate.now()))).path("id").asLong();
        claim(order("5000"), a);
        assertEquals(1, cutover.execute(0).getDifferences().size());
        claim(order("5000"), b);
        FxCutoverVO two = cutover.execute(0);
        eq("600.00", two.getRecalculated().get(0).getOldGainCny());
        eq("900.00", two.getRecalculated().get(0).getGainCny());
        cutover.revert(0);
        assertEquals(List.of(3), jdbc.queryForList("select status from fin_fx_difference where tenant_id = 0 and settlement_id = ?",
                Integer.class, settlement));
        assertEquals(before, row(a));
    }

    @Test
    void 切换两次后恢复_收款回到最早的汇率() throws Exception {
        long id = receipt("1000", LocalDate.now());
        ok(settle(body("400", "2860", "0", LocalDate.now())));
        claim(order("5000"), id);
        cutover.execute(0);
        eq("6.55", rate(id));
        ok(call(json(post(FIN + "/" + id + "/unclaim"), write(Map.of("reason", "认错"))), admin));
        long other = order("5000");
        jdbc.update("update sales_order set exchange_rate = 6.60 where id = ?", other);
        claim(other, id);
        cutover.execute(0);
        eq("6.60", rate(id));
        cutover.revert(0);
        eq("7.15", rate(id));
    }

    @Test
    void 已结账月份结过汇_没有差异单_切换时金额不变() throws Exception {
        YearMonth closed = YearMonth.now().minusMonths(2);
        long id = receipt("1000", closed.atDay(3));
        claim(order("1000"), id);
        booked(id, "6.70");
        ok(settle(body("1000", "6700", "0", closed.atDay(10))));
        jdbc.update("insert into inv_period (tenant_id, period_month, status) values (0, ?, 1)", closed.toString());
        FxCutoverVO v = cutover.execute(0);
        eq("0", v.getRevenueChange());
        eq("0", v.getGainChange());
        assertEquals(1, v.getLegacy().size());
        eq("6700.00", (BigDecimal) row(id).get("net_amount_cny"));
    }

    @Test
    void 切换后按下单汇率结汇_没有差异单也要先作废才能恢复() throws Exception {
        long id = receipt("1000", LocalDate.now());
        claim(order("5000"), id);
        booked(id, "6.70");
        cutover.execute(0);
        jdbc.update("update fin_fx_cutover_item set create_time = create_time - interval 1 minute where tenant_id = 0");
        JsonNode s = ok(settle(body("1000", "6550", "0", LocalDate.now())));
        BizException e = assertThrows(BizException.class, () -> cutover.revert(0));
        assertTrue(e.getMessage().contains(s.path("settleNo").asText()), e.getMessage());
        ok(call(json(post(FX + "/" + s.path("id").asLong() + "/void"), write(Map.of("reason", "恢复切换"))), admin));
        cutover.revert(0);
        eq("6.70", rate(id));
    }

    @Test
    void 取消认领后再认领_改用新单据的下单汇率() throws Exception {
        long id = receipt("1000", LocalDate.now());
        claim(order("5000"), id);
        eq("6.55", rate(id));
        ok(call(json(post(FIN + "/" + id + "/unclaim"), write(Map.of("reason", "认错"))), admin));
        long other = order("5000");
        jdbc.update("update sales_order set exchange_rate = 6.60 where id = ?", other);
        claim(other, id);
        eq("6.60", rate(id));
        eq("6600.00", (BigDecimal) row(id).get("net_amount_cny"));
    }

    @Test
    void 确认与作废结汇单同时发生_不留下有效收入() throws Exception {
        receipt("1000", LocalDate.now());
        JsonNode s = ok(settle(body("1000", "7120", "0", LocalDate.now())));
        long hd = s.path("difference").path("id").asLong();
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<JsonNode> c = pool.submit(() -> {
                start.await();
                return confirm(hd, "", admin);
            });
            Future<JsonNode> v = pool.submit(() -> {
                start.await();
                return call(json(post(FX + "/" + s.path("id").asLong() + "/void"), write(Map.of("reason", "录错"))), admin);
            });
            start.countDown();
            c.get();
            ok(v.get());
        } finally {
            pool.shutdownNow();
        }
        assertEquals(3, jdbc.queryForObject("select status from fin_fx_difference where id = ?", Integer.class, hd));
        eq("0", income());
    }

    @Test
    void 切换接口只有平台能用() throws Exception {
        assertEquals(403, perform(get("/api/v1/system/fx-cutover/0/preview"), token("it_lin")).getStatus());
    }
}
