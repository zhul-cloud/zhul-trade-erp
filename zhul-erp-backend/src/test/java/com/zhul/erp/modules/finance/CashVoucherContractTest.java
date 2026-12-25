package com.zhul.erp.modules.finance;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.inventory.service.InventoryPeriods;
import com.zhul.erp.modules.sales.SalesContractSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.YearMonth;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** 收付款类业务凭证（openspec finance-vouchers-cash，spec finance/business-voucher） */
class CashVoucherContractTest extends SalesContractSupport {

    private static final String P = "/api/v1/finance/periods";
    private static final String V = "/api/v1/finance/vouchers";
    private static final long EMPLOYEE = 99001771L;

    @Autowired private InventoryPeriods periods;

    private final YearMonth m1 = YearMonth.now().minusMonths(2);
    private long customer;
    private long supplier;
    private long so;
    private int usd;
    private int cny;
    private int noCode;

    /**
     * m1 的单据（汇率 7.10）：
     * SK-1 到账 USD 10,000，实收 9,980、手续费 20；SK-2 历史迁移；SK-3 没有收款账户；SK-4 3 日登记、20 日作废。
     * JH-1 当月结汇 SK-1 的 9,980，入账 71,808（收款凭证同样按结汇汇率入账，没有汇兑损益）；JH-2 分摊了没有收款账户的 SK-3。
     * PY-1 美元付款 1,000（人民币 7,100）；PY-2 员工垫付 500；PY-3 没有付款账户。
     * TK-1 银行退款 USD 47.11（人民币 334.50），退款账户没设 T+ 科目。
     */
    @BeforeEach
    void data() {
        customer = customer("凭证客户甲", "US");
        supplier = supplier("凭证供应商乙", null);
        jdbc.update("insert into sales_order (tenant_id, so_no, customer_id, owner_id, currency_code) values (0, 'SO-CV', ?, ?, 'USD')",
                customer, EMPLOYEE);
        so = jdbc.queryForObject("select max(id) from sales_order where tenant_id = 0", Long.class);
        jdbc.update("insert into user_basic (id, tenant_id, name, username, role_code, status) values (?, 0, '垫付人丙', 'it_adv', 'ROLE_SALES', 1)",
                EMPLOYEE);
        usd = account("USD", "100201", 1);
        cny = account("CNY", "100202", 1);
        noCode = account("USD", "", 1);

        receipt("SK-1", 3, usd, "10000", "9980", "20", 0, null);
        receipt("SK-2", 4, usd, "500", "500", "0", 1, null);
        receipt("SK-3", 5, null, "300", "300", "0", 0, null);
        receipt("SK-4", 3, usd, "200", "200", "0", 0, m1.atDay(20).atTime(9, 0));

        settlement("JH-1", 10, cny, "9980", "71808", "SK-1");
        settlement("JH-2", 11, cny, "300", "2160", "SK-3");

        payment("PY-1", 12, "USD", "1000", "7100", usd, 1, "");
        payment("PY-2", 13, "CNY", "500", "500", null, 2, "it_adv");
        payment("PY-3", 14, "CNY", "80", "80", null, 1, "");

        jdbc.update("insert into fin_customer_refund (tenant_id, refund_no, refund_type, so_id, customer_id, refund_date, reason,"
                + " currency_code, amount, exchange_rate, amount_cny, method, bank_account_id, status) values"
                + " (0, 'TK-1', 1, ?, ?, ?, 'QUALITY', 'USD', 47.11, 7.100000, 334.50, 2, ?, 1)", so, customer, m1.atDay(15), noCode);
    }

    @AfterEach
    void cleanup() {
        jdbc.update("delete from user_basic where id = ?", EMPLOYEE);
        jdbc.update("delete from tenant_bank_account where tenant_id = 0");
    }

    private int account(String currency, String code, int type) {
        jdbc.update("insert into tenant_bank_account (tenant_id, account_type, currency_code, bank_name, account_name, account_no, tplus_code,"
                + " tplus_name, is_default, status) values (0, ?, ?, '招商银行', '福唯', ?, ?, ?, 0, 1)",
                type, currency, "6214" + System.nanoTime() % 100_000_000L, code, code.isEmpty() ? "" : "银行存款-" + currency);
        syncFundAccounts();
        return jdbc.queryForObject("select max(id) from tenant_bank_account where tenant_id = 0", Integer.class);
    }

