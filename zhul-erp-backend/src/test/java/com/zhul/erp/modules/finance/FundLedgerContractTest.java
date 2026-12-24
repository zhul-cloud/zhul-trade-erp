package com.zhul.erp.modules.finance;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.modules.sales.SalesContractSupport;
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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * spec finance/fund-ledger（openspec fund-accounts tasks 3.9）：每种生成流水的单据，保存后余额变化、作废后回到原值；
 * 起算日之前的单据不记流水；对账生成调整、只能作废最近一次、有对账后不能改起算日。
 */
class FundLedgerContractTest extends SalesContractSupport {

    private static final String FUNDS = "/api/v1/finance/funds";
    private static final String FIN = "/api/v1/finance/receipts";
    private static final String FX = "/api/v1/finance/fx-settlements";
    private static final String FE = "/api/v1/finance/expenses";
    private static final String PAY = "/api/v1/finance/payments";
    /** 起算日只能是今天或以后（之前已登记的单据不会补记流水） */
    private static final LocalDate START = LocalDate.now();
    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D, 'I', 'H', 'D', 'R'};

    private int usd;
    private int cny;
    private int personal;

    @BeforeEach
    void accounts() throws Exception {
        bankAccount("USD");
        usd = jdbc.queryForObject("select min(id) from tenant_bank_account where tenant_id = 0", Integer.class);
        jdbc.update("insert into tenant_bank_account (tenant_id, currency_code, bank_name, account_name, account_no, is_default) "
                + "values (0, 'CNY', '兴业银行', '公司户', '117010100100123456', 0)");
        syncFundAccounts();
        cny = jdbc.queryForObject("select max(id) from tenant_bank_account where tenant_id = 0", Integer.class);
        jdbc.update("insert into tenant_bank_account (tenant_id, account_type, currency_code, bank_name, account_name, account_no, is_default) "
                + "values (0, 2, 'CNY', '兴业银行', '张总', '6229080000001234', 0)");
        syncFundAccounts();
        personal = jdbc.queryForObject("select max(id) from tenant_bank_account where tenant_id = 0", Integer.class);
        Map<String, Object> settings = new HashMap<>();
        settings.put("startDate", START.toString());
        settings.put("openings", java.util.List.of(Map.of("accountId", cny, "currencyCode", "CNY", "openingBalance", "5000")));
        ok(call(json(put(FUNDS + "/settings"), write(settings)), admin));
    }

    private BigDecimal balance(int account, String currency) throws Exception {
        for (JsonNode a : ok(call(get(FUNDS + "/balances"), admin)).path("accounts")) {
            if (a.path("accountId").asInt() == account) {
                for (JsonNode l : a.path("lines")) {
                    if (l.path("currencyCode").asText().equals(currency)) {
                        return new BigDecimal(l.path("balance").asText());
                    }
                }
            }
        }
        throw new AssertionError("没有账户 " + account + " " + currency);
    }

    private static void money(String expected, BigDecimal actual) {
        assertEquals(0, new BigDecimal(expected).compareTo(actual), "期望 " + expected + "，实际 " + actual);
    }

    private long unclaimed(String amount, LocalDate date) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("currencyCode", "USD");
        body.put("amount", amount);
        body.put("receiptDate", date.toString());
        body.put("bankAccountId", usd);
        body.put("payer", "ACROBOT TECHNOLOGIES PVT LTD");
        return ok(call(json(post(FIN + "/unclaimed"), write(body)), admin)).path("id").asLong();
    }

    @Test
    void receipt_saveAddsVoidRestores_beforeStartDateNotPosted() throws Exception {
        money("5000", balance(cny, "CNY"));
        long id = unclaimed("1000", LocalDate.now());
        money("1000", balance(usd, "USD"));
        ok(call(json(post(FIN + "/" + id + "/void"), "{\"reason\":\"登记错\"}"), admin));
        money("0", balance(usd, "USD"));
        assertEquals(2, jdbc.queryForObject("select count(*) from fin_fund_txn where tenant_id = 0 and source_type = 'SK'", Integer.class),
                "作废生成一笔冲销流水，原流水保留");

        unclaimed("300", START.minusDays(1));
        money("0", balance(usd, "USD"));
    }

    @Test
    void transfer_sameCurrencyOnly_voidRestores() throws Exception {
        // 起算日不能设成过去：那段时间已登记的单据不会补记流水
        Map<String, Object> past = new HashMap<>();
        past.put("startDate", START.minusDays(1).toString());
        assertTrue(fail(call(json(put(FUNDS + "/settings"), write(past)), admin)).path("message").asText().startsWith("资金起算日不能早于今天"));

        Map<String, Object> t = new HashMap<>();
        // 起算日前的转账不记流水，直接拦下
        t.put("transferDate", START.minusDays(1).toString());
        t.put("outAccountId", cny);
        t.put("inAccountId", personal);
        t.put("currencyCode", "CNY");
        t.put("amount", "2000");
        assertTrue(fail(call(json(post(FUNDS + "/transfers"), write(t)), admin)).path("message").asText().startsWith("转账日期不能早于资金起算日"));

        t.put("transferDate", LocalDate.now().toString());
        t.put("outAccountId", cny);
        t.put("inAccountId", personal);
        t.put("currencyCode", "CNY");
        t.put("amount", "2000");
        JsonNode zz = ok(call(json(post(FUNDS + "/transfers"), write(t)), admin));
        assertTrue(zz.path("transferNo").asText().contains("ZZ"));
        money("3000", balance(cny, "CNY"));
        money("2000", balance(personal, "CNY"));
        ok(call(json(post(FUNDS + "/transfers/" + zz.path("id").asLong() + "/void"), "{\"reason\":\"转错\"}"), admin));
        money("5000", balance(cny, "CNY"));
        money("0", balance(personal, "CNY"));

        t.put("inAccountId", usd);
        assertTrue(fail(call(json(post(FUNDS + "/transfers"), write(t)), admin)).path("message").asText().contains("同币种"));
    }

    @Test
    void fxSettlement_outAndIn_voidRestores() throws Exception {
        unclaimed("1000", LocalDate.now());
        Map<String, Object> b = new HashMap<>();
        b.put("settleDate", LocalDate.now().toString());
        b.put("currencyCode", "USD");
        b.put("amount", "1000");
        b.put("amountCny", "7000");
        b.put("slipVerified", true);
        b.put("bankAccountId", cny);
        b.put("idempotencyKey", UUID.randomUUID().toString());
        assertTrue(fail(call(json(post(FX), write(b)), admin)).path("message").asText().contains("须选择我方账户"),
                "起算日之后结汇单必须选转出账户");
        b.put("outAccountId", usd);
        JsonNode jh = ok(call(json(post(FX), write(b)), admin));
        money("0", balance(usd, "USD"));
        money("12000", balance(cny, "CNY"));
        ok(call(json(post(FX + "/" + jh.path("id").asLong() + "/void"), "{\"reason\":\"汇率录错\"}"), admin));
        money("1000", balance(usd, "USD"));
        money("5000", balance(cny, "CNY"));
    }

    @Test
    void refund_paysOutOfReceiptAccount_voidRestores() throws Exception {
        long customer = customer("ACROBOT Automacao", "Brazil");
        long q = quotation(customer, 2, "USD", null, l("6ES7214-1AG40-0XB0", 1, "5000", "1000"));
        JsonNode draft = ok(createPi(quotationItemIds(q)));
        long pi = draft.path("id").asLong();
        Map<String, Object> body = saveBody(draft);
        body.put("bankAccountId", usd);
        ((java.util.List<?>) body.get("fees")).clear();
        ok(savePi(pi, body));
        ok(send(pi));
        confirmReceipt(pi, "1000", null, false, admin);
        money("1000", balance(usd, "USD"));
        ok(call(json(post(PI + "/" + pi + "/convert"), "{}"), admin));
        long so = jdbc.queryForObject("select max(id) from sales_order where tenant_id = 0 and pi_id = ?", Long.class, pi);

        Map<String, Object> tk = new HashMap<>();
        tk.put("soId", so);
        tk.put("refundDate", LocalDate.now().toString());
        tk.put("reason", "QUALITY");
        tk.put("amount", "200");
        tk.put("method", 2);
        tk.put("bankAccountId", usd);
        tk.put("attachmentIds", java.util.List.of(ok(call(multipart("/api/v1/attachments")
                .file(new MockMultipartFile("file", "回单.png", "image/png", PNG)).param("ownerType", "REFUND"), admin)).path("id").asLong()));
        JsonNode refund = ok(call(json(post("/api/v1/finance/refunds"), write(tk)), admin));
        money("800", balance(usd, "USD"));
        ok(call(json(post("/api/v1/finance/refunds/" + refund.path("id").asLong() + "/void"), "{\"reason\":\"录错\"}"), admin));
        money("1000", balance(usd, "USD"));
    }

    @Test
    void accountDeduct_expenseCreatesPaidPayment_voidPaymentRestores() throws Exception {
        Map<String, Object> fe = new HashMap<>();
        fe.put("name", "阿里巴巴推广费");
        fe.put("occurDate", LocalDate.now().toString());
        fe.put("payeeType", 4);
        fe.put("payeeName", "阿里巴巴");
        fe.put("currencyCode", "CNY");
        fe.put("amount", 120);
        fe.put("method", 4);
        fe.put("bankAccountId", cny);
        assertEquals("账户扣款请上传扣费截图", fail(call(json(post(FE), write(fe)), admin)).path("message").asText());
        fe.put("attachmentIds", java.util.List.of(ok(call(multipart("/api/v1/attachments")
                .file(new MockMultipartFile("file", "扣费.png", "image/png", PNG)).param("ownerType", "EXPENSE"), admin)).path("id").asLong()));
        JsonNode expense = ok(call(json(post(FE), write(fe)), admin));
        money("4880", balance(cny, "CNY"));
        long payment = expense.path("paymentId").asLong();
        assertTrue(payment > 0, "账户扣款生成付款单");
        ok(call(json(post(PAY + "/" + payment + "/void"), "{\"reason\":\"扣款退回\"}"), admin));
        money("5000", balance(cny, "CNY"));
    }

    @Test
    void reconcile_adjustsBalance_onlyLatestVoidable_locksStartDate() throws Exception {
        Map<String, Object> r = new HashMap<>();
        r.put("accountId", cny);
        r.put("currencyCode", "CNY");
        r.put("reconcileDate", LocalDate.now().toString());
        r.put("actualBalance", "4990");
        assertEquals("平台、公司账户有差额时请写明原因", fail(call(json(post(FUNDS + "/reconciles"), write(r)), admin)).path("message").asText());
        r.put("note", "银行年费");
        JsonNode first = ok(call(json(post(FUNDS + "/reconciles"), write(r)), admin));
        money("-10", new BigDecimal(first.path("diffAmount").asText()));
        assertEquals("未登记收支", first.path("diffKind").asText());
        money("4990", balance(cny, "CNY"));
        // 流水每行的方向与顶部算式一致：对账调整只进「调整」，各列相加等于算式各项
        JsonNode ledger = ok(call(get(FUNDS + "/ledger?accountId=" + cny + "&currencyCode=CNY&dateFrom=" + START
                + "&dateTo=" + LocalDate.now()), admin));
        BigDecimal in = BigDecimal.ZERO;
        BigDecimal out = BigDecimal.ZERO;
        BigDecimal adj = BigDecimal.ZERO;
        for (JsonNode x : ledger.path("records")) {
            BigDecimal amt = new BigDecimal(x.path("amount").asText());
            switch (x.path("direction").asInt()) {
                case 1 -> in = in.add(amt);
                case 2 -> out = out.subtract(amt);
                case 3 -> adj = adj.add(amt);
                default -> throw new AssertionError("流水没有方向：" + x);
            }
        }
        money(ledger.path("income").asText(), in);
        money(ledger.path("expense").asText(), out);
        money(ledger.path("adjust").asText(), adj);
        money("-10", adj);

        r.put("reconcileDate", LocalDate.now().toString());
        r.put("actualBalance", "4990");
        ok(call(json(post(FUNDS + "/reconciles"), write(r)), admin));
        assertTrue(fail(call(json(post(FUNDS + "/reconciles/" + first.path("id").asLong() + "/void"), "{\"reason\":\"重对\"}"), admin))
                .path("message").asText().startsWith("只能作废最近一次对账"));

        Map<String, Object> settings = new HashMap<>();
        settings.put("startDate", START.minusDays(1).toString());
        assertEquals("已有对账记录，资金起算日不能再改", fail(call(json(put(FUNDS + "/settings"), write(settings)), admin)).path("message").asText());

        // 个人账户差额记非业务收支，不用写说明
        Map<String, Object> p = new HashMap<>();
        p.put("accountId", personal);
        p.put("currencyCode", "CNY");
        p.put("reconcileDate", LocalDate.now().toString());
        p.put("actualBalance", "50");
        JsonNode pr = ok(call(json(post(FUNDS + "/reconciles"), write(p)), admin));
        assertEquals("非业务收支", pr.path("diffKind").asText());
        money("50", balance(personal, "CNY"));
        ok(call(json(post(FUNDS + "/reconciles/" + pr.path("id").asLong() + "/void"), "{\"reason\":\"重对\"}"), admin));
        money("0", balance(personal, "CNY"));
    }
}
