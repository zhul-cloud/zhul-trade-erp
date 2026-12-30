package com.zhul.erp.modules.finance;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.modules.document.support.DocumentConverter;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartFile;

import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** spec finance/payroll、finance/sales-commission 与费用单、应付单、付款单的联动（openspec payroll） */
class PaySheetContractTest extends PayrollContractSupport {

    private static final String SHEETS = PAY + "/sheets";
    private static final String FE = "/api/v1/finance/expenses";
    private static final String PAYMENTS = "/api/v1/finance/payments";
    /** 上个月：已过完，可以确认工资 */
    private static final YearMonth LAST = YearMonth.now().minusMonths(1);
    /** 最近一个已过完的季度末月 */
    private static final YearMonth QUARTER_END = LAST.minusMonths(LAST.getMonthValue() % 3);

    @Autowired
    private DocumentConverter converter;
    private int bank;

    /** 我方对公账户：只在要发放的用例里建，避免成为 PI 的收款账户 */
    private void companyAccount() {
        jdbc.update("insert into tenant_bank_account (tenant_id, account_type, pay_channel, currency_code, bank_name, account_name, account_no, is_default) "
                + "values (0, 1, 3, 'CNY', '示例银行', '示例公司', '6222000011112222', 0)");
        syncFundAccounts();
        bank = jdbc.queryForObject("select max(id) from tenant_bank_account where tenant_id = 0", Integer.class);
    }

    private long hire(String name, Integer unit, long gradeId, int mode, String fixed) throws Exception {
        Map<String, Object> p = position(unit, gradeId, mode, fixed);
        p.put("startMonth", "2025-01");
        Map<String, Object> e = employee(name, null, p);
        e.put("hireDate", "2025-01-01");
        return ok(call(json(post(PAY + "/employees"), write(e)), admin)).path("id").asLong();
    }

    private JsonNode create(Integer unit, YearMonth month) throws Exception {
        Map<String, Object> m = new HashMap<>();
        m.put("businessUnitId", unit);
        m.put("payMonth", month.toString());
        return call(json(post(SHEETS), write(m)), admin);
    }

    private JsonNode detail(long id) throws Exception {
        return ok(call(get(SHEETS + "/" + id), admin));
    }

    private static JsonNode line(JsonNode sheet, String name) {
        for (JsonNode l : sheet.path("lines")) {
            if (name.equals(l.path("employeeName").asText())) {
                return l;
            }
        }
        throw new AssertionError("没有这个人：" + name);
    }

    /** 把明细原样转成保存请求（系统值不带，表示采用系统算出的） */
    private static Map<String, Object> body(JsonNode l) {
        Map<String, Object> m = new HashMap<>();
        for (String f : List.of("fixedWage", "baseWage", "manageAllowance", "overtimeAllowance", "seniorityAllowance", "secrecyWage",
                "fullAttendance", "performance", "otherPay", "dueDays", "actualDays", "otherDeduct", "social", "housingFund", "tax")) {
            m.put(f, l.path(f).decimalValue());
        }
        return m;
    }

    private JsonNode save(long sheet, JsonNode l, Map<String, Object> b) throws Exception {
        return call(json(put(SHEETS + "/" + sheet + "/lines/" + l.path("id").asLong()), write(b)), admin);
    }

    private JsonNode act(long sheet, String action, Object b) throws Exception {
        return call(json(post(SHEETS + "/" + sheet + "/" + action), write(b)), admin);
    }

    private JsonNode settle(long sheet) throws Exception {
        return act(sheet, "settle", Map.of("expectedNet", detail(sheet).path("netTotal").decimalValue()));
    }

    private Map<String, Object> payBody(String amount, String key, JsonNode... lines) {
        List<Long> ids = new ArrayList<>();
        for (JsonNode l : lines) {
            ids.add(l.path("id").asLong());
        }
        Map<String, Object> m = new HashMap<>();
        m.put("lineIds", ids);
        m.put("withheld", lines.length == 0);
        m.put("expectedAmount", amount);
        m.put("bankAccountId", bank);
        m.put("payDate", LocalDate.now().toString());
        m.put("idempotencyKey", key);
        return m;
    }

    private int count(String sql, Object... args) {
        return jdbc.queryForObject(sql, Integer.class, args);
    }

    private long payableOf(long sheet) {
        return jdbc.queryForObject("select p.id from fin_payable p join pay_sheet s on s.expense_id = p.source_id "
                + "where s.id = ? and p.source_type = 3", Long.class, sheet);
    }

    // ---------------------------------------------------------------- 制表

