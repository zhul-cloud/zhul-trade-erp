package com.zhul.erp.modules.finance;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.modules.sales.SalesContractSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import static com.zhul.erp.support.TestDates.today;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** spec finance/fx-settlement 与 sales/payment-receipt（到账按记账汇率锁定、已结汇不能作废） */
class FxSettlementContractTest extends SalesContractSupport {

    private static final String FX = "/api/v1/finance/fx-settlements";
    private static final String FIN = "/api/v1/finance/receipts";
    private static final String PI = "/api/v1/sales/pis";

    private int usdBank;
    private int cnyBank;

    @BeforeEach
    void banks() {
        bankAccount("USD");
        usdBank = jdbc.queryForObject("select min(id) from tenant_bank_account where tenant_id = 0 and currency_code = 'USD'", Integer.class);
        jdbc.update("insert into tenant_bank_account (tenant_id, currency_code, bank_name, account_name, account_no, is_default) "
                + "values (0, 'CNY', '招商银行', '基本户', '6225888866886688', 0)");
        syncFundAccounts();
        cnyBank = jdbc.queryForObject("select max(id) from tenant_bank_account where tenant_id = 0", Integer.class);
    }

    private long unclaimed(String amount, int daysAgo, String payer) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("currencyCode", "USD");
        body.put("amount", amount);
        body.put("receiptDate", LocalDate.now().minusDays(daysAgo).toString());
        body.put("bankAccountId", usdBank);
        body.put("payer", payer);
        return ok(call(json(post(FIN + "/unclaimed"), write(body)), admin)).path("id").asLong();
    }

    private Map<String, Object> settleBody(String amount, String cny) {
        Map<String, Object> b = new HashMap<>();
        b.put("settleDate", LocalDate.now().toString());
        b.put("currencyCode", "USD");
        b.put("amount", amount);
        b.put("amountCny", cny);
        b.put("bankAccountId", cnyBank);
        b.put("slipVerified", true);
        b.put("idempotencyKey", UUID.randomUUID().toString());
        return b;
    }

    private JsonNode settle(String amount, String cny) throws Exception {
        return call(json(post(FX), write(settleBody(amount, cny))), admin);
    }

    private Map<String, Object> receipt(long id) {
        return jdbc.queryForMap("select net_amount_cny, amount_cny, exchange_rate, settled_amount, settle_status, rate_source "
                + "from payment_receipt where id = ?", id);
    }

    private static boolean blank(JsonNode n) {
        return n.isMissingNode() || n.isNull() || n.asText().isEmpty();
    }

    private static void eq(String expected, Object actual) {
        assertEquals(0, new java.math.BigDecimal(expected).compareTo((java.math.BigDecimal) actual), "期望 " + expected + "，实际 " + actual);
    }

    @Test
    void fifoAcrossReceipts_partial_estimate_overBalance_voidLatestOnly_receiptVoidGuard_idempotent() throws Exception {
        long a = unclaimed("1000", 10, "Hector Martinez");
        long b = unclaimed("2000", 7, "ACROBOT");
        long c = unclaimed("500", 3, "PT. Indo Mulia Indah");
        assertEquals(1, ((Number) receipt(a).get("settle_status")).intValue());
        eq("7150.00", receipt(a).get("net_amount_cny"));

        JsonNode pending = ok(call(get(FX + "/pending"), admin)).get(0);
        money("3500.00", pending.path("balance"));
        money("25025.00", pending.path("bookCny"));
        assertEquals(3, pending.path("receipts").size());

        assertEquals("人民币到账不需要结汇", fail(call(json(post(FX), write(new HashMap<>(settleBody("100", "700")) {{
            put("currencyCode", "CNY");
        }})), admin)).path("message").asText());
        Map<String, Object> wrongBank = settleBody("100", "680");
        wrongBank.put("bankAccountId", usdBank);
        assertEquals("入账账户须有人民币", fail(call(json(post(FX), write(wrongBank)), admin)).path("message").asText());

        // 第一批：USD 2,500 → ¥17,000，汇率 6.8
        Map<String, Object> first = settleBody("2500", "17000");
        JsonNode s1 = ok(call(json(post(FX), write(first)), admin));
        assertEquals("JH" + today() + "001", s1.path("settleNo").asText());
        money("6.800000", s1.path("exchangeRate"));
        assertEquals(2, s1.path("allocations").size());
        assertEquals(s1.path("id").asLong(), ok(call(json(post(FX), write(first)), admin)).path("id").asLong(), "幂等");
        eq("7150.00", receipt(a).get("net_amount_cny"));
        eq("7150.00", receipt(a).get("amount_cny"));
        eq("7.150000", receipt(a).get("exchange_rate"));
        assertEquals(3, ((Number) receipt(a).get("settle_status")).intValue());
        assertEquals(3, ((Number) receipt(a).get("rate_source")).intValue());
        // B 结了 1,500，剩 500；结汇不改变到账的汇率与人民币
        eq("14300.00", receipt(b).get("net_amount_cny"));
        eq("1500.00", receipt(b).get("settled_amount"));
        assertEquals(2, ((Number) receipt(b).get("settle_status")).intValue());
        eq("3575.00", receipt(c).get("net_amount_cny"));
        assertEquals("结汇金额超过待结汇余额 USD 1,000.00", fail(settle("1200", "8000")).path("message").asText());

        // 第二批：USD 1,000 → ¥6,900，汇率 6.9；B 分两次结完，汇率不变
        JsonNode s2 = ok(settle("1000", "6900"));
        eq("14300.00", receipt(b).get("net_amount_cny"));
        eq("7.150000", receipt(b).get("exchange_rate"));
        assertEquals(3, ((Number) receipt(b).get("settle_status")).intValue());
        eq("3575.00", receipt(c).get("net_amount_cny"));
        assertEquals(0, ok(call(get(FX + "/pending"), admin)).size());

        // 已结汇的到账不能作废；只能作废最新的结汇单
        assertEquals("这笔到账已结汇（" + s1.path("settleNo").asText() + "），请先作废结汇单",
                fail(call(json(post(FIN + "/" + a + "/void"), write(Map.of("reason", "x"))), admin)).path("message").asText());
        assertEquals("请先作废之后的结汇单 " + s2.path("settleNo").asText(),
                fail(call(json(post(FX + "/" + s1.path("id").asLong() + "/void"), write(Map.of("reason", "x"))), admin)).path("message").asText());
        JsonNode voided = ok(call(json(post(FX + "/" + s2.path("id").asLong() + "/void"), write(Map.of("reason", "入账金额填错"))), admin));
        assertEquals(2, voided.path("status").asInt());
        eq("14300.00", receipt(b).get("net_amount_cny"));
        assertEquals(2, ((Number) receipt(b).get("settle_status")).intValue());
        eq("3575.00", receipt(c).get("net_amount_cny"));
        assertEquals(1, ((Number) receipt(c).get("settle_status")).intValue());
        money("1000.00", ok(call(get(FX + "/pending"), admin)).get(0).path("balance"));

        assertEquals(1, ok(call(get(FX), admin)).path("total").asInt(), "作废的默认不显示");
    }

    @Test
    void platformFeeConvertsAtBookRate_newReceiptIgnoresSettlementRate() throws Exception {
        long customer = customer("Hoorain HTF", "India");
        long pi = sentPi(quotationItemIds(quotation(customer, 2, "USD", null, l("6ES7214-1AG40-0XB0", 1, "5000", "1000"))), null);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("paymentMethod", "ALIBABA_TA");
        body.put("platformOrderNo", "241009001234");
        body.put("amount", "1000");
        body.put("platformFee", "25");
        body.put("receiptDate", LocalDate.now().toString());
        body.put("bankAccountId", platformAccount("proforma_invoice", pi, "ALIBABA_TA"));
        ok(call(json(post(PI + "/" + pi + "/platform-receipts"), write(body)), admin));
        long id = jdbc.queryForObject("select id from payment_receipt where pi_id = ? and kind = 2", Long.class, pi);

        JsonNode s = ok(settle("975", "6922.50"));
        Map<String, Object> r = receipt(id);
        eq("6971.25", r.get("net_amount_cny"));
        eq("7150.00", r.get("amount_cny"));
        eq("7.150000", r.get("exchange_rate"));
        // 收款记录：结汇状态筛选与结汇单编号
        JsonNode done = ok(call(json(post(FIN + "/records"), write(Map.of("settleStatus", 3))), admin));
        assertEquals(1, done.path("total").asInt());
        assertEquals(s.path("settleNo").asText(), done.path("records").get(0).path("settleNos").get(0).asText());
        assertEquals(0, ok(call(json(post(FIN + "/records"), write(Map.of("settleStatus", 1))), admin)).path("total").asInt());

        // 之后新登记的未认领到账仍按系统汇率记账，与结汇单无关
        long later = unclaimed("100", 0, "Natty Jantima");
        eq("715.00", receipt(later).get("net_amount_cny"));
        assertEquals(3, ((Number) receipt(later).get("rate_source")).intValue());
    }

    @Test
    void settlementFee_rateBeforeFee_feeSplitByAllocatedAmount() throws Exception {
        long a = unclaimed("600", 2, "Natty Jantima");
        long b = unclaimed("400", 1, "Erik Larsson");
        Map<String, Object> bad = settleBody("1000", "7128");
        bad.put("feeAmount", "1000");
        assertEquals("手续费须小于结汇金额", call(json(post(FX), write(bad)), admin).path("message").asText());

        Map<String, Object> body = settleBody("1000", "7128");
        body.put("feeAmount", "10");
        JsonNode s = ok(call(json(post(FX), write(body)), admin));
        eq("7.200000", s.path("exchangeRate").decimalValue());
        eq("10.00", s.path("feeAmount").decimalValue());
        eq("72.00", s.path("feeAmountCny").decimalValue());
        // 手续费按分摊的结汇金额比例分到收款；收款人民币不变，手续费进汇兑差异单
        eq("4290.00", receipt(a).get("net_amount_cny"));
        eq("2860.00", receipt(b).get("net_amount_cny"));
        eq("43.20", jdbc.queryForObject("select fee_amount_cny from fin_fx_settlement_allocation where receipt_id = ?", java.math.BigDecimal.class, a));
        eq("28.80", jdbc.queryForObject("select fee_amount_cny from fin_fx_settlement_allocation where receipt_id = ?", java.math.BigDecimal.class, b));
        JsonNode detail = ok(call(get(FX + "/" + s.path("id").asLong()), admin));
        eq("72.00", detail.path("allocations").get(0).path("feeAmountCny").decimalValue()
                .add(detail.path("allocations").get(1).path("feeAmountCny").decimalValue()));
    }

    /** audit BUS-008：部分结汇的到账在作废后，已结汇额必须回到有效分摊合计，不被数据库旧版本覆盖 */
    @Test
    void voidPartialSettlement_restoresSettledAmountToValidAllocations() throws Exception {
        long a = unclaimed("100", 1, "Siam Automation");
        JsonNode s = ok(settle("50", "350"));
        eq("50", receipt(a).get("settled_amount"));
        assertEquals(2, ((Number) receipt(a).get("settle_status")).intValue(), "部分结汇");

        ok(call(json(post(FX + "/" + s.path("id").asLong() + "/void"), write(Map.of("reason", "金额填错"))), admin));
        java.math.BigDecimal allocated = jdbc.queryForObject("select coalesce(sum(amount), 0) from fin_fx_settlement_allocation "
                + "where receipt_id = ? and deleted_at is null", java.math.BigDecimal.class, a);
        eq("0", allocated);
        eq("0", receipt(a).get("settled_amount"));
        assertEquals(1, ((Number) receipt(a).get("settle_status")).intValue(), "回到未结汇");
        money("100.00", ok(call(get(FX + "/pending"), admin)).get(0).path("balance"));
    }

    // ---------------------------------------------------------------- 结汇单详情（change finance-ap-fx-docs）

    @Test
    void settlementDoc_detailRelatedLogs_remark_blockingNo_readOnlyAfterVoid() throws Exception {
        unclaimed("1000", 5, "Hector Martinez");
        unclaimed("1000", 3, "ACROBOT");
        JsonNode s1 = ok(settle("800", "5600"));
        JsonNode s2 = ok(settle("700", "4900"));
        long id1 = s1.path("id").asLong();
        long id2 = s2.path("id").asLong();

        JsonNode d = ok(call(get(FX + "/" + id2), admin));
        assertEquals(3, d.path("related").size());
        assertEquals("SK", d.path("related").get(0).path("type").asText());
        assertEquals("HD", d.path("related").get(2).path("type").asText());
        assertEquals("登记", d.path("logs").get(0).path("action").asText());
        assertTrue(d.path("editable").asBoolean());
        assertTrue(blank(d.path("blockingNo")));
        assertEquals(s2.path("settleNo").asText(), ok(call(get(FX + "/" + id1), admin)).path("blockingNo").asText());

        JsonNode r = ok(call(json(post(FX + "/" + id2 + "/remark"), "{\"remark\":\"招行结汇\"}"), admin));
        assertEquals("招行结汇", r.path("remark").asText());
        assertEquals("修改备注", r.path("logs").get(0).path("action").asText());

        // 作废后只读，仍显示作废前的分摊
        ok(call(json(post(FX + "/" + id2 + "/void"), write(Map.of("reason", "入账金额填错"))), admin));
        JsonNode v = ok(call(get(FX + "/" + id2), admin));
        assertFalse(v.path("editable").asBoolean());
        assertEquals(2, v.path("allocations").size());
        assertEquals("作废", v.path("logs").get(0).path("action").asText());
        assertEquals("结汇单已作废", fail(call(json(post(FX + "/" + id2 + "/remark"), "{\"remark\":\"x\"}"), admin))
                .path("message").asText());
        assertTrue(blank(ok(call(get(FX + "/" + id1), admin)).path("blockingNo")), "之后的作废了，这张成为最新");
    }
}
