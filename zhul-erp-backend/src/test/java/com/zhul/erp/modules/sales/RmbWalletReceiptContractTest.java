package com.zhul.erp.modules.sales;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** spec sales/payment-receipt「人民币收取外币单据」与 finance/fx-settlement（openspec rmb-wallet-receipt） */
class RmbWalletReceiptContractTest extends SalesContractSupport {

    private static final String FIN = "/api/v1/finance/receipts";
    private static final String FX = "/api/v1/finance/fx-settlements";
    private static final int BTN_CLAIM = 110184;

    private int usdBank;
    private int cnyWallet;

    @BeforeEach
    void banks() {
        bankAccount("USD");
        usdBank = jdbc.queryForObject("select min(id) from tenant_bank_account where tenant_id = 0 and currency_code = 'USD'", Integer.class);
        jdbc.update("insert into tenant_bank_account (tenant_id, account_type, pay_channel, currency_code, bank_name, account_name, account_no, is_default) "
                + "values (0, 2, 2, 'CNY', '支付宝', '张总', '13800008866', 0)");
        syncFundAccounts();
        cnyWallet = jdbc.queryForObject("select max(id) from tenant_bank_account where tenant_id = 0", Integer.class);
    }

    /** 合计 USD 1,000.00 的已发送 PI */
    private long pi1000(String customer) throws Exception {
        long c = customer(customer, "India");
        return sentPi(quotationItemIds(quotation(c, 2, "USD", null, l("6ES7214-1AG40-0XB0", 1, "5000", "1000"))), null);
    }