    @Test
    void createCalcAndSnapshot() throws Exception {
        long g = gradeId("P1");
        hire("张三", unitA, g, 1, "0");
        long li = hire("李四", unitA, g, 2, "2000");
        JsonNode s = ok(create(unitA, LAST));
        long id = s.path("id").asLong();
        assertTrue(s.path("sheetNo").asText().startsWith("GZ"));
        assertEquals(2, s.path("headcount").asInt());
        money("6200", s.path("netTotal"));
        money("4200", line(s, "张三").path("wage"));
        money("2000", line(s, "李四").path("wage"));
        assertEquals("这个月的工资表已存在", fails(create(unitA, LAST)));
        assertEquals("不能新建以后月份的工资表", fails(create(unitA, YearMonth.now().plusMonths(1))));

        // 应到 22 天、出勤 19 天、绩效 800：工资合计 5000，缺勤扣款 681.82
        s = ok(call(json(put(SHEETS + "/" + id + "/due-days"), write(Map.of("dueDays", 22))), admin));
        Map<String, Object> b = body(line(s, "张三"));
        b.put("performance", "800");
        b.put("actualDays", "19");
        s = ok(save(id, line(s, "张三"), b));
        money("681.82", line(s, "张三").path("absence"));
        money("4318.18", line(s, "张三").path("net"));
        money("6318.18", s.path("netTotal"));

        // 说明必填、天数规则、手工缺勤扣款
        b.put("otherDeduct", "50");
        assertEquals("请写明扣款原因", fails(save(id, line(s, "张三"), b)));
        b.put("otherDeductNote", "示例原因");
        b.put("absence", "100");
        assertEquals("请写明改缺勤扣款的原因", fails(save(id, line(s, "张三"), b)));
        b.put("absenceNote", "调休抵扣");
        s = ok(save(id, line(s, "张三"), b));
        money("4850", line(s, "张三").path("net"));
        b.put("actualDays", "23");
        fails(save(id, line(s, "张三"), b));

        // 改职级标准不影响已建的；下个月带出应到天数、不照抄绩效，离职的不再带出
        jdbc.update("update pay_grade set secrecy_wage = 500 where id = ?", g);
        jdbc.update("update pay_employee set leave_date = ? where id = ?", LAST.atEndOfMonth().toString(), li);
        money("5000", line(detail(id), "张三").path("wage"));
        s = ok(create(unitA, LAST.plusMonths(1)));
        assertEquals(1, s.path("headcount").asInt());
        money("22", s.path("dueDays"));
        money("4300", line(s, "张三").path("wage"));
        money("0", line(s, "张三").path("performance"));

        // 作废后可以重新新建；作废的不能再改
        ok(act(id, "void", Map.of("reason", "重做")));
        assertEquals("工资表已作废", fails(act(id, "recalculate", Map.of())));
        ok(create(unitA, LAST));
        JsonNode list = ok(call(get(SHEETS).param("businessUnitId", String.valueOf(unitA)), admin));
        assertEquals(3, list.path("total").asInt());
        assertEquals(1, list.path("statusCounts").path("9").asInt());
    }

    @Test
    void noOneOnDuty() throws Exception {
        assertEquals("这个月没有在岗的员工，请先在「薪资档案」建立岗位", fails(create(unitA, LAST)));
        // 公共：没有事业部的岗位
        hire("赵六", null, gradeId("T4"), 2, "3000");
        assertEquals("公共", ok(create(null, LAST)).path("businessUnitName").asText());
        assertEquals("这个月的工资表已存在", fails(create(null, LAST)));
    }

    // ---------------------------------------------------------------- 提成

    /** 季度末月的第一天成交的一张订单，业务员为管理员账号、归属事业部甲 */
    private long order() throws Exception {
        bankAccount("USD");
        long c = customer("示例客户", "Indonesia");
        long pi = sentPi(quotationItemIds(quotation(c, 2, "USD", null, l("6AV2123-2JB03-0AX0", 1, "1000", "309.19"))), null);
        Map<String, Object> b = new HashMap<>();
        b.put("paymentMethod", "ALIBABA_TA");
        b.put("platformOrderNo", "317394886001028011");
        b.put("amount", "309.19");
        b.put("platformFee", "9.19");
        b.put("receiptDate", LocalDate.now().toString());
        b.put("bankAccountId", platformAccount("proforma_invoice", pi, "ALIBABA_TA"));
        ok(call(json(post(PI + "/" + pi + "/platform-receipts"), write(b)), admin));
        ok(call(json(post(PI + "/" + pi + "/convert"), "{}"), admin));
        long so = jdbc.queryForObject("select max(id) from sales_order where tenant_id = 0", Long.class);
        jdbc.update("update sales_order set owner_id = ?, business_unit_id = ?, sales_date = ? where id = ?",
                ADMIN_USER, unitA, QUARTER_END.atDay(1).toString(), so);
        return so;
    }

    private long seller(Integer unit, long gradeId) throws Exception {
        Map<String, Object> p = position(unit, gradeId, 1, "0");
        p.put("startMonth", "2025-01");
        p.put("commissionEnabled", 1);
        Map<String, Object> e = employee("张三", ADMIN_USER, p);
        e.put("hireDate", "2025-01-01");
        return ok(call(json(post(PAY + "/employees"), write(e)), admin)).path("id").asLong();
    }