    private void receipt(String no, int day, Integer account, String amount, String net, String fee, int migrated, LocalDateTime voidedAt) {
        jdbc.update("insert into payment_receipt (tenant_id, receipt_no, so_id, kind, currency_code, amount, exchange_rate, book_rate,"
                + " amount_cny, fee_diff, net_amount, receipt_date, bank_account_id, status, voided_at, migrated) values"
                + " (0, ?, ?, 2, 'USD', ?, 7.100000, 7.100000, 0, ?, ?, ?, ?, ?, ?, ?)",
                no, so, amount, fee, net, m1.atDay(day), account, voidedAt == null ? 1 : 2, voidedAt, migrated);
    }

    private long receiptId(String no) {
        return jdbc.queryForObject("select id from payment_receipt where tenant_id = 0 and receipt_no = ?", Long.class, no);
    }

    private void settlement(String no, int day, int account, String amount, String cnyIn, String receiptNo) {
        jdbc.update("insert into fin_fx_settlement (tenant_id, settle_no, settle_date, currency_code, amount, amount_cny, exchange_rate,"
                + " bank_account_id, status) values (0, ?, ?, 'USD', ?, ?, 7.195000, ?, 1)", no, m1.atDay(1).plusDays(day - 1), amount, cnyIn, account);
        long id = jdbc.queryForObject("select max(id) from fin_fx_settlement where tenant_id = 0", Long.class);
        jdbc.update("insert into fin_fx_settlement_allocation (tenant_id, settlement_id, receipt_id, amount, amount_cny, sort_order)"
                + " values (0, ?, ?, ?, ?, 1)", id, receiptId(receiptNo), amount, cnyIn);
    }