    private JsonNode confirm(long piId, int bank, String amount, String receivedCny, Long slipId, boolean feeDiff) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("amount", amount);
        body.put("receiptDate", LocalDate.now().toString());
        body.put("bankAccountId", bank);
        body.put("receivedAmount", receivedCny);
        body.put("slipId", slipId);
        body.put("feeDiff", feeDiff);
        body.put("paymentMethod", "ALIPAY");
        return call(json(post(PI + "/" + piId + "/receipts"), write(body)), admin);
    }

    private static JsonNode last(JsonNode pi) {
        JsonNode list = pi.path("receipts");
        return list.get(list.size() - 1);
    }

    private Map<String, Object> row(long id) {
        return jdbc.queryForMap("select currency_code, amount, net_amount, exchange_rate, amount_cny, net_amount_cny, rate_source, "
                + "settle_status, settled_amount, received_currency, received_amount from payment_receipt where id = ?", id);
    }

    private static void eq(String expected, Object actual) {
        assertEquals(0, new BigDecimal(expected).compareTo(new BigDecimal(String.valueOf(actual))), expected + " ≠ " + actual);
    }

    @Test
    void usdPiPaidByAlipay_slipCarriesCny_rateFixed_notSettled_wrongCurrencyRejected() throws Exception {
        long id = pi1000("PRIME CONTROLS");
        // 支付宝、微信付的都是人民币：外币单据不填客户实付人民币不能上传（BUS-124）
        assertEquals("客户用支付宝付的是人民币，请填写客户实付人民币", fail(call(multipart(PI + "/" + id + "/slips")
                .file(new MockMultipartFile("files", "alipay.png", "image/png", PNG))
                .param("amount", "1000").param("paidDate", LocalDate.now().toString())
                .param("paymentMethod", "ALIPAY"), admin)).path("message").asText());
        JsonNode afterSlip = ok(call(multipart(PI + "/" + id + "/slips")
                .file(new MockMultipartFile("files", "alipay.png", "image/png", PNG))
                .param("amount", "1000").param("paidDate", LocalDate.now().toString())
                .param("paymentMethod", "ALIPAY").param("receivedCny", "7150"), admin));
        JsonNode slip = afterSlip.path("receipts").get(0);
        assertEquals("CNY", slip.path("receivedCurrency").asText());
        money("7150", slip.path("receivedAmount"));

        assertEquals("请填写实收人民币", fail(confirm(id, cnyWallet, "1000", null, null, false)).path("message").asText());
        jdbc.update("insert into tenant_bank_account (tenant_id, currency_code, bank_name, account_name, account_no, is_default) "
                + "values (0, 'EUR', 'Deutsche Bank', 'Fouwell', '1234567890', 0)");
        syncFundAccounts();
        int eur = jdbc.queryForObject("select max(id) from tenant_bank_account where tenant_id = 0", Integer.class);
        String wrongCurrency = fail(confirm(id, eur, "1000", null, null, false)).path("message").asText();
        assertTrue(wrongCurrency.contains("没有") && wrongCurrency.endsWith("的币种 USD，请换一个账户"), wrongCurrency);

        JsonNode pi = ok(confirm(id, cnyWallet, "1000", "7150", slip.path("id").asLong(), false));
        assertEquals(4, pi.path("receiptStatus").asInt(), "抵扣金额按 PI 币种计入，已到账");
        money("1000", pi.path("receivedAmount"));
        JsonNode r = last(pi);
        assertEquals(6, r.path("rateSource").asInt(), "人民币收款");
        assertEquals(0, r.path("settleStatus").asInt(), "不参与结汇");
        assertEquals("CNY", r.path("receivedCurrency").asText());
        money("7150", r.path("receivedAmount"));
        money("7.150000", r.path("exchangeRate"));
        money("7150", r.path("netAmountCny"));
        money("7150", r.path("amountCny"));
    }

    @Test
    void feeDiffOnOffset_voidRecalculates() throws Exception {
        long id = pi1000("Siam Automation");
        JsonNode pi = ok(confirm(id, cnyWallet, "970", "6800", null, true));
        assertEquals(4, pi.path("receiptStatus").asInt(), "差额 USD 30 记为手续费，已结清");
        JsonNode r = last(pi);
        money("30", r.path("feeDiff"));
        money("7.010309", r.path("exchangeRate"));

        JsonNode voided = ok(call(json(post(PI + "/" + id + "/receipts/" + r.path("id").asLong() + "/void"),
                "{\"reason\":\"抵扣金额录错\"}"), admin));
        assertEquals(1, voided.path("receiptStatus").asInt());
        money("0", voided.path("receivedAmount"));
    }

    @Test
    void cnyUnclaimed_claimedToUsdPi_withOffset_unclaimRestores() throws Exception {
        long id = pi1000("ACROBOT");
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("currencyCode", "CNY");
        body.put("amount", "3550");
        body.put("receiptDate", LocalDate.now().toString());
        body.put("bankAccountId", cnyWallet);
        body.put("payer", "");
        long cny = ok(call(json(post(FIN + "/unclaimed"), write(body)), admin)).path("id").asLong();

        loginWithResources("it_rmb_rep", MENU_PI, BTN_SLIP, BTN_CLAIM);
        String rep = token("it_rmb_rep");
        JsonNode claimable = ok(call(get(PI + "/" + id + "/claimable-receipts"), rep));
        assertTrue(java.util.stream.StreamSupport.stream(claimable.spliterator(), false).anyMatch(x -> x.path("id").asLong() == cny),
                "美元 PI 的候选包含人民币到账");
        assertEquals("请填写抵扣金额（USD）",
                fail(call(json(post(PI + "/" + id + "/claim"), "{\"receiptId\":" + cny + "}"), rep)).path("message").asText());
        JsonNode claimed = ok(call(json(post(PI + "/" + id + "/claim"), "{\"receiptId\":" + cny + ",\"offsetAmount\":500}"), rep));
        money("500", claimed.path("receivedAmount"));
        Map<String, Object> after = row(cny);
        assertEquals("USD", after.get("currency_code"));
        eq("500", after.get("amount"));
        eq("3550", after.get("received_amount"));
        eq("7.100000", after.get("exchange_rate"));
        eq("3550", after.get("net_amount_cny"));
        assertEquals(6, ((Number) after.get("rate_source")).intValue());

        loginAsAdmin("it_sales_admin");
        admin = token("it_sales_admin");
        ok(call(json(post(FIN + "/" + cny + "/unclaim"), "{\"reason\":\"认领错 PI\"}"), admin));
        Map<String, Object> back = row(cny);
        assertEquals("CNY", back.get("currency_code"));
        eq("3550", back.get("amount"));
        eq("1", back.get("exchange_rate"));
        eq("3550", back.get("net_amount_cny"));
        assertEquals("", back.get("received_currency"));
        assertEquals(null, back.get("received_amount"));
        money("0", ok(call(get(PI + "/" + id), admin)).path("receivedAmount"));
    }

    @Test
    void fxSettlementSkipsRmbReceipt() throws Exception {
        long a = pi1000("Delta Industrial");
        long b = pi1000("Nordic Valve");
        long rmb = last(ok(confirm(a, cnyWallet, "1000", "7150", null, false))).path("id").asLong();
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("amount", "500");
        body.put("receiptDate", LocalDate.now().toString());
        body.put("bankAccountId", usdBank);
        long usd = last(ok(call(json(post(PI + "/" + b + "/receipts"), write(body)), admin))).path("id").asLong();
        assertEquals(1, ((Number) row(usd).get("settle_status")).intValue());

        jdbc.update("insert into tenant_bank_account (tenant_id, currency_code, bank_name, account_name, account_no, is_default) "
                + "values (0, 'CNY', '招商银行', '基本户', '6225888866886688', 0)");
        syncFundAccounts();
        int cnyBank = jdbc.queryForObject("select max(id) from tenant_bank_account where tenant_id = 0", Integer.class);
        Map<String, Object> s = new HashMap<>();
        s.put("settleDate", LocalDate.now().toString());
        s.put("currencyCode", "USD");
        s.put("amount", "500");
        s.put("amountCny", "3525");
        s.put("bankAccountId", cnyBank);
        s.put("idempotencyKey", UUID.randomUUID().toString());
        ok(call(json(post(FX), write(s)), admin));

        assertEquals(3, ((Number) row(usd).get("settle_status")).intValue(), "普通美元到账被结完");
        Map<String, Object> r = row(rmb);
        assertEquals(0, ((Number) r.get("settle_status")).intValue());
        eq("0", r.get("settled_amount"));
        eq("7150", r.get("net_amount_cny"));
        eq("7.150000", r.get("exchange_rate"));
    }
}