    @Test
    void quarterCommission() throws Exception {
        long so = order();
        seller(unitA, gradeId("P1"));
        assertTrue(fails(create(unitA, QUARTER_END)).contains("提成规则"));
        String quarter = "2025Q1";
        ok(saveRule(quarter, tier("0", "1000", "0"), tier("1000", "5000", "0.01"), tier("5000", null, "0.02")));
        BigDecimal revenue = ok(call(get(SO + "/" + so), admin)).path("cost").path("revenue").decimalValue();

        JsonNode s = ok(create(unitA, QUARTER_END));
        long id = s.path("id").asLong();
        JsonNode l = line(s, "张三");
        assertTrue(s.path("quarterEnd").asBoolean());
        money(revenue.toPlainString(), l.path("sysSales"));
        assertEquals(1, l.path("orderCount").asInt());
        JsonNode c = commission(id, l);
        assertEquals(3, c.path("months").size());
        JsonNode month = c.path("months").get(2);
        assertEquals(QUARTER_END.toString(), month.path("month").asText());
        JsonNode first = month.path("orders").get(0);
        money(revenue.toPlainString(), first.path("amount"));
        assertEquals(first.path("settled").asBoolean() ? 0 : 1, l.path("unsettledCount").asInt());
        money(revenue.toPlainString(), month.path("sales"));
        money(l.path("commission").asText(), month.path("commission"));
        money("0", c.path("months").get(0).path("commission"));
        money("0.004", c.path("cut"));
        money("0.006", c.path("ruleRate"));
        assertFalse(c.path("live").asBoolean());
        assertFalse(c.hasNonNull("adjustSales"));
        assertTrue(fails(call(get(SHEETS + "/" + id + "/lines/" + l.path("id").asLong() + "/commission"), partnerOfB())).contains("无权查看"));

        // 公司利润点 = 经营统计本季度净额，再减去没确认工资工资表的应发（不含提成）
        JsonNode rows = ok(call(get("/api/v1/finance/operating-report").param("year", String.valueOf(QUARTER_END.getYear())), admin)).path("rows");
        BigDecimal net = BigDecimal.ZERO;
        BigDecimal income = BigDecimal.ZERO;
        for (JsonNode r : rows) {
            int m = r.path("month").asInt();
            if (m > QUARTER_END.getMonthValue() - 3 && m <= QUARTER_END.getMonthValue()) {
                net = net.add(r.path("net").decimalValue());
                income = income.add(r.path("revenue").decimalValue());
            }
        }
        BigDecimal margin = net.subtract(new BigDecimal("4200")).divide(income, 10, java.math.RoundingMode.HALF_UP);
        assertEquals(0, margin.compareTo(s.path("companyMargin").decimalValue()), s.path("companyMargin").asText() + " / " + margin);
        assertTrue(margin.compareTo(new BigDecimal("0.2")) < 0);
        money("0.006", l.path("rate"));
        BigDecimal commission = revenue.multiply(new BigDecimal("0.006")).setScale(2, java.math.RoundingMode.HALF_UP);
        money(commission.toPlainString(), l.path("commission"));
        money(commission.add(new BigDecimal("4200")).toPlainString(), l.path("net"));

        // 手工改须写原因；重新计算保留手工值，系统值照常更新
        Map<String, Object> b = body(l);
        b.put("rate", "0.01");
        assertEquals("请写明修改原因", fails(save(id, l, b)));
        b.put("commissionNote", "按约定比例");
        s = ok(save(id, l, b));
        money("0.01", line(s, "张三").path("rate"));
        money("0.006", line(s, "张三").path("sysRate"));
        c = commission(id, l);
        money("0.01", c.path("rate"));
        money("0.006", c.path("sysRate"));
        assertEquals("按约定比例", c.path("note").asText());
        // 手工改销售额：与订单的差额单列，各层相加仍等于提成
        b.put("sales", revenue.add(new BigDecimal("100")));
        s = ok(save(id, l, b));
        c = commission(id, l);
        money("100", c.path("adjustSales"));
        money(line(s, "张三").path("commission").asText(), new com.fasterxml.jackson.databind.node.DecimalNode(
                c.path("adjustCommission").decimalValue().add(c.path("months").get(2).path("commission").decimalValue())));
        b.remove("sales");
        ok(save(id, l, b));

        // 订单换了业务员：明细仍是计算时的，确认工资前提示重新计算
        jdbc.update("update sales_order set owner_id = ? where id = ?", 1L, so);
        assertEquals(1, commission(id, l).path("months").get(2).path("orders").size());
        assertTrue(ok(call(get(SHEETS + "/" + id + "/settle-check"), admin)).path("notices").toString().contains("张三 的业绩有变化，建议先重新计算"));
        s = ok(act(id, "recalculate", Map.of()));
        assertEquals(0, commission(id, l).path("months").get(2).path("orders").size());
        assertFalse(ok(call(get(SHEETS + "/" + id + "/settle-check"), admin)).path("notices").toString().contains("业绩有变化"));
        money("0", line(s, "张三").path("sysSales"));
        money("0.01", line(s, "张三").path("rate"));
        money("0", line(s, "张三").path("commission"));
        // 恢复系统值
        s = ok(save(id, line(s, "张三"), body(line(s, "张三"))));
        money("0", line(s, "张三").path("rate"));
        assertEquals("", line(s, "张三").path("commissionNote").asText());

        // 非季度末没有提成
        JsonNode other = ok(create(unitA, QUARTER_END.minusMonths(1)));
        assertFalse(other.path("quarterEnd").asBoolean());
        money("0", other.path("commissionTotal"));
        assertFalse(line(other, "张三").hasNonNull("sysSales"));
        assertEquals("这一行没有季度提成", fails(call(get(SHEETS + "/" + other.path("id").asLong() + "/lines/"
                + line(other, "张三").path("id").asLong() + "/commission"), admin)));
    }

    private JsonNode commission(long sheet, JsonNode l) throws Exception {
        return ok(call(get(SHEETS + "/" + sheet + "/lines/" + l.path("id").asLong() + "/commission"), admin));
    }

