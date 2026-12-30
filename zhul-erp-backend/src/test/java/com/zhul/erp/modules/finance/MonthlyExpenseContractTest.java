package com.zhul.erp.modules.finance;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.modules.system.service.LogService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.boot.test.mock.mockito.SpyBean;
import org.springframework.mock.web.MockMultipartFile;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * spec finance/expense「月度费用登记」「月度费用的付款处理」「之前已付的费用」（openspec monthly-expense）。
 * 时限用来发现锁等待：排队的锁曾挡住独立事务里的单据取号，每次等 50 秒后重试成功，断言看不出来
 */
@Timeout(30)
class MonthlyExpenseContractTest extends PayrollContractSupport {

    private static final String FE = "/api/v1/finance/expenses";
    private static final String MONTHLY = FE + "/monthly";
    private static final String PAYMENTS = "/api/v1/finance/payments";
    private static final YearMonth THIS = YearMonth.now();
    private static final YearMonth LAST = THIS.minusMonths(1);
    private static final byte[] IMG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D, 'I', 'H', 'D', 'R'};
    private static final int AUTO = 1;
    private static final int PREPAID = 2;
    private static final int LATER = 3;

    @SpyBean private LogService logService;

    private int company;
    private int platform;
    private int personal;

    /** 提交时按租户行排队；用例的租户 0 平时没有这一行。插入 id=0 会触发自增，先插入再改 */
    @BeforeEach
    void tenantRow() {
        dropTenantRow();
        jdbc.update("insert into tenant (code, name) values ('ITMF0', '示例租户')");
        jdbc.update("update tenant set id = 0 where code = 'ITMF0'");
    }

    @AfterEach
    void dropTenantRow() {
        jdbc.update("delete from tenant where code = 'ITMF0'");
    }

    @BeforeEach
    void accounts() {
        company = account(1, 1, "示例公司户");
        personal = account(2, 1, "示例个人卡");
        platform = account(1, 1, "示例平台户");
        jdbc.update("update tenant_bank_account set category = 1 where id = ?", platform);
    }

    private int account(int type, int channel, String name) {
        jdbc.update("insert into tenant_bank_account (tenant_id, account_type, pay_channel, currency_code, bank_name, account_name, account_no, is_default) "
                + "values (0, ?, ?, 'CNY', '示例银行', ?, '6200000000000001', 0)", type, channel, name);
        syncFundAccounts();
        return jdbc.queryForObject("select max(id) from tenant_bank_account where tenant_id = 0", Integer.class);
    }

    private static Map<String, Object> expense(String name, String category, String amount, Integer unit, String payee, int method, LocalDate date) {
        Map<String, Object> b = new HashMap<>();
        b.put("name", name);
        b.put("category", category);
        b.put("amortizeMonths", 1);
        b.put("occurDate", date.toString());
        b.put("payeeType", 4);
        b.put("payeeName", payee);
        b.put("currencyCode", "CNY");
        b.put("amount", amount);
        b.put("method", method);
        b.put("businessUnitId", unit);
        b.put("allocations", List.of());
        return b;
    }

    private JsonNode last(String name, String category, String amount, Integer unit, String payee, int method) throws Exception {
        return ok(call(json(post(FE), write(expense(name, category, amount, unit, payee, method, LAST.atEndOfMonth()))), admin));
    }

    private static Map<String, Object> row(String name, String category, String amount, Integer unit, String payee, int mode, Integer account) {
        Map<String, Object> r = new HashMap<>();
        r.put("name", name);
        r.put("category", category);
        r.put("amount", amount);
        r.put("businessUnitId", unit);
        r.put("payeeType", 4);
        r.put("payeeName", payee);
        r.put("payMode", mode);
        r.put("bankAccountId", account);
        return r;
    }

    private JsonNode load(YearMonth m, String token) throws Exception {
        return ok(call(get(MONTHLY + "?month=" + m), token));
    }

    @SafeVarargs
    private JsonNode submit(List<String> known, Map<String, Object>... rows) throws Exception {
        Map<String, Object> b = new HashMap<>();
        b.put("month", THIS.toString());
        b.put("payDate", LocalDate.now().toString());
        b.put("knownExpenseNos", known);
        b.put("rows", List.of(rows));
        return call(json(post(MONTHLY), write(b)), admin);
    }

    private int count(String table) {
        return jdbc.queryForObject("select count(*) from " + table + " where tenant_id = 0", Integer.class);
    }

    private static JsonNode find(JsonNode rows, String category) {
        for (JsonNode r : rows) {
            if (category.equals(r.path("category").asText())) {
                return r;
            }
        }
        throw new AssertionError("没有 " + category);
    }


    @Test
    void load_bringsLastMonth_skipsSalaryOtherAndAmortized() throws Exception {
        last(LAST.getMonthValue() + "月份房租", "RENT", "2000", unitA, "示例房东", 1);
        last("CRM 使用费", "CRM", "1800", null, "示例服务商", 5);
        last("杂项", "OTHER", "50", null, "示例商店", 1);
        last("工资", "SALARY", "9000", null, "示例员工", 1);
        Map<String, Object> year = expense("域名年费", "PLATFORM", "1200", null, "示例域名商", 1, LAST.atEndOfMonth());
        year.put("amortizeMonths", 12);
        ok(call(json(post(FE), write(year)), admin));
        Map<String, Object> usd = expense("海外广告", "MARKETING", "100", null, "示例平台", 1, LAST.atEndOfMonth());
        usd.put("currencyCode", "USD");
        ok(call(json(post(FE), write(usd)), admin));
        ok(call(json(post(FE), write(expense("本月杂项", "OTHER", "30", null, "示例商店", 1, LocalDate.now()))), admin));

        JsonNode v = load(THIS, admin);
        assertEquals(LAST.toString(), v.path("sourceMonth").asText());
        assertEquals(LocalDate.now().toString(), v.path("occurDate").asText());
        JsonNode rent = find(v.path("rows"), "RENT");
        assertEquals(THIS.getMonthValue() + "月份房租", rent.path("name").asText());
        assertEquals(unitA, rent.path("businessUnitId").asInt());
        money("2000", rent.path("lastAmount"));
        assertEquals(AUTO, rent.path("payMode").asInt());
        assertTrue(rent.path("bankAccountId").asText("").isEmpty(), "没有付过款，不带出账户");
        assertEquals(PREPAID, find(v.path("rows"), "CRM").path("payMode").asInt(), "沿用上月的之前已付");
        assertTrue(find(v.path("rows"), "PLATFORM").path("lastAmount").asText("").isEmpty(), "分摊的不带出，留空行");
        assertTrue(find(v.path("rows"), "MARKETING").path("lastAmount").asText("").isEmpty(), "外币不带出");
        for (JsonNode r : v.path("rows")) {
            assertFalse(List.of("SALARY", "OTHER", "ORDER").contains(r.path("category").asText()));
        }
        assertEquals(1, v.path("otherCount").asInt());
        money("30", v.path("otherAmount"));
        assertEquals("域名年费", v.path("amortized").get(0).path("name").asText());
        money("100", v.path("amortized").get(0).path("amount"));

        assertEquals("不能登记以后的月份", fails(call(get(MONTHLY + "?month=" + THIS.plusMonths(1)), admin)));
    }

    @Test
    void submit_paysGrouped_prepaidOnlyCost_accountRemembered() throws Exception {
        BigDecimal before = profitCost();
        JsonNode r = ok(submit(List.of(),
                row("房租", "RENT", "1200.00", unitA, "示例房东", AUTO, company),
                row("房租", "RENT", "800.00", unitB, "示例房东", AUTO, company),
                row("推广费", "MARKETING", "6500", unitA, "示例平台", AUTO, platform),
                row("平台费", "PLATFORM", "3000", unitA, "示例平台", PREPAID, null),
                row("水电", "UTILITY", "518.60", null, "示例物业", LATER, null)));
        money("12018.60", r.path("total"));
        assertEquals(5, r.path("expenses").size());
        assertEquals(2, r.path("payments").size(), "同一收款方同一账户合成一笔");
        money("2000", r.path("payments").get(0).path("amount"));
        assertTrue(r.path("payments").get(0).path("proofMissing").asBoolean());
        assertEquals(4, count("fin_payable"), "之前已付不生成应付");
        assertEquals(3, jdbc.queryForObject("select count(*) from fin_payable where tenant_id = 0 and paid_amount = amount", Integer.class));
        assertEquals(List.of(1, 4), jdbc.queryForList("select method from fin_payment where tenant_id = 0 order by id", Integer.class));
        assertEquals(0, before.add(new BigDecimal("12018.60")).compareTo(profitCost()), "都计入经营统计");

        // 之前已付：没有应付与付款，可以直接作废
        long prepaid = r.path("expenses").get(3).path("id").asLong();
        JsonNode d = ok(call(get(FE + "/" + prepaid), admin));
        assertEquals(5, d.path("method").asInt());
        assertTrue(d.path("payableId").asText("").isEmpty());
        ok(call(json(post(FE + "/" + prepaid + "/void"), "{\"reason\":\"录错\"}"), admin));
        assertEquals(0, before.add(new BigDecimal("9018.60")).compareTo(profitCost()));

        // 补传截图后不再标「未传截图」
        long pay = r.path("payments").get(0).path("id").asLong();
        assertTrue(ok(call(get(PAYMENTS + "/" + pay), admin)).path("proofMissing").asBoolean());
        ok(call(json(post(PAYMENTS + "/" + pay + "/attachments"), write(Map.of("ids", List.of(proof())))), admin));
        assertFalse(ok(call(get(PAYMENTS + "/" + pay), admin)).path("proofMissing").asBoolean());

        // 再打开：已登记的都返回；上月有同收款方费用时带出最近付款账户
        last("上月房租", "RENT", "1200", unitA, "示例房东", 1);
        JsonNode v = load(THIS, admin);
        assertEquals(4, v.path("registered").size());
        assertEquals(company, find(v.path("rows"), "RENT").path("bankAccountId").asInt());
    }

    private long proof() throws Exception {
        return ok(call(multipart("/api/v1/attachments").file(new MockMultipartFile("file", "回单.png", "image/png", IMG))
                .param("ownerType", "PAYMENT"), admin)).path("id").asLong();
    }

    /** 本月有效费用合计（费用单页与经营统计同一批单据） */
    private BigDecimal profitCost() throws Exception {
        JsonNode m = ok(call(get("/api/v1/finance/operating-report?year=" + THIS.getYear()), admin)).path("rows").get(THIS.getMonthValue() - 1);
        return m.path("opexTotal").decimalValue();
    }

    @Test
    void submit_withProof_andMismatchedRowsRollBack() throws Exception {
        Map<String, Object> withProof = row("房租", "RENT", "1200", null, "示例房东", AUTO, company);
        withProof.put("attachmentIds", List.of(proof()));
        assertFalse(ok(submit(List.of(), withProof)).path("payments").get(0).path("proofMissing").asBoolean());
        int expenses = count("fin_expense");
        int payments = count("fin_payment");

        Map<String, Object> good = row("水电", "UTILITY", "10", null, "示例物业", AUTO, company);
        assertEquals("「平台费」请选择付款账户", fails(submit(List.of(), good, row("平台费", "PLATFORM", "1", null, "示例平台", AUTO, null))));
        assertEquals("「工资」人员工资由工资表确认后生成，不能在这里登记",
                fails(submit(List.of(), good, row("工资", "SALARY", "1", null, "示例员工", LATER, null))));
        // 第二行保存时才失败：第一行已插入，须一起回滚
        assertEquals("「平台费」请填写收款方名称", fails(submit(List.of(), good, row("平台费", "PLATFORM", "1", null, " ", LATER, null))));
        for (String bad : new String[] {"0", "-1", "1.001"}) {
            assertTrue(fails(submit(List.of(), good, row("平台费", "PLATFORM", bad, null, "示例平台", LATER, null))).contains("金额"));
        }
        assertEquals(expenses, count("fin_expense"));
        assertEquals(payments, count("fin_payment"));
    }

    /** openspec purchase-hold-and-batch：自动付款可以选对私的银行卡 */
    @Test
    void submit_personalAccount_isPrivatePayment_mergedAndRemembered() throws Exception {
        JsonNode r = ok(submit(List.of(),
                row("房租", "RENT", "1200", unitA, "示例房东", AUTO, personal),
                row("房租", "RENT", "800", unitB, "示例房东", AUTO, personal)));
        assertEquals(1, r.path("payments").size());
        money("2000", r.path("payments").get(0).path("amount"));
        assertTrue(r.path("payments").get(0).path("proofMissing").asBoolean(), "凭证可以后补");
        long fe = r.path("expenses").get(0).path("id").asLong();
        JsonNode d = ok(call(get(FE + "/" + fe), admin));
        assertEquals(3, d.path("method").asInt(), "记为私对私");
        assertEquals(Map.of("method", 3, "bank_account_id", (long) personal), Map.of(
                "method", jdbc.queryForObject("select method from fin_payment where tenant_id = 0", Integer.class),
                "bank_account_id", jdbc.queryForObject("select bank_account_id from fin_payment where tenant_id = 0", Long.class)));
        assertEquals(2, jdbc.queryForObject("select count(*) from fin_payable where tenant_id = 0 and paid_amount = amount", Integer.class));

        // 没有凭证也能改名称
        Map<String, Object> edit = expense("A 办公室房租", "RENT", "1200", unitA, "示例房东", 3, LocalDate.now());
        assertEquals("A 办公室房租", ok(call(json(put(FE + "/" + fe), write(edit)), admin)).path("name").asText());

        // 下个月带出这张卡
        last("上月房租", "RENT", "1200", unitA, "示例房东", 1);
        assertEquals(personal, find(load(THIS, admin).path("rows"), "RENT").path("bankAccountId").asInt());

        // 单张新建的私对私仍要填对方账户
        Map<String, Object> single = expense("押金", "OTHER", "10", null, "示例房东", 3, LocalDate.now());
        single.put("bankAccountId", personal);
        assertEquals("请选择对方收款方式", fails(call(json(post(FE), write(single)), admin)));
    }

    @Test
    void submit_duplicateRejectedUnlessSeen() throws Exception {
        Map<String, Object> rent = row("房租", "RENT", "1200", unitA, "示例房东", AUTO, company);
        String no = ok(submit(List.of(), rent)).path("expenses").get(0).path("no").asText();
        assertEquals("房租 已由他人登记，请刷新", fails(submit(List.of(), rent)));
        assertEquals(1, count("fin_expense"));
        // 另一事业部不算重复；已在页面上看到、仍要登记的可以保存
        ok(submit(List.of(), row("房租", "RENT", "800", unitB, "示例房东", AUTO, company)));
        ok(submit(List.of(no), rent));
        assertEquals(3, count("fin_expense"));
    }

    @Test
    void submit_concurrent_secondWaitsAndIsRejected() throws Exception {
        AtomicReference<Thread> first = new AtomicReference<>();
        CountDownLatch written = new CountDownLatch(1);
        CountDownLatch resume = new CountDownLatch(1);
        doAnswer(inv -> {
            Object x = inv.callRealMethod();
            if (Thread.currentThread() == first.get()) {
                written.countDown();
                resume.await(10, TimeUnit.SECONDS);
            }
            return x;
        }).when(logService).recordOperateLog(any(), eq("登记月度费用"), any(), any());
        Map<String, Object> rent = row("房租", "RENT", "1200", unitA, "示例房东", AUTO, company);
        CompletableFuture<JsonNode> a = CompletableFuture.supplyAsync(() -> {
            first.set(Thread.currentThread());
            return quiet(rent);
        });
        assertTrue(written.await(15, TimeUnit.SECONDS), "第一份应已写完");
        CompletableFuture<JsonNode> b = CompletableFuture.supplyAsync(() -> quiet(rent));
        boolean waited = false;
        try {
            b.get(1500, TimeUnit.MILLISECONDS);
        } catch (TimeoutException expected) {
            waited = true;
        }
        resume.countDown();
        ok(a.get(20, TimeUnit.SECONDS));
        assertTrue(waited, "第二份应在等锁");
        assertEquals("房租 已由他人登记，请刷新", fails(b.get(20, TimeUnit.SECONDS)));
        assertEquals(1, count("fin_expense"));
        assertEquals(1, count("fin_payment"));
    }

    private JsonNode quiet(Map<String, Object> row) {
        try {
            return submit(List.of(), row);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    @Test
    void withoutPaymentPermission_defaultsToLater() throws Exception {
        String token = partnerOfB();
        jdbc.update("insert into role_resource (role_code, resource_id, resource_code) select role_code, r.id, r.code from resource r "
                + "join (select role_code from user_basic where username = 'it_pay_partner') u "
                + "where r.path = '/finance/expenses' and r.type = 2 or r.permission = 'finance:expense:edit'");
        last("房租", "RENT", "2000", null, "示例房东", 1);
        JsonNode v = load(THIS, token);
        assertFalse(v.path("canPay").asBoolean());
        assertEquals(LATER, find(v.path("rows"), "RENT").path("payMode").asInt());
        Map<String, Object> b = new HashMap<>();
        b.put("month", THIS.toString());
        b.put("rows", List.of(row("房租", "RENT", "1200", null, "示例房东", AUTO, company)));
        assertEquals("「房租」自动付款需要「付款登记」权限", fails(call(json(post(MONTHLY), write(b)), token)));
    }

    @Test
    void prepaidExpense_singleEntry_andOtherPaymentsStillNeedProof() throws Exception {
        ok(call(json(post(FE), write(expense("平台费", "PLATFORM", "3000", null, "示例平台", 5, LocalDate.now()))), admin));
        assertEquals(0, count("fin_payable"));
        assertEquals(0, count("fin_payment"));

        JsonNode e = ok(call(json(post(FE), write(expense("房租", "RENT", "100", null, "示例房东", 1, LocalDate.now()))), admin));
        Map<String, Object> pay = new HashMap<>();
        pay.put("method", 1);
        pay.put("bankAccountId", company);
        pay.put("payDate", LocalDate.now().toString());
        pay.put("amount", "100");
        pay.put("attachmentIds", List.of());
        pay.put("allocations", List.of(Map.of("payableId", e.path("payableId").asLong(), "amount", "100")));
        pay.put("idempotencyKey", "it-monthly-1");
        assertEquals("请上传付款截图", fails(call(json(post(PAYMENTS), write(pay)), admin)));
        Map<String, Object> deduct = expense("推广费", "MARKETING", "10", null, "示例平台", 4, LocalDate.now());
        deduct.put("bankAccountId", platform);
        assertEquals("账户扣款请上传扣费截图", fails(call(json(post(FE), write(deduct)), admin)));
    }
}