    private void payment(String no, int day, String currency, String amount, String amountCny, Integer account, int method, String advanceUser) {
        jdbc.update("insert into fin_payment (tenant_id, payment_no, kind, payee_type, supplier_id, method, bank_account_id, advance_user,"
                + " pay_date, currency_code, amount, amount_cny, idempotency_key) values (0, ?, 1, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                no, supplier, method, account, advanceUser, m1.atDay(day), currency, amount, amountCny, "it-" + no);
    }

    private JsonNode close() throws Exception {
        return ok(call(post(P + "/" + m1 + "/close"), admin));
    }

    private JsonNode detail() throws Exception {
        return ok(call(get(V + "/months/" + m1), admin));
    }

    private static JsonNode find(JsonNode vouchers, String summaryStart) {
        for (JsonNode v : vouchers) {
            if (v.path("summary").asText().startsWith(summaryStart)) {
                return v;
            }
        }
        throw new AssertionError("没有凭证：" + summaryStart + " in " + vouchers);
    }

    private static JsonNode line(JsonNode v, String item, String side) {
        for (JsonNode e : v.path("entries")) {
            if (e.path("itemKey").asText().equals(item) && e.path(side).decimalValue().signum() != 0) {
                return e;
            }
        }
        throw new AssertionError("没有分录：" + item + " " + side + " in " + v);
    }

    @Test
    void 结账生成收付款凭证_金额与往来单位_不生成的单据列出_核对相符() throws Exception {
        close();
        JsonNode d = detail();
        assertTrue(d.path("cashGenerated").asBoolean(), d.toString());
        JsonNode vs = d.path("vouchers");

        // 收款：当月已结汇，借 公司账户 71,808，凭证汇率 71,808 ÷ 9,980 = 7.195190，借 手续费 143.90，贷 应收 71,951.90
        JsonNode sk = find(vs, "收款 SK-1");
        assertEquals("收款 SK-1 凭证客户甲", sk.path("summary").asText());
        JsonNode bank = line(sk, "BANK", "debit");
        money("71808.00", bank.path("debit"));
        assertEquals("100201", bank.path("accountCode").asText());
        assertEquals("USD", bank.path("currencyCode").asText());
        money("9980.00", bank.path("origAmount"));
        assertEquals(0, bank.path("exchangeRate").decimalValue().compareTo(new java.math.BigDecimal("7.19519")));
        money("143.90", line(sk, "FIN_FEE", "debit").path("debit"));
        JsonNode ar = line(sk, "AR", "credit");
        money("71951.90", ar.path("credit"));
        assertEquals("1122", ar.path("accountCode").asText());
        assertEquals("凭证客户甲", ar.path("partnerName").asText());

        // 作废的到账：3 日原凭证 + 20 日红字
        assertEquals(m1.atDay(3).toString(), find(vs, "收款 SK-4").path("voucherDate").asText());
        JsonNode red = find(vs, "作废收款 SK-4");
        assertEquals(m1.atDay(20).toString(), red.path("voucherDate").asText());
        money("-1420.00", line(red, "BANK", "debit").path("debit"));

        // 结汇：入账 71,808，账面 71,808，没有汇兑损益
        JsonNode jh = find(vs, "结汇 JH-1");
        assertEquals("结汇 JH-1 USD 9,980.00", jh.path("summary").asText());
        money("71808.00", line(jh, "BANK", "debit").path("debit"));
        JsonNode out = line(jh, "BANK", "credit");
        money("71808.00", out.path("credit"));
        money("9980.00", out.path("origAmount"));
        assertThrows(AssertionError.class, () -> line(jh, "FX_GAIN", "debit"));

        // 付款：美元账户付 1,000（7,100）；员工垫付贷其他应付款 · 员工
        JsonNode py = find(vs, "付款 PY-1");
        money("7100.00", line(py, "AP", "debit").path("debit"));
        JsonNode payOut = line(py, "BANK", "credit");
        money("7100.00", payOut.path("credit"));
        money("1000.00", payOut.path("origAmount"));
        JsonNode adv = line(find(vs, "付款 PY-2"), "EMP_PAYABLE", "credit");
        money("500.00", adv.path("credit"));
        assertEquals("2241", adv.path("accountCode").asText());
        assertEquals("垫付人丙", adv.path("partnerName").asText());

        // 客户退款：借 应收 334.50，贷 退款账户（美元 47.11）
        JsonNode tk = find(vs, "客户退款 TK-1");
        money("334.50", line(tk, "AR", "debit").path("debit"));
        money("47.11", line(tk, "BANK", "credit").path("origAmount"));

        // 不生成凭证的单据
        JsonNode skipped = d.path("cashRecon").path("noVoucherDocs");
        assertEquals("历史迁移", reason(skipped, "SK-2"));
        assertEquals("缺少收款账户", reason(skipped, "SK-3"));
        assertEquals("分摊的到账没有凭证", reason(skipped, "JH-2"));
        assertEquals("缺少付款账户", reason(skipped, "PY-3"));
        assertEquals(4, skipped.size(), skipped.toString());

        // 核对：单据合计 = 已生成凭证 + 不生成凭证的单据，四类都相符
        for (JsonNode r : d.path("cashRecon").path("rows")) {
            money("0", r.path("diff"));
        }
        money("0", d.path("cashRecon").path("diff"));

        // 退款账户没设 T+ 科目：列在缺少科目的公司账户里
        JsonNode missing = d.path("missingAccounts");
        assertEquals(1, missing.size(), missing.toString());
        assertEquals(noCode, missing.get(0).path("bankAccountId").asInt());

        // 汇总查询：应收按客户汇总，71,951.90 + 1,420 − 1,420 − 334.50 的贷方净额
        JsonNode rows = ok(call(get(V + "/analysis").param("from", m1.atDay(1).toString()).param("to", m1.atEndOfMonth().toString())
                .param("groupBy", "item", "partner"), admin));
        JsonNode arRow = null;
        for (JsonNode r : rows) {
            if ("AR".equals(r.path("itemKey").asText()) && r.path("partnerId").asLong() == customer) {
                arRow = r;
            }
        }
        assertTrue(arRow != null, rows.toString());
        money("-71617.40", arRow.path("net"));
    }

    private BigDecimal voucherRate(String no) {
        return jdbc.queryForObject("select voucher_rate from payment_receipt where tenant_id = 0 and receipt_no = ?", BigDecimal.class, no);
    }

    /** 到账分三次结完：当月一次、下月两次；改了记账汇率也不影响已生成凭证的账面，外币账户最后原币与人民币都为 0 */
    @Test
    void 跨月结汇按收款凭证的账面转出_外币账户结平_反结账清空凭证汇率() throws Exception {
        receipt("SK-5", 6, usd, "1000", "1000", "0", 0, null);
        settlement("JH-3", 12, cny, "333.33", "2399.98", "SK-5");
        close();
        assertEquals(0, new BigDecimal("7.1").compareTo(voucherRate("SK-5")));
        JsonNode in = line(find(detail().path("vouchers"), "收款 SK-5"), "BANK", "debit");
        // 333.33 按结汇 2,399.98，余下 666.67 × 7.10 = 4,733.36
        money("7133.34", in.path("debit"));

        jdbc.update("update payment_receipt set book_rate = 6.55, exchange_rate = 6.55 where receipt_no = 'SK-5' and tenant_id = 0");
        settlement("JH-4", 32, cny, "333.33", "2400.00", "SK-5");
        settlement("JH-5", 33, cny, "333.34", "2300.00", "SK-5");
        money("0", detail().path("cashRecon").path("diff"));
        JsonNode next = ok(call(get(V + "/months/" + m1.plusMonths(1)), admin)).path("vouchers");
        JsonNode a = find(next, "结汇 JH-4");
        JsonNode b = find(next, "结汇 JH-5");
        money("2366.64", line(a, "BANK", "credit").path("credit"));
        money("-33.36", line(a, "FX_GAIN", "debit").path("debit"));
        // 最后一笔取剩余账面 4,733.36 − 2,366.64
        money("2366.72", line(b, "BANK", "credit").path("credit"));
        money("66.72", line(b, "FX_GAIN", "debit").path("debit"));

        ok(call(json(post(P + "/" + m1 + "/reopen"), "{\"reason\":\"核对\"}"), admin));
        assertEquals(null, voucherRate("SK-5"));
    }

    @Test
    void 上一版生成的凭证_核对沿用当时的口径() throws Exception {
        close();
        jdbc.update("update fin_voucher_month set fx_rule = 1 where tenant_id = 0");
        // 旧口径整笔按记账汇率：SK-1 为 70,858，与按新口径生成的 71,808 相差 950
        assertEquals(0, new BigDecimal("950").compareTo(detail().path("cashRecon").path("diff").decimalValue().abs()));
    }

    private static String reason(JsonNode docs, String no) {
        for (JsonNode n : docs) {
            if (n.path("docNo").asText().equals(no)) {
                return n.path("reason").asText();
            }
        }
        throw new AssertionError("没有单据：" + no + " in " + docs);
    }

    @Test
    void 结账后单据被改_核对不相符() throws Exception {
        close();
        jdbc.update("update payment_receipt set net_amount = 9990 where tenant_id = 0 and receipt_no = 'SK-1'");
        JsonNode recon = detail().path("cashRecon");
        assertFalse(recon.path("diff").decimalValue().signum() == 0, recon.toString());
        JsonNode month = ok(call(get(V + "/months"), admin));
        boolean found = false;
        for (JsonNode r : month) {
            if (r.path("month").asText().equals(m1.toString())) {
                found = r.path("cashReconDiff").decimalValue().signum() != 0;
            }
        }
        assertTrue(found, month.toString());
    }

    @Test
    void 上线前结账的月份_补生成收付款凭证_只能一次() throws Exception {
        close();
        jdbc.update("update fin_voucher set status = 2, deleted_at = now() where tenant_id = 0 and category >= 5");
        jdbc.update("update fin_voucher_month set cash_generated_at = null, fx_rule = 1 where tenant_id = 0");
        jdbc.update("update payment_receipt set voucher_rate = null where tenant_id = 0");
        assertFalse(detail().path("cashGenerated").asBoolean());

        JsonNode d = ok(call(post(V + "/months/" + m1 + "/generate-cash"), admin));
        assertTrue(d.path("cashGenerated").asBoolean());
        find(d.path("vouchers"), "收款 SK-1");
        assertEquals(2, jdbc.queryForObject("select fx_rule from fin_voucher_month where tenant_id = 0 and deleted_at is null", Integer.class));
        assertEquals(0, jdbc.queryForObject("select book_rate from payment_receipt where tenant_id = 0 and receipt_no = 'SK-1'",
                BigDecimal.class).compareTo(voucherRate("SK-1")));
        money("0", d.path("cashRecon").path("diff"));
        assertFalse(fail(call(post(V + "/months/" + m1 + "/generate-cash"), admin)).path("message").asText().isEmpty());
    }

    @Test
    void 收付款凭证暂不导出_只有收付款凭证的月份导出被拦_不标已导出() throws Exception {
        close();
        assertEquals(m1 + " 没有库存凭证可导出；收付款凭证等 T+ 导入格式确认后开放导出",
                fail(call(post(V + "/months/" + m1 + "/export?confirmed=true"), admin)).path("message").asText());
        JsonNode d = detail();
        assertEquals(0, d.path("exportableVoucherCount").asInt());
        assertEquals(0, d.path("exportedVoucherCount").asInt());
    }

    @Test
    void 已结账月份不能登记或作废收付款单据() throws Exception {
        close();
        BizException e = assertThrows(BizException.class,
                () -> TenantContext.runAs(0, () -> periods.requireMoneyOpen(m1.atDay(5), "登记")));
        assertEquals(m1 + " 已结账，不能登记业务日期在 " + m1 + " 的单据", e.getMessage());
        TenantContext.runAs(0, () -> periods.requireMoneyOpen(YearMonth.now().atDay(1), "登记"));
    }

    // ---------------------------------------------------------------- 未结账月份预览（openspec finance-voucher-preview）

    private static String docIssue(JsonNode d, String no) {
        for (JsonNode x : d.path("cashRecon").path("noVoucherDocs")) {
            if (x.path("docNo").asText().equals(no) && !x.path("voided").asBoolean()) {
                return x.path("reason").asText() + "/" + x.path("issue").asBoolean();
            }
        }
        return null;
    }

    private static String signature(JsonNode d) {
        StringBuilder b = new StringBuilder();
        for (JsonNode v : d.path("vouchers")) {
            b.append(v.path("summary").asText()).append('|').append(v.path("debitTotal").decimalValue().toPlainString());
            for (JsonNode e : v.path("entries")) {
                b.append('|').append(e.path("itemKey").asText()).append(':').append(e.path("debit").asText()).append('/')
                        .append(e.path("credit").asText()).append('/').append(e.path("partnerName").asText());
            }
            b.append('\n');
        }
        return b.toString();
    }

    @Test
    void 未结账月份预览_与结账生成一致_不落库_问题清单() throws Exception {
        ok(call(post(P + "/" + m1.minusMonths(1) + "/close"), admin));
        JsonNode d = detail();
        assertTrue(d.path("preview").asBoolean(), d.toString());
        assertEquals(0, jdbc.queryForObject("select count(*) from fin_voucher where tenant_id = 0 and period_month = ?", Integer.class,
                m1.toString()));
        // 问题：缺科目的公司账户（TK-1 的退款账户）、缺账户的单据；历史迁移不算
        assertEquals("缺少收款账户/true", docIssue(d, "SK-3"));
        assertEquals("缺少付款账户/true", docIssue(d, "PY-3"));
        assertEquals("历史迁移/false", docIssue(d, "SK-2"));
        assertEquals(1, d.path("missingAccounts").size());
        int docs = 0;
        for (JsonNode x : d.path("cashRecon").path("noVoucherDocs")) {
            docs += x.path("issue").asBoolean() ? 1 : 0;
        }
        assertEquals(d.path("missingItems").size() + 1 + docs, d.path("issueCount").asInt());
        assertEquals(0, d.path("cashRecon").path("diff").decimalValue().signum(), d.path("cashRecon").toString());
        assertEquals(0, d.path("recon").path("diff").decimalValue().signum(), d.path("recon").toString());

        // 列表：预览行在已结账月份前面，带问题数
        JsonNode months = ok(call(get(V + "/months"), admin));
        JsonNode row = null;
        for (JsonNode x : months) {
            if (x.path("month").asText().equals(m1.toString())) {
                row = x;
            }
        }
        assertTrue(row != null && row.path("preview").asBoolean(), months.toString());
        assertEquals(d.path("issueCount").asInt(), row.path("issueCount").asInt());
        assertEquals(d.path("vouchers").size(), row.path("voucherCount").asInt());
        assertEquals(m1.minusMonths(1).toString(), months.get(months.size() - 1).path("month").asText());

        // 结账生成的凭证与预览一致
        String preview = signature(d);
        close();
        JsonNode closed = detail();
        assertFalse(closed.path("preview").asBoolean());
        assertEquals(preview, signature(closed));
    }

    @Test
    void 预览_补上付款账户后问题消失_凭证出现() throws Exception {
        ok(call(post(P + "/" + m1.minusMonths(1) + "/close"), admin));
        JsonNode before = detail();
        jdbc.update("update fin_payment set bank_account_id = ? where tenant_id = 0 and payment_no = 'PY-3'", cny);
        JsonNode after = detail();
        assertEquals(before.path("issueCount").asInt() - 1, after.path("issueCount").asInt());
        assertEquals(before.path("vouchers").size() + 1, after.path("vouchers").size());
        find(after.path("vouchers"), "付款 PY-3");
    }

    @Test
    void 不在预览范围的未结账月份_提示还没结账() throws Exception {
        // 从没结账时只有本月可以预览
        assertEquals(m1 + " 还没结账", fail(call(get(V + "/months/" + m1), admin)).path("message").asText());
        assertTrue(ok(call(get(V + "/months/" + YearMonth.now()), admin)).path("preview").asBoolean());
    }
}