    /** 上线前算好的工资表没有订单留底：按现在的订单显示并标明 */
    @Test
    void commissionDetailWithoutSavedOrders() throws Exception {
        order();
        seller(unitA, gradeId("P1"));
        ok(saveRule("2025Q1", tier("0", null, "0.01")));
        JsonNode s = ok(create(unitA, QUARTER_END));
        jdbc.update("delete from pay_sheet_order where tenant_id = 0");
        JsonNode c = commission(s.path("id").asLong(), line(s, "张三"));
        assertTrue(c.path("live").asBoolean());
        assertEquals(1, c.path("months").get(2).path("orders").size());
    }

    // ---------------------------------------------------------------- 绩效

    /** openspec purchase-hold-and-batch：计入业绩、没收款且暂不采购的订单要核对后才能确认工资 */
    @Test
    void unpaidHeldOrders_mustBeChecked() throws Exception {
        long so = order();
        Map<String, Object> grade = grade("P1", "3000", "600", "400", "200", "300");
        seller(unitA, ok(call(json(post(PAY + "/grades"), write(grade)), admin)).path("id").asLong());
        ok(saveRule("2025Q1", tier("0", null, "0")));
        long id = ok(create(unitA, QUARTER_END)).path("id").asLong();
        String check = SHEETS + "/" + id + "/settle-check";
        assertEquals(0, ok(call(get(check), admin)).path("unpaidOrders").size(), "没有暂不采购的订单，不用核对");

        jdbc.update("update sales_order set purchase_hold = 1 where id = ?", so);
        JsonNode u = ok(call(get(check), admin)).path("unpaidOrders");
        assertEquals(1, u.size());
        assertEquals(so, u.get(0).path("soId").asLong());
        assertEquals("张三", u.get(0).path("employeeName").asText());
        money(line(detail(id), "张三").path("monthSales").asText(), u.get(0).path("amount"));

        assertEquals("未收款的订单有变化，请刷新后重新核对", fails(settle(id)));
        BigDecimal net = detail(id).path("netTotal").decimalValue();
        ok(act(id, "settle", Map.of("expectedNet", net, "checkedOrderIds", List.of(so))));
        ok(act(id, "unsettle", Map.of("reason", "再核对")));
        // 核对之后已经通知采购：清单变了，要重新看
        jdbc.update("update sales_order set purchase_hold = 0 where id = ?", so);
        assertEquals("未收款的订单有变化，请刷新后重新核对",
                fails(act(id, "settle", Map.of("expectedNet", net, "checkedOrderIds", List.of(so)))));
        ok(settle(id));
    }

    @Test
    void performanceByMonthSales() throws Exception {
        long so = order();
        BigDecimal revenue = ok(call(get(SO + "/" + so), admin)).path("cost").path("revenue").decimalValue();
        Map<String, Object> grade = grade("P1", "3000", "600", "400", "200", "300");
        long g = ok(call(json(post(PAY + "/grades"), write(grade)), admin)).path("id").asLong();
        seller(unitA, g);
        hire("李四", unitA, g, 1, "0");
        hire("王五", unitA, g, 2, "2000");
        ok(saveRule("2025Q1", tier("0", null, "0")));

        // 没有目标：默认达标，发满上限；固定总额不判断
        JsonNode s = ok(create(unitA, QUARTER_END));
        long id = s.path("id").asLong();
        JsonNode l = line(s, "张三");
        money("300", l.path("performance"));
        money(revenue.toPlainString(), l.path("monthSales"));
        assertEquals(1, l.path("performanceSys").asInt());
        assertFalse(line(s, "王五").hasNonNull("performanceSys"));
        money("0", line(s, "王五").path("performance"));

        // 目标的 75% 正好等于业绩为达标，多一分就不达标；没有系统账号的始终默认达标
        grade.put("id", g);
        grade.put("monthlyTarget", revenue.multiply(new BigDecimal("4")).divide(new BigDecimal("3"), 2, java.math.RoundingMode.DOWN));
        ok(call(json(post(PAY + "/grades"), write(grade)), admin));
        s = ok(act(id, "recalculate", Map.of()));
        money("300", line(s, "张三").path("performance"));
        grade.put("monthlyTarget", revenue.multiply(new BigDecimal("2")));
        ok(call(json(post(PAY + "/grades"), write(grade)), admin));
        s = ok(act(id, "recalculate", Map.of()));
        l = line(s, "张三");
        assertEquals(0, l.path("performanceSys").asInt());
        money("0", l.path("performance"));
        money("4200", l.path("wage"));
        money("0.75", l.path("performanceLine"));
        money("300", line(s, "李四").path("performance"));
        assertFalse(line(s, "李四").hasNonNull("monthSales"));

        // 手工改为达标：重新计算保留，系统判断照常更新；不带绩效保存则恢复系统判断
        Map<String, Object> b = body(l);
        b.put("performance", "300");
        s = ok(save(id, l, b));
        assertEquals(1, line(s, "张三").path("performanceManual").asInt());
        s = ok(act(id, "recalculate", Map.of()));
        money("300", line(s, "张三").path("performance"));
        assertEquals(0, line(s, "张三").path("performanceSys").asInt());
        b.remove("performance");
        s = ok(save(id, l, b));
        assertEquals(0, line(s, "张三").path("performanceManual").asInt());
        money("0", line(s, "张三").path("performance"));

        // 上线前的草稿没有系统判断：只改别的字段，不把绩效标成手工
        jdbc.update("update pay_sheet_line set performance_sys = null where id = ?", l.path("id").asLong());
        b.put("performance", "0");
        s = ok(save(id, l, b));
        assertEquals(0, line(s, "张三").path("performanceManual").asInt());
        b.put("performance", "100");
        s = ok(save(id, l, b));
        assertEquals(1, line(s, "张三").path("performanceManual").asInt());
        b.remove("performance");
        ok(save(id, l, b));

        // 按人单独设目标优先于职级；达标线可改
        jdbc.update("update pay_position set monthly_target = ? where tenant_id = 0 and employee_id = (select id from pay_employee "
                + "where tenant_id = 0 and name = '张三')", revenue);
        s = ok(act(id, "recalculate", Map.of()));
        money("300", line(s, "张三").path("performance"));
        jdbc.update("update pay_position set monthly_target = null where tenant_id = 0");
        ok(call(json(put(PAY + "/settings"), write(Map.of("performanceLine", "0.5"))), admin));
        s = ok(act(id, "recalculate", Map.of()));
        money("300", line(s, "张三").path("performance"));
    }

