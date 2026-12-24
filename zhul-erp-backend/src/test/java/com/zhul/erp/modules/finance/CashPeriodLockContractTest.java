package com.zhul.erp.modules.finance;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.modules.sales.SalesContractSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** 结账锁定扩到收付款单据（openspec finance-vouchers-cash 任务 4.1，spec finance/business-voucher「结账锁定」） */
class CashPeriodLockContractTest extends SalesContractSupport {

    private static final String P = "/api/v1/finance/periods";
    private static final String RC = "/api/v1/finance/receipts";
    private static final String FX = "/api/v1/finance/fx-settlements";
    private static final String PY = "/api/v1/finance/payments";
    private static final String TK = "/api/v1/finance/refunds";

    private final YearMonth closed = YearMonth.now().minusMonths(2);
    private int usd;
    private int cny;
    /** 没有结汇的到账（第一笔已被结汇单占用） */
    private long receipt;
    private long settlement;
    private long payment;
    private long refund;

    @BeforeEach
    void data() throws Exception {
        usd = account("USD");
        cny = account("CNY");
        unclaimed(closed.atDay(3), "1000");
        receipt = unclaimed(closed.atDay(4), "500");
        settlement = ok(call(json(post(FX), write(settleBody(closed.atDay(10), "1000", "7100"))), admin)).path("id").asLong();

        long supplier = supplier("锁定供应商", null);
        jdbc.update("insert into fin_payment (tenant_id, payment_no, kind, payee_type, supplier_id, method, bank_account_id, pay_date,"
                + " currency_code, amount, amount_cny, idempotency_key) values (0, 'PY-LOCK', 1, 1, ?, 1, ?, ?, 'CNY', 100, 100, 'it-lock')",
                supplier, cny, closed.atDay(12));
        payment = jdbc.queryForObject("select max(id) from fin_payment where tenant_id = 0", Long.class);

        long customer = customer("锁定客户", "US");
        jdbc.update("insert into sales_order (tenant_id, so_no, customer_id, currency_code) values (0, 'SO-LOCK', ?, 'USD')", customer);
        long so = jdbc.queryForObject("select max(id) from sales_order where tenant_id = 0", Long.class);
        jdbc.update("insert into fin_customer_refund (tenant_id, refund_no, refund_type, so_id, customer_id, refund_date, reason,"
                + " currency_code, amount, exchange_rate, amount_cny, method, bank_account_id, status) values"
                + " (0, 'TK-LOCK', 1, ?, ?, ?, 'QUALITY', 'USD', 10, 7.100000, 71, 2, ?, 1)", so, customer, closed.atDay(15), usd);
        refund = jdbc.queryForObject("select max(id) from fin_customer_refund where tenant_id = 0", Long.class);

        // 结汇差异没确认时不能结账（openspec fx-difference-confirm）
        assertEquals("还有 1 张汇兑差异单没确认", fail(call(post(P + "/" + closed + "/close"), admin)).path("message").asText());
        long difference = jdbc.queryForObject("select id from fin_fx_difference where settlement_id = ?", Long.class, settlement);
        ok(call(json(post("/api/v1/finance/fx-differences/" + difference + "/confirm"), "{}"), admin));
        ok(call(post(P + "/" + closed + "/close"), admin));
    }

    @AfterEach
    void cleanup() {
        jdbc.update("delete from tenant_bank_account where tenant_id = 0");
    }

    private int account(String currency) {
        jdbc.update("insert into tenant_bank_account (tenant_id, account_type, currency_code, bank_name, account_name, account_no, is_default,"
                + " status) values (0, 1, ?, '招商银行', '福唯', ?, 0, 1)", currency, "6214" + System.nanoTime() % 100_000_000L);
        syncFundAccounts();
        return jdbc.queryForObject("select max(id) from tenant_bank_account where tenant_id = 0", Integer.class);
    }

    private long unclaimed(LocalDate date, String amount) throws Exception {
        Map<String, Object> b = new LinkedHashMap<>();
        b.put("currencyCode", "USD");
        b.put("amount", amount);
        b.put("receiptDate", date.toString());
        b.put("bankAccountId", usd);
        b.put("payer", "ACME");
        return ok(call(json(post(RC + "/unclaimed"), write(b)), admin)).path("id").asLong();
    }

    private Map<String, Object> settleBody(LocalDate date, String amount, String amountCny) {
        Map<String, Object> b = new LinkedHashMap<>();
        b.put("settleDate", date.toString());
        b.put("currencyCode", "USD");
        b.put("amount", amount);
        b.put("amountCny", amountCny);
        b.put("bankAccountId", cny);
        b.put("idempotencyKey", UUID.randomUUID().toString());
        return b;
    }

    private void assertClosed(JsonNode res, String verb) {
        assertEquals(closed + " 已结账，不能" + verb + "业务日期在 " + closed + " 的单据", fail(res).path("message").asText(), res.toString());
    }

    private static String reason() {
        return "{\"reason\":\"填错了\"}";
    }

    @Test
    void 已结账月份_收付款单据不能登记() throws Exception {
        Map<String, Object> b = new LinkedHashMap<>();
        b.put("currencyCode", "USD");
        b.put("amount", "200");
        b.put("receiptDate", closed.atDay(20).toString());
        b.put("bankAccountId", usd);
        b.put("payer", "ACME");
        assertClosed(call(json(post(RC + "/unclaimed"), write(b)), admin), "登记");
        assertClosed(call(json(post(FX), write(settleBody(closed.atDay(20), "500", "3550"))), admin), "登记");
    }

    @Test
    void 已结账月份_收付款单据不能作废() throws Exception {
        assertClosed(call(json(post(RC + "/" + receipt + "/void"), reason()), admin), "作废");
        assertClosed(call(json(post(FX + "/" + settlement + "/void"), reason()), admin), "作废");
        assertClosed(call(json(post(PY + "/" + payment + "/void"), reason()), admin), "作废");
        assertClosed(call(json(post(TK + "/" + refund + "/void"), reason()), admin), "作废");
    }

    @Test
    void 已结账月份_改说明不受影响_业务日期在下月的照常登记() throws Exception {
        String remark = "{\"remark\":\"结账后补的说明\"}";
        assertEquals("结账后补的说明", ok(call(json(post(FX + "/" + settlement + "/remark"), remark), admin)).path("remark").asText());
        assertEquals("结账后补的说明", ok(call(json(post(PY + "/" + payment + "/remark"), remark), admin)).path("remark").asText());
        assertEquals("结账后补的说明", ok(call(json(post(TK + "/" + refund + "/remark"), remark), admin)).path("remark").asText());
        unclaimed(closed.plusMonths(1).atDay(1), "300");
    }
}