    // ---------------------------------------------------------------- 确认工资

    @Test
    void settleCreatesExpenseAndUnsettle() throws Exception {
        hire("张三", unitA, gradeId("P1"), 1, "0");
        long current = ok(create(unitA, YearMonth.now())).path("id").asLong();
        if (LocalDate.now().isBefore(YearMonth.now().atEndOfMonth())) {
            assertTrue(fails(settle(current)).contains("还没过完"));
        }
        JsonNode s = ok(create(unitA, LAST));
        long id = s.path("id").asLong();
        Map<String, Object> b = body(line(s, "张三"));
        b.put("social", "300");
        b.put("otherDeduct", "100");
        b.put("otherDeductNote", "示例原因");
        s = ok(save(id, line(s, "张三"), b));
        money("3800", s.path("netTotal"));

        // 已手工登记过同月人员工资：列出并阻止
        Map<String, Object> e = new HashMap<>();
        e.put("name", "手工登记工资");
        e.put("category", "SALARY");
        e.put("amortizeMonths", 1);
        e.put("occurDate", LAST.atDay(15).toString());
        e.put("payeeType", 4);
        e.put("payeeName", "员工");
        e.put("currencyCode", "CNY");
        e.put("amount", "1000");
        e.put("method", 1);
        e.put("allocations", List.of());
        e.put("businessUnitId", unitA);
        long manual = ok(call(json(post(FE), write(e)), admin)).path("id").asLong();
        assertTrue(fails(settle(id)).contains("请先作废，避免重复计入成本"));
        assertEquals(manual, ok(call(get(SHEETS + "/" + id + "/settle-check"), admin)).path("expenses").get(0).path("id").asLong());
        ok(call(json(post(FE + "/" + manual + "/void"), write(Map.of("reason", "改用工资表"))), admin));

        assertEquals("工资表有变化，请刷新后再确认", fails(act(id, "settle", Map.of("expectedNet", 1))));
        s = ok(settle(id));
        assertEquals(2, s.path("status").asInt());
        // 应付到期日是次月 10 日的发薪日，成本仍在工资所属月份
        String payDay = LAST.plusMonths(1).atDay(10).toString();
        assertEquals(payDay, s.path("plannedPayDate").asText());
        assertEquals(payDay, jdbc.queryForObject("select next_due_date from fin_payable where id = ?", String.class, payableOf(id)).substring(0, 10));
        long fe = s.path("expenseId").asLong();
        Map<String, Object> row = jdbc.queryForMap("select * from fin_expense where id = ?", fe);
        // 实发 3800 + 代扣 300；扣掉的 100 没付，不算成本
        assertEquals(0, new BigDecimal("4100").compareTo((BigDecimal) row.get("amount_cny")));
        assertEquals(LAST.atEndOfMonth().toString(), row.get("occur_date").toString().substring(0, 10));
        assertEquals(unitA, ((Number) row.get("business_unit_id")).intValue());
        assertFalse(row.toString().contains("张三"), row.toString());
        assertEquals(0, new BigDecimal("4100").compareTo(jdbc.queryForObject("select amount_cny from fin_payable where id = ?",
                BigDecimal.class, payableOf(id))));
        assertEquals("工资表已确认", fails(settle(id)));
        assertEquals("工资表已确认，不能修改", fails(save(id, line(s, "张三"), b)));
        assertEquals("工资表已确认，不能修改", fails(act(id, "void", Map.of("reason", "x"))));

        // 费用单带工资表编号，不能单独改和作废
        JsonNode expense = ok(call(get(FE + "/" + fe), admin));
        assertEquals(s.path("sheetNo").asText(), expense.path("paySheetNo").asText());
        assertTrue(fails(call(json(post(FE + "/" + fe + "/void"), write(Map.of("reason", "x"))), admin)).contains("请在工资表里撤销确认"));
        e.put("version", expense.path("version").asInt());
        assertTrue(fails(call(json(put(FE + "/" + fe), write(e)), admin)).contains("请在工资表里撤销确认"));

        // 撤销：费用单作废、应付关闭，可以改了再结
        ok(act(id, "unsettle", Map.of("reason", "金额录错")));
        assertEquals(2, count("select status from fin_expense where id = ?", fe));
        assertEquals("工资表还没确认", fails(act(id, "unsettle", Map.of("reason", "再来"))));
        long again = ok(settle(id)).path("expenseId").asLong();
        assertTrue(again != fe);
    }

    @Test
    void operatingReportCountsWageInItsMonth() throws Exception {
        hire("张三", unitA, gradeId("P1"), 1, "0");
        long id = ok(create(unitA, LAST)).path("id").asLong();
        BigDecimal before = monthNet();
        ok(settle(id));
        assertEquals(0, before.subtract(new BigDecimal("4200")).compareTo(monthNet()));
    }

    private BigDecimal monthNet() throws Exception {
        for (JsonNode r : ok(call(get("/api/v1/finance/operating-report").param("year", String.valueOf(LAST.getYear()))
                .param("businessUnitId", String.valueOf(unitA)), admin)).path("rows")) {
            if (r.path("month").asInt() == LAST.getMonthValue()) {
                return r.path("net").decimalValue();
            }
        }
        return BigDecimal.ZERO;
    }

    @Test
    void concurrentSettleCreatesOneExpense() throws Exception {
        hire("张三", unitA, gradeId("P1"), 1, "0");
        long id = ok(create(unitA, LAST)).path("id").asLong();
        List<JsonNode> out = twice(() -> act(id, "settle", Map.of("expectedNet", 4200)));
        assertEquals(1, out.stream().filter(r -> r.path("code").asInt(-1) == 0).count(), out.toString());
        assertEquals(1, count("select count(*) from fin_expense where tenant_id = 0 and category = 'SALARY' and status = 1"));
    }

    private static List<JsonNode> twice(Callable<JsonNode> c) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            List<JsonNode> out = new ArrayList<>();
            for (Future<JsonNode> f : pool.invokeAll(List.of(c, c))) {
                out.add(f.get());
            }
            return out;
        } finally {
            pool.shutdown();
        }
    }

    // ---------------------------------------------------------------- 发放

    @Test
    void payInBatches() throws Exception {
        companyAccount();
        long g = gradeId("P1");
        hire("张三", unitA, g, 1, "0");
        hire("李四", unitA, g, 2, "2000");
        JsonNode s = ok(create(unitA, LAST));
        long id = s.path("id").asLong();
        Map<String, Object> b = body(line(s, "张三"));
        b.put("tax", "200");
        s = ok(save(id, line(s, "张三"), b));
        JsonNode zhang = line(s, "张三");
        JsonNode li = line(s, "李四");
        assertEquals("工资表还没确认，不能发放", fails(act(id, "payments", payBody("2000", "k0", li))));
        ok(settle(id));
        long payable = payableOf(id);

        assertEquals("发放合计有变化，请刷新后重试", fails(act(id, "payments", payBody("1999", "k1", li))));
        Map<String, Object> first = payBody("2000", UUID.randomUUID().toString(), li);
        s = ok(act(id, "payments", first));
        ok(act(id, "payments", first));
        assertEquals(1, count("select count(*) from fin_payment where tenant_id = 0"));
        assertEquals(3, s.path("status").asInt());
        money("2000", s.path("paidTotal"));
        assertEquals("李四 已发放，请刷新后重试", fails(act(id, "payments", payBody("2000", "k2", li))));
        assertEquals("已有 1 人发放，请先作废付款单", fails(act(id, "unsettle", Map.of("reason", "x"))));
        // 付款单不写姓名、不带凭证
        Map<String, Object> pay = jdbc.queryForMap("select * from fin_payment where tenant_id = 0 order by id desc limit 1");
        assertEquals("员工工资", pay.get("payee_name"));
        assertFalse(pay.toString().contains("李四"), pay.toString());

        // 应付单标出工资表；单笔、批量都拦
        JsonNode ap = ok(call(get("/api/v1/finance/payables/" + payable), admin));
        assertEquals(s.path("sheetNo").asText(), ap.path("paySheetNo").asText());
        assertEquals(3, s.path("related").size(), "费用单、应付单、付款单：" + s.path("related"));
        assertEquals(ap.path("payableNo").asText(), s.path("related").get(1).path("no").asText());
        Map<String, Object> direct = new HashMap<>();
        direct.put("method", 1);
        direct.put("bankAccountId", bank);
        direct.put("payDate", LocalDate.now().toString());
        direct.put("amount", "100");
        direct.put("allocations", List.of(Map.of("payableId", payable, "amount", "100")));
        direct.put("credits", List.of());
        direct.put("attachmentIds", List.of(upload("PAYMENT")));
        direct.put("idempotencyKey", UUID.randomUUID().toString());
        assertEquals("工资请在工资表里发放", fails(call(json(post(PAYMENTS), write(direct)), admin)));

        Map<String, Object> batch = Map.of("method", 1, "payDate", LocalDate.now().toString(), "idempotencyKey", UUID.randomUUID().toString(),
                "groups", List.of(Map.of("bankAccountId", bank, "amount", "4200", "attachmentIds", List.of(upload("PAYMENT")),
                        "payableIds", List.of(payable))));
        assertTrue(fails(call(json(post(PAYMENTS + "/batch"), write(batch)), admin)).contains("工资请在工资表里发放"));

        ok(act(id, "payments", payBody("4000", UUID.randomUUID().toString(), zhang)));
        assertEquals(3, detail(id).path("status").asInt());
        s = ok(act(id, "payments", payBody("200", UUID.randomUUID().toString())));
        assertEquals(4, s.path("status").asInt());
        assertEquals("工资已全部发放", fails(act(id, "payments", payBody("200", "k3"))));

        // 作废付款单：本人回到未发放，其他人不变
        long payLi = line(s, "李四").path("paymentId").asLong();
        ok(call(json(post(PAYMENTS + "/" + payLi + "/void"), write(Map.of("reason", "账户登记错"))), admin));
        s = detail(id);
        assertEquals(3, s.path("status").asInt());
        assertFalse(line(s, "李四").hasNonNull("paymentId"));
        assertTrue(line(s, "张三").hasNonNull("paymentId"));
        money("4000", s.path("paidTotal"));
        ok(call(json(post(PAYMENTS + "/" + s.path("withheldPaymentId").asLong() + "/void"), write(Map.of("reason", "重登"))), admin));
        assertFalse(detail(id).hasNonNull("withheldPaymentId"));
    }

    @Test
    void concurrentPayCreatesOnePayment() throws Exception {
        companyAccount();
        hire("张三", unitA, gradeId("P1"), 1, "0");
        JsonNode s = ok(create(unitA, LAST));
        long id = s.path("id").asLong();
        ok(settle(id));
        Map<String, Object> b = payBody("4200", UUID.randomUUID().toString(), line(s, "张三"));
        twice(() -> act(id, "payments", b)).forEach(r -> assertEquals(0, r.path("code").asInt(-1), r.toString()));
        assertEquals(1, count("select count(*) from fin_payment where tenant_id = 0"));
    }

    private long upload(String ownerType) throws Exception {
        return ok(call(multipart("/api/v1/attachments").file(new MockMultipartFile("file", "凭证.png", "image/png", PNG))
                .param("ownerType", ownerType), admin)).path("id").asLong();
    }

    // ---------------------------------------------------------------- 导出

    private byte[] export(long sheet, String format, Long... lines) throws Exception {
        MockHttpServletResponse r = mvc.perform(json(post(SHEETS + "/" + sheet + "/export"),
                write(Map.of("lineIds", List.of(lines), "format", format))).header("Authorization", "Bearer " + admin)).andReturn().getResponse();
        assertEquals(200, r.getStatus());
        assertFalse(String.valueOf(r.getContentType()).contains("json"), r.getContentAsString());
        return r.getContentAsByteArray();
    }

    /** 压缩包（xlsx 本身也是）里每个文件的名称与内容 */
    private static Map<String, byte[]> unzip(byte[] zip) throws Exception {
        Map<String, byte[]> out = new java.util.LinkedHashMap<>();
        try (ZipInputStream z = new ZipInputStream(new ByteArrayInputStream(zip))) {
            for (ZipEntry e = z.getNextEntry(); e != null; e = z.getNextEntry()) {
                out.put(e.getName(), z.readAllBytes());
            }
        }
        return out;
    }

    @Test
    void exportSheetAndSlips() throws Exception {
        long g = gradeId("P1");
        hire("张三", unitA, g, 1, "0");
        hire("李四", unitA, g, 2, "2345.67");
        JsonNode s = ok(create(unitA, LAST));
        long id = s.path("id").asLong();
        long zhang = line(s, "张三").path("id").asLong();
        long li = line(s, "李四").path("id").asLong();
        int logs = count("select count(*) from sys_log where content like '%\"format\"%'");

        try (Workbook wb = WorkbookFactory.create(new ByteArrayInputStream(export(id, "xlsx")))) {
            String text = text(wb);
            assertTrue(text.contains("未确认"), text);
            assertTrue(text.contains("张三") && text.contains("李四"), text);
            assertTrue(text.contains("6,545.67"), text);
            assertTrue(text.contains("陆仟伍佰肆拾伍元陆角柒分"), text);
            assertFalse(text.contains("公积金"), "全部为 0 的代扣不列：" + text);
        }
        ok(settle(id));

        // 个人工资条：解开 xlsx 的全部内容，不含别人、全表合计、收款账号
        byte[] slip = export(id, "xlsx", zhang);
        try (Workbook wb = WorkbookFactory.create(new ByteArrayInputStream(slip))) {
            assertEquals(1, wb.getNumberOfSheets());
            String text = text(wb);
            assertTrue(text.contains("张三") && text.contains("肆仟贰佰元整") && !text.contains("未确认"), text);
        }
        for (byte[] part : unzip(slip).values()) {
            String x = new String(part, StandardCharsets.UTF_8);
            for (String secret : List.of("李四", "2345.67", "2,345.67", "6545.67", "6,545.67", ACCOUNT)) {
                assertFalse(x.contains(secret), secret);
            }
        }
        // 多人打包，一人一个文件
        Map<String, byte[]> zip = unzip(export(id, "xlsx", zhang, li));
        assertEquals(2, zip.size());
        assertTrue(zip.keySet().stream().anyMatch(n -> n.contains("张三") && n.contains(LAST.toString()) && n.contains("事业部甲")), zip.keySet().toString());
        // 整表、单人、打包各记一条导出日志
        assertEquals(logs + 3, count("select count(*) from sys_log where content like '%\"format\"%'"));

        Assumptions.assumeTrue(converter.available(), "本机没有 LibreOffice，跳过 PDF 与图片");
        java.nio.file.Path dir = java.nio.file.Files.createDirectories(java.nio.file.Path.of("target/payroll-export"));
        java.nio.file.Files.write(dir.resolve("sheet.jpg"), export(id, "jpg"));
        java.nio.file.Files.write(dir.resolve("slip.jpg"), export(id, "jpg", zhang));
        try (org.apache.pdfbox.pdmodel.PDDocument pdf = org.apache.pdfbox.Loader.loadPDF(export(id, "pdf", zhang))) {
            assertEquals(1, pdf.getNumberOfPages());
            String text = new org.apache.pdfbox.text.PDFTextStripper().getText(pdf);
            assertTrue(text.contains("4,200.00"), text);
            assertFalse(text.contains("李四"), text);
        }
    }

    private static String text(Workbook wb) {
        StringBuilder out = new StringBuilder();
        DataFormatter f = new DataFormatter();
        wb.forEach(sh -> sh.forEach(r -> r.forEach(c -> out.append(f.formatCellValue(c)).append('|'))));
        return out.toString();
    }

    // ---------------------------------------------------------------- 保密

    @Test
    void partnerSeesOnlyOwnUnit() throws Exception {
        long g = gradeId("P1");
        hire("张三", unitA, g, 1, "0");
        hire("李四", unitB, g, 2, "2000");
        hire("赵六", null, g, 2, "3000");
        JsonNode a = ok(create(unitA, LAST));
        long b = ok(create(unitB, LAST)).path("id").asLong();
        long pub = ok(create(null, LAST)).path("id").asLong();
        long idA = a.path("id").asLong();
        String partner = partnerOfB();
        JsonNode list = ok(call(get(SHEETS), partner));
        assertEquals(1, list.path("total").asInt());
        assertEquals(b, list.path("records").get(0).path("id").asLong());
        ok(call(get(SHEETS + "/" + b), partner));
        String denied = "工资表不存在或无权查看";
        for (long x : List.of(idA, pub)) {
            String u = SHEETS + "/" + x;
            assertEquals(denied, fails(call(get(u), partner)));
            assertEquals(denied, fails(call(get(u + "/settle-check"), partner)));
            assertEquals(denied, fails(call(json(post(u + "/settle"), write(Map.of("expectedNet", 1))), partner)));
            assertEquals(denied, fails(call(json(post(u + "/unsettle"), write(Map.of("reason", "x"))), partner)));
            assertEquals(denied, fails(call(json(post(u + "/void"), write(Map.of("reason", "x"))), partner)));
            assertEquals(denied, fails(call(json(post(u + "/recalculate"), "{}"), partner)));
            assertEquals(denied, fails(call(json(put(u + "/due-days"), write(Map.of("dueDays", 20))), partner)));
            assertEquals(denied, fails(call(json(post(u + "/export"), write(Map.of("format", "xlsx"))), partner)));
            assertEquals(denied, fails(call(json(post(u + "/remark"), write(Map.of("remark", "x"))), partner)));
        }
        long line = line(a, "张三").path("id").asLong();
        assertEquals(denied, fails(call(get(SHEETS + "/" + idA + "/lines/" + line + "/commission"), partner)));
        // 别的工资表的明细编号套在自己的工资表上也不行
        assertEquals("工资明细不存在，请刷新后重试", fails(call(get(SHEETS + "/" + b + "/lines/" + line + "/commission"), partner)));

        // 工资表的凭证按事业部限制
        long file = upload("PAY_SHEET");
        ok(call(json(post(SHEETS + "/" + idA + "/attachments"), write(Map.of("ids", List.of(file)))), admin));
        ok(call(get("/api/v1/attachments/" + file + "/url"), admin));
        fails(call(get("/api/v1/attachments/" + file + "/url"), partner));

        // 没有工资菜单的人一个接口都进不去
        jdbc.update("delete from role_resource where role_code = ?", PARTNER_ROLE);
        fails(call(get(SHEETS), partner));
        fails(call(get(SHEETS + "/" + b), partner));
        fails(call(get(PAY + "/employees"), partner));
    }

    @Test
    void logsHaveNoPersonalAmounts() throws Exception {
        companyAccount();
        hire("张三", unitA, gradeId("P1"), 1, "0");
        JsonNode s = ok(create(unitA, LAST));
        long id = s.path("id").asLong();
        Map<String, Object> b = body(line(s, "张三"));
        b.put("performance", "777.77");
        ok(save(id, line(s, "张三"), b));
        ok(settle(id));
        ok(act(id, "payments", payBody("4977.77", UUID.randomUUID().toString(), line(s, "张三"))));
        String docs = jdbc.queryForList("select content from document_log where doc_type = 'GZ' and doc_id = ?", String.class, id).toString();
        assertTrue(docs.contains("确认工资") || docs.contains("费用单"), docs);
        for (String amount : List.of("777.77", "4977.77", "4,977.77")) {
            assertFalse(docs.contains(amount), docs);
            assertEquals(0, count("select count(*) from sys_log where content like ? and content like '%张三%'", "%" + amount + "%"));
        }
    }
}
