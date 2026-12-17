package com.zhul.erp.modules.quotation;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.modules.aitask.service.AiOrchestratorClient;
import com.zhul.erp.modules.document.support.DocumentConverter;
import com.zhul.erp.modules.inquiry.InquiryContractSupport;
import com.zhul.erp.modules.inquiry.support.PriceKeys;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.mock.web.MockHttpServletResponse;

import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * 报价单（spec quotation/quotation）、报价推进询盘（inquiry/inquiry-intake）、型号级锁定（inquiry/sourcing-quote）。
 * 询盘与价格大多直接造数据；「部分型号已报出」走真实的询价录入接口。
 */
class QuotationContractTest extends InquiryContractSupport {

    private static final String QT = "/api/v1/quotations";
    /** loginAsAdmin 建的账号对应的 user_basic.id（见 IntegrationTestBase） */
    private static final long ADMIN_USER = 99000002L;
    private static final int MENU_QUOTATION = 100073;

    @Autowired private DocumentConverter converter;
    @Autowired private com.zhul.erp.modules.supply.support.QuoteSupplyCheck supplyCheck;
    @Autowired private com.zhul.erp.modules.aitask.service.AiTaskService aiTaskService;
    /** 不连真实 AI 编排服务：提交后任务停在排队中，等测试手动回调（否则提交失败，任务先变失败，回调不再改终态，见 audit AI-001） */
    @MockBean private AiOrchestratorClient orchestrator;

    private String admin;
    private int codeSeq;

    @BeforeEach
    void setUpQuotation() {
        cleanupQuotation();
        // 型号描述翻译会提交 AI 任务，需要平台租户已配置 AI
        seedAiConfig(0);
        when(orchestrator.submit(any(), anyLong(), any(), any())).thenAnswer(inv -> new CompletableFuture<>());
        jdbc.update("insert into exchange_rate (tenant_id, currency_code, rate) values (0, 'USD', 7.150000)");
        loginAsAdmin("it_qt_admin");
        admin = token("it_qt_admin");
    }

    @AfterEach
    void tearDownQuotation() {
        cleanupQuotation();
        removeAiConfig(0);
    }

    private void cleanupQuotation() {
        for (String t : new String[] {"quotation_send_log", "quotation_version", "quotation_fee", "quotation_item", "quotation", "exchange_rate", "exchange_rate_log"}) {
            jdbc.update("delete from " + t + " where tenant_id = 0");
        }
    }

    // ---------------------------------------------------------------- 造数据

    /** 型号：型号、品牌、品类、数量、采购成本价（null 为还在询价，"NOSTOCK" 为无货）、货况、货期 */
    private record M(String model, String brand, String category, int qty, String cost, int condition, int lead) {
    }

    private static M m(String model, String cost) {
        return new M(model, "Siemens", "PLC", 1, cost, 1, 1);
    }

    private long seedInquiry(long customer, int status, String date, M... items) {
        String code = "ITQ" + (++codeSeq) + System.nanoTime() % 100000;
        jdbc.update("insert into customer_inquiry (tenant_id, inquiry_code, customer_id, inquiry_date, quote_deadline, status, owner_id, "
                        + "total_item_count, priced_item_count, customer_type) values (0, ?, ?, ?, ?, ?, ?, ?, ?, 1)",
                code, customer, date, date, status, ADMIN_USER, items.length,
                (int) java.util.Arrays.stream(items).filter(i -> i.cost() != null).count());
        long inquiryId = jdbc.queryForObject("select id from customer_inquiry where inquiry_code = ?", Long.class, code);
        int line = 1;
        for (M i : items) {
            jdbc.update("insert into inquiry_item (tenant_id, customer_inquiry_id, line_no, brand, brand_key, category, original_model, "
                            + "confirmed_model, model_key, quantity, quote_status, price_source) values (0, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 2)",
                    inquiryId, line++, i.brand(), i.brand().toLowerCase(), i.category(), i.model(), i.model(), PriceKeys.model(i.model()), i.qty());
            long itemId = jdbc.queryForObject("select max(id) from inquiry_item where customer_inquiry_id = ?", Long.class, inquiryId);
            if ("NOSTOCK".equals(i.cost())) {
                jdbc.update("insert into sourcing_quote (tenant_id, inquiry_item_id, customer_inquiry_id, brand, model, channel, no_stock, "
                        + "status, quoted_by) values (0, ?, ?, ?, ?, 5, 1, 2, ?)", itemId, inquiryId, i.brand(), i.model(), BUYER_LIN);
                jdbc.update("update inquiry_item set quote_status = 3 where id = ?", itemId);
            } else if (i.cost() != null) {
                jdbc.update("insert into sourcing_quote (tenant_id, inquiry_item_id, customer_inquiry_id, brand, model, channel, shop_name, "
                                + "currency_code, unit_price, unit_price_cny, item_condition, lead_time, recommended, status, quoted_by) "
                                + "values (0, ?, ?, ?, ?, 2, '1688 店铺', 'CNY', ?, ?, ?, ?, 1, 2, ?)",
                        itemId, inquiryId, i.brand(), i.model(), new BigDecimal(i.cost()), new BigDecimal(i.cost()), i.condition(), i.lead(), BUYER_LIN);
                long quoteId = jdbc.queryForObject("select max(id) from sourcing_quote where inquiry_item_id = ?", Long.class, itemId);
                jdbc.update("update inquiry_item set quote_status = 2, selected_quote_id = ? where id = ?", quoteId, itemId);
            }
        }
        return inquiryId;
    }

    private List<Long> itemIds(long inquiryId) {
        return jdbc.queryForList("select id from inquiry_item where customer_inquiry_id = ? order by line_no", Long.class, inquiryId);
    }

    private int inquiryStatus(long inquiryId) {
        return jdbc.queryForObject("select status from customer_inquiry where id = ?", Integer.class, inquiryId);
    }

    private String inquiryCode(long inquiryId) {
        return jdbc.queryForObject("select inquiry_code from customer_inquiry where id = ?", String.class, inquiryId);
    }

    private JsonNode create(String body) throws Exception {
        return call(json(post(QT), body), admin);
    }

    private JsonNode byInquiries(Long... ids) throws Exception {
        return ok(create(write(Map.of("inquiryIds", List.of(ids)))));
    }

    /** 由详情生成保存请求，按需改行 */
    @SuppressWarnings("unchecked")
    private Map<String, Object> saveBody(JsonNode detail) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("currencyCode", detail.path("currencyCode").asText());
        body.put("incoterm", detail.path("incoterm").asText(""));
        body.put("incotermPlace", detail.path("incotermPlace").asText(""));
        body.put("validUntil", detail.path("validUntil").asText(null));
        body.put("remark", detail.path("remark").asText(""));
        List<Map<String, Object>> items = new ArrayList<>();
        for (JsonNode i : detail.path("items")) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", i.path("id").asLong());
            m.put("description", i.path("description").asText(""));
            m.put("leadTime", i.path("leadTime").asInt());
            m.put("warranty", i.path("warranty").asText());
            m.put("quantity", i.path("quantity").asInt());
            m.put("pricingMode", i.path("pricingMode").asInt());
            m.put("marginRate", i.path("marginRate").isMissingNode() || i.path("marginRate").isNull() ? null : i.path("marginRate").decimalValue());
            m.put("markupAmount", i.path("markupAmount").isMissingNode() || i.path("markupAmount").isNull() ? null : i.path("markupAmount").decimalValue());
            m.put("unitPrice", i.path("unitPrice").decimalValue());
            m.put("replacementModel", i.path("replacementModel").asText(""));
            m.put("noStockReason", i.path("noStockReason").asInt());
            m.put("noStockNote", i.path("noStockNote").asText(""));
            items.add(m);
        }
        body.put("items", items);
        List<Map<String, Object>> fees = new ArrayList<>();
        for (JsonNode f : detail.path("fees")) {
            fees.add(new LinkedHashMap<>(Map.of("feeName", f.path("feeName").asText(), "amount", f.path("amount").decimalValue())));
        }
        body.put("fees", fees);
        return body;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> line(Map<String, Object> body, int index) {
        return ((List<Map<String, Object>>) body.get("items")).get(index);
    }

    private JsonNode save(long id, Map<String, Object> body) throws Exception {
        return call(json(put(QT + "/" + id), write(body)), admin);
    }

    private static JsonNode fail(JsonNode res) {
        assertTrue(res.path("code").asInt() != 0, "应当失败：" + res);
        return res;
    }

    private static void money(String expected, JsonNode actual) {
        assertEquals(0, new BigDecimal(expected).compareTo(actual.decimalValue()), "期望 " + expected + "，实际 " + actual);
    }

    // ---------------------------------------------------------------- 按询盘报价

    @Test
    void quoteInquiriesSortedReadyFirstThenSourcing_quotedExcluded() throws Exception {
        long c = customer("Pacific Controls", "Australia");
        long r1 = seedInquiry(c, 6, "2026-10-03");
        long r2 = seedInquiry(c, 6, "2026-10-01");
        long r3 = seedInquiry(c, 6, "2026-09-27");
        long s1 = seedInquiry(c, 5, "2026-10-04");
        long s2 = seedInquiry(c, 5, "2026-09-30");
        seedInquiry(c, 7, "2026-10-05");
        JsonNode page = ok(call(json(post(QT + "/candidates/inquiries"), "{}"), admin));
        List<String> codes = page.path("records").findValuesAsText("inquiryCode");
        assertEquals(List.of(inquiryCode(r1), inquiryCode(r2), inquiryCode(r3), inquiryCode(s1), inquiryCode(s2)), codes);
        assertEquals(3, page.path("readyCount").asInt());
        assertEquals(2, page.path("sourcingCount").asInt());
        assertEquals(3, ok(call(json(post(QT + "/candidates/inquiries"), "{\"readyOnly\":true}"), admin)).path("total").asInt());
    }

    private long opportunity(long customer, String stage) {
        String code = "ITOPP" + (++codeSeq) + System.nanoTime() % 100000;
        jdbc.update("insert into opportunity (tenant_id, opportunity_code, customer_id, owner_id, stage_code, source_channel, first_contact_date) "
                + "values (0, ?, ?, ?, ?, 1, CURDATE())", code, customer, ADMIN_USER, stage);
        return jdbc.queryForObject("select id from opportunity where opportunity_code = ?", Long.class, code);
    }

    @Test
    void quoting_advancesLinkedOpportunityToQuoted_neverBackwards() throws Exception {
        try {
            long c = customer("Gulf Automation", "Qatar");
            long valid = opportunity(c, "S3");
            long feedback = opportunity(c, "S5");
            long a = seedInquiry(c, 6, "2026-10-30", m("6ES7214-1AG40-0XB0", "2640"));
            long b = seedInquiry(c, 6, "2026-10-30", m("6ES7231-4HD32-0XB0", "880"));
            jdbc.update("update customer_inquiry set opportunity_id = ? where id = ?", valid, a);
            jdbc.update("update customer_inquiry set opportunity_id = ? where id = ?", feedback, b);

            String no = byInquiries(a, b).path("quotationNo").asText();
            assertEquals("S4", jdbc.queryForObject("select stage_code from opportunity where id = ?", String.class, valid));
            assertEquals("生成报价单 " + no + "，自动推进", jdbc.queryForObject(
                    "select note from opportunity_stage_log where opportunity_id = ? order by id desc limit 1", String.class, valid));
            assertEquals("S5", jdbc.queryForObject("select stage_code from opportunity where id = ?", String.class, feedback), "已在报价反馈，不回退");
            assertEquals(0, jdbc.queryForObject("select count(*) from opportunity_stage_log where opportunity_id = ?", Integer.class, feedback));
        } finally {
            jdbc.update("delete from opportunity_stage_log where tenant_id = 0");
            jdbc.update("delete from opportunity where tenant_id = 0");
        }
    }

    @Test
    void incotermDefaultsToDapAndCustomerCountry_unlessCustomerHasTerms() throws Exception {
        long c = customer("Pacific Controls", "Australia");
        JsonNode q = byInquiries(seedInquiry(c, 6, "2026-10-03", m("6ES7214-1AG40-0XB0", "2640")));
        assertEquals("DAP", q.path("incoterm").asText());
        assertEquals("Australia", q.path("incotermPlace").asText());
        jdbc.update("update customer set incoterm = 'FOB', incoterm_place = 'Shanghai' where id = ?", c);
        JsonNode q2 = byInquiries(seedInquiry(c, 6, "2026-10-04", m("6ES7231-4HD32-0XB0", "880")));
        assertEquals("FOB", q2.path("incoterm").asText(), "客户档案有默认交易条件时取客户的");
        assertEquals("Shanghai", q2.path("incotermPlace").asText());
    }

    @Test
    void mergeInquiriesOfSameCustomer_pendingNotice_differentCustomerRejected() throws Exception {
        long c = customer("Pacific Controls", "Australia");
        long a = seedInquiry(c, 6, "2026-10-03", m("6ES7214-1AG40-0XB0", "2640"), m("6ES7231-4HD32-0XB0", "880"));
        long b = seedInquiry(c, 5, "2026-10-02", m("6AV2123-2GB03-0AX0", "1500"), m("6SL3210-1KE21-3UF1", null));
        JsonNode q = byInquiries(a, b);
        assertEquals(3, q.path("items").size(), "可报价的全部型号 + 询价中已回价的型号");
        assertEquals(1, q.path("pendingItemCount").asInt(), "还有 1 个型号在询价");
        assertTrue(q.path("quotationNo").asText().matches("QT\\d{8}\\d{3}"));
        assertEquals("USD", q.path("currencyCode").asText());
        money("7.15", q.path("exchangeRate"));
        assertEquals(inquiryCode(a), q.path("items").get(0).path("inquiryCode").asText());

        // 已有草稿的询盘：候选里带出草稿报价单，点击直接打开
        JsonNode cands = ok(call(json(post(QT + "/candidates/inquiries"), "{}"), admin));
        JsonNode card = null;
        for (JsonNode n : cands.path("records")) {
            if (n.path("inquiryId").asLong() == a) {
                card = n;
            }
        }
        assertNotNull(card, "草稿不改变询盘状态，仍在候选中：" + cands);
        assertEquals(q.path("id").asLong(), card.path("draftQuotationId").asLong());
        assertEquals(q.path("quotationNo").asText(), card.path("draftQuotationNo").asText());

        long other = seedInquiry(customer("Akij Group", "Bangladesh"), 6, "2026-10-03", m("1756-L83E", "6000"));
        assertEquals("不同客户需要分开报价", fail(create(write(Map.of("inquiryIds", List.of(a, other))))).path("message").asText());
    }

    @Test
    void batchCreate_onePerInquiry_skipsDraftAndUnpriced_limitAndCustomer() throws Exception {
        long c = customer("Akij Group", "Bangladesh");
        long a = seedInquiry(c, 6, "2026-11-05", m("1756-L83E", "6000"), m("1756-IB16", "800"));
        long b = seedInquiry(c, 6, "2026-11-04", m("6ES7214-1AG40-0XB0", "2640"));
        long s = seedInquiry(c, 5, "2026-11-03", m("6AV2123-2GB03-0AX0", "1500"), m("6SL3210-1KE21-3UF1", null));
        long d = seedInquiry(c, 6, "2026-11-02", m("3RT2016-1AP01", "90"));
        long none = seedInquiry(c, 5, "2026-11-01", m("6ES7315-2AG10-0AB0", null));
        JsonNode draft = byInquiries(d);

        // 全选该客户可报价询盘：可报价且没有草稿的
        JsonNode ready = ok(call(get(QT + "/candidates/ready-inquiries?customerId=" + c), admin));
        List<Long> readyIds = new java.util.ArrayList<>();
        ready.forEach(n -> readyIds.add(n.path("inquiryId").asLong()));
        assertEquals(List.of(a, b), readyIds, "询价中和已有草稿的不在内");

        JsonNode res = ok(call(json(post(QT + "/batch"), write(Map.of("inquiryIds", List.of(a, b, s, d, none)))), admin));
        JsonNode created = res.path("created");
        assertEquals(3, created.size(), "a、b、s 各生成一张：" + res);
        assertEquals(2, created.get(0).path("itemCount").asInt());
        assertEquals(1, created.get(1).path("itemCount").asInt());
        assertEquals(1, created.get(2).path("itemCount").asInt(), "询价中只带已回价的型号");
        assertEquals(1, created.get(2).path("pendingCount").asInt());
        assertEquals("USD", created.get(0).path("currencyCode").asText());
        java.util.Set<String> nos = new java.util.HashSet<>();
        created.forEach(n -> nos.add(n.path("quotationNo").asText()));
        assertEquals(3, nos.size(), "编号各不相同");
        JsonNode skipped = res.path("skipped");
        assertEquals(2, skipped.size());
        assertEquals("已在报价单 " + draft.path("quotationNo").asText() + " 草稿中", skipped.get(0).path("reason").asText());
        assertEquals(inquiryCode(none), skipped.get(1).path("inquiryCode").asText());

        // 全部跳过：报错且不写入
        int before = jdbc.queryForObject("select count(*) from quotation where tenant_id = 0", Integer.class);
        JsonNode allSkipped = fail(call(json(post(QT + "/batch"), write(Map.of("inquiryIds", List.of(a, none)))), admin));
        assertTrue(allSkipped.path("message").asText().startsWith("没有可以生成的报价单"), allSkipped.toString());
        assertEquals(before, (int) jdbc.queryForObject("select count(*) from quotation where tenant_id = 0", Integer.class));

        // 不同客户、超过 20 个
        long other = seedInquiry(customer("Pacific Controls", "Australia"), 6, "2026-11-05", m("1769-L33ER", "5000"));
        long b2 = seedInquiry(c, 6, "2026-11-05", m("1756-OB16E", "700"));
        assertEquals("不同客户需要分开报价",
                fail(call(json(post(QT + "/batch"), write(Map.of("inquiryIds", List.of(b2, other)))), admin)).path("message").asText());
        List<Long> many = new java.util.ArrayList<>();
        for (long i = 1; i <= 21; i++) {
            many.add(i);
        }
        assertTrue(fail(call(json(post(QT + "/batch"), write(Map.of("inquiryIds", many))), admin)).path("message").asText()
                .contains("一次最多生成 20 张"));
    }

    // ---------------------------------------------------------------- 定价与编辑

    @Test
    void fromOneInquiry_suggestedPrice_editMargin_fee_floor_andRateChange() throws Exception {
        long c = customer("Pacific Controls", "Australia");
        long inq = seedInquiry(c, 6, "2026-10-03", new M("6ES7214-1AG40-0XB0", "Siemens", "PLC", 2, "520", 1, 1));
        JsonNode q = byInquiries(inq);
        JsonNode l = q.path("items").get(0);
        money("520", l.path("costPrice"));
        money("10", l.path("suggestedMargin"));
        assertEquals("全新原装 10%", l.path("suggestBasis").asText());
        money("577.78", l.path("unitPriceCny"));
        money("80.81", l.path("unitPrice"));
        long id = q.path("id").asLong();

        // 改毛利率 15%
        Map<String, Object> body = saveBody(q);
        line(body, 0).put("marginRate", new BigDecimal("15"));
        body.put("fees", List.of(Map.of("feeName", "Shipping Cost", "amount", 60)));
        JsonNode saved = ok(save(id, body));
        l = saved.path("items").get(0);
        money("611.76", l.path("unitPriceCny"));
        money("85.56", l.path("unitPrice"));
        money("171.12", l.path("amount"));
        money("25.67", l.path("netProfit"));
        money("183.51", l.path("netProfitCny"));
        money("231.12", saved.path("totalAmount"));
        money("1652.51", saved.path("totalAmountCny"));
        money("25.67", saved.path("netProfit"));
        money("15", saved.path("marginRate"));
        assertFalse(l.path("belowFloor").asBoolean());

        // 费用类型（BUS-114）：没传类型按名称推断；选「其他」要填中文名，对客名称原样保存
        assertEquals("SHIPPING", saved.path("fees").get(0).path("feeCode").asText());
        assertEquals("运费", saved.path("fees").get(0).path("feeLabel").asText());
        Map<String, Object> other = new LinkedHashMap<>();
        other.put("feeCode", "OTHER");
        other.put("feeName", "Packing Fee");
        other.put("amount", 15);
        body.put("fees", List.of(other));
        assertEquals("请填写费用名称", fail(save(id, body)).path("message").asText());
        other.put("feeLabel", "包装费");
        JsonNode typed = ok(save(id, body)).path("fees").get(0);
        assertEquals("OTHER", typed.path("feeCode").asText());
        assertEquals("包装费", typed.path("feeLabel").asText());
        assertEquals("Packing Fee", typed.path("feeName").asText());
        body.put("fees", List.of(Map.of("feeName", "Shipping Cost", "amount", 60)));

        // 直接改外币售价到红线以下：只提示，仍可保存与发送
        line(body, 0).put("pricingMode", 3);
        line(body, 0).put("unitPrice", new BigDecimal("75"));
        JsonNode low = ok(save(id, body));
        assertTrue(low.path("items").get(0).path("belowFloor").asBoolean());
        money("3.03", low.path("items").get(0).path("marginRate"));

        // 草稿遇到汇率调整：提示新汇率，按原毛利率重算
        line(body, 0).put("pricingMode", 1);
        line(body, 0).put("marginRate", new BigDecimal("15"));
        ok(save(id, body));
        jdbc.update("update exchange_rate set rate = 7.180000 where tenant_id = 0 and currency_code = 'USD'");
        JsonNode detail = ok(call(get(QT + "/" + id), admin));
        money("7.18", detail.path("systemRate"));
        money("7.15", detail.path("exchangeRate"));
        JsonNode recalced = ok(call(post(QT + "/" + id + "/recalc-rate"), admin));
        money("7.18", recalced.path("exchangeRate"));
        money("85.20", recalced.path("items").get(0).path("unitPrice"));
        assertTrue(recalced.path("systemRate").isMissingNode() || recalced.path("systemRate").isNull());
    }

    @Test
    void returningCustomerHint_andMissingRate() throws Exception {
        long c = customer("Pacific Controls", "Australia");
        long inq = seedInquiry(c, 6, "2026-10-03", m("6ES7214-1AG40-0XB0", "2640"));
        jdbc.update("update customer_inquiry set customer_type = 2 where id = ?", inq);
        String[][] won = {{"QTIT90000001", "16.50", "2026-08-01"}, {"QTIT90000002", "18.20", "2026-09-01"},
                {"QTIT90000003", "20.10", "2026-07-01"}, {"QTIT90000004", "30.00", "2026-01-01"}};
        for (String[] w : won) {
            jdbc.update("insert into quotation (tenant_id, quotation_no, customer_id, status, margin_rate, closed_at) values (0, ?, ?, 3, ?, ?)",
                    w[0], c, new BigDecimal(w[1]), w[2]);
        }
        JsonNode q = byInquiries(inq);
        assertTrue(q.path("returningCustomer").asBoolean());
        List<BigDecimal> margins = new ArrayList<>();
        q.path("returningCustomerMargins").forEach(n -> margins.add(n.decimalValue().stripTrailingZeros()));
        assertEquals(List.of(new BigDecimal("18.2"), new BigDecimal("16.5"), new BigDecimal("20.1")), margins, "最近 3 张已成交");

        long gbp = customer("British Valves", "United Kingdom");
        jdbc.update("update customer set currency = 'GBP' where id = ?", gbp);
        long gInq = seedInquiry(gbp, 6, "2026-10-03", m("1756-L83E", "6000"));
        assertEquals("还没有设置 GBP 汇率，请联系管理员在系统管理中设置",
                fail(create(write(Map.of("inquiryIds", List.of(gInq))))).path("message").asText());
        // 卢布：录入汇率后可以用卢布报价，表头取 RUB 汇率
        long rub = customer("Moscow Automation", "Russia");
        jdbc.update("update customer set currency = 'RUB' where id = ?", rub);
        long rInq = seedInquiry(rub, 6, "2026-10-03", m("1756-L85E", "9000"));
        assertTrue(fail(create(write(Map.of("inquiryIds", List.of(rInq))))).path("message").asText().contains("RUB"));
        jdbc.update("insert into exchange_rate (tenant_id, currency_code, rate) values (0, 'RUB', 0.082500)");
        JsonNode rq = byInquiries(rInq);
        assertEquals("RUB", rq.path("currencyCode").asText());
        money("0.0825", rq.path("exchangeRate"));
    }

    // ---------------------------------------------------------------- 挑选型号报价

    @Test
    void pickItems_manyInquiries_search_pending_crossInquiry() throws Exception {
        long c = customer("Pacific Controls", "Australia");
        List<Long> ready = new ArrayList<>();
        for (int d = 1; d <= 8; d++) {
            ready.add(seedInquiry(c, 6, String.format("2026-09-%02d", d), m("6ES7-R" + d, "100" + d), m("3RT2015-" + d, "50")));
        }
        long sourcing = seedInquiry(c, 5, "2026-09-30", m("6ES7-S1", "300"), m("6ES7-PENDING", null));
        for (int d = 1; d <= 3; d++) {
            seedInquiry(c, 7, String.format("2026-09-%02d", 20 + d), m("ABB-Q" + d, "100"));
        }
        JsonNode customers = ok(call(get(QT + "/candidates/customers").param("keyword", "Pacific"), admin));
        assertEquals(12, customers.get(0).path("inquiryCount").asInt());

        JsonNode page1 = ok(call(json(post(QT + "/candidates/items"), "{\"customerId\":" + c + "}"), admin));
        assertEquals(12, page1.path("total").asInt());
        assertEquals(10, page1.path("records").size());
        assertEquals(inquiryCode(ready.get(7)), page1.path("records").get(0).path("inquiryCode").asText(), "可报价里最新的在最前");
        assertEquals(inquiryCode(sourcing), page1.path("records").get(8).path("inquiryCode").asText(), "询价中排在可报价之后");
        assertEquals(7, page1.path("records").get(9).path("status").asInt(), "已报价排最后");
        assertEquals(2, ok(call(json(post(QT + "/candidates/items"), "{\"customerId\":" + c + ",\"page\":2}"), admin)).path("records").size());

        JsonNode search = ok(call(json(post(QT + "/candidates/items"), "{\"customerId\":" + c + ",\"keyword\":\"6ES7\"}"), admin));
        for (JsonNode inq : search.path("records")) {
            for (JsonNode it : inq.path("items")) {
                assertTrue(it.path("model").asText().contains("6ES7"), "搜索只列出命中的型号");
            }
        }
        JsonNode pendingItem = null;
        for (JsonNode inq : search.path("records")) {
            for (JsonNode it : inq.path("items")) {
                if ("6ES7-PENDING".equals(it.path("model").asText())) {
                    pendingItem = it;
                }
            }
        }
        assertTrue(pendingItem.path("pickable").asBoolean(), "还在询价的型号也能选");
        assertTrue(pendingItem.path("pendingAsNoStock").asBoolean(), "标「未回价 · 按无货报」");
        List<Long> first = itemIds(ready.get(0));
        List<Long> second = itemIds(ready.get(1));
        JsonNode q = ok(create(write(Map.of("itemIds", List.of(first.get(0), first.get(1), second.get(0))))));
        assertEquals(3, q.path("items").size());
        assertEquals(List.of(inquiryCode(ready.get(0)), inquiryCode(ready.get(0)), inquiryCode(ready.get(1))),
                q.path("items").findValuesAsText("inquiryCode"));

        // 已在草稿中的型号仍可选，并提示草稿编号
        JsonNode again = ok(call(json(post(QT + "/candidates/items"), "{\"customerId\":" + c + ",\"keyword\":\"6ES7-R1\"}"), admin));
        assertEquals(q.path("quotationNo").asText(), again.path("records").get(0).path("items").get(0).path("draftQuotationNo").asText());
    }

    // ---------------------------------------------------------------- 文字报价与导出

    @Test
    void textQuote_andExportWithoutCost() throws Exception {
        long c = customer("Pacific Controls", "Australia");
        long inq = seedInquiry(c, 6, "2026-10-03", new M("1756-PB72", "Allen-Bradley", "电源", 1, "2640", 1, 2));
        JsonNode q = byInquiries(inq);
        long id = q.path("id").asLong();
        Map<String, Object> body = saveBody(q);
        line(body, 0).put("pricingMode", 3);
        line(body, 0).put("unitPrice", new BigDecimal("463.20"));
        ok(save(id, body));
        // 默认全新原装、按采购货期顺延：采购报 1-2天 → 2-3天
        assertEquals("1756-PB72 Allen-Bradley 1 $463.2 2-3 days original new 1 year warranty time",
                ok(call(get(QT + "/" + id + "/text"), admin)).path("text").asText());
        // 统一选 1-2周（码值 6）
        assertEquals("1756-PB72 Allen-Bradley 1 $463.2 1-2 weeks original new 1 year warranty time",
                ok(call(get(QT + "/" + id + "/text").param("leadTime", "6"), admin)).path("text").asText());
        fail(call(get(QT + "/" + id + "/text").param("leadTime", "99"), admin));
        fail(call(get(QT + "/" + id + "/text").param("condition", "99"), admin));
        // 采购回价的货期是 1-2天，报价单行的货期不受影响
        assertEquals(2, ok(call(get(QT + "/" + id), admin)).path("items").get(0).path("leadTime").asInt());

        MockHttpServletResponse xlsx = perform(get(QT + "/" + id + "/export").param("format", "xlsx"), admin);
        assertTrue(xlsx.getHeader("Content-Disposition").contains(q.path("quotationNo").asText()));
        StringBuilder all = new StringBuilder();
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(xlsx.getContentAsByteArray()))) {
            DataFormatter fmt = new DataFormatter();
            for (Row row : wb.getSheetAt(0)) {
                row.forEach(cell -> all.append(fmt.formatCellValue(cell)).append('|'));
            }
        }
        assertTrue(all.toString().contains("1756-PB72"));
        assertTrue(all.toString().contains("463.2"));
        assertFalse(all.toString().contains("2640"), "导出文件不含采购成本价");
        assertFalse(all.toString().contains("1688"), "导出文件不含采购渠道与店铺");

        Assumptions.assumeTrue(converter.available(), "本机未安装 LibreOffice");
        MockHttpServletResponse pdf = perform(get(QT + "/" + id + "/export").param("format", "pdf"), admin);
        assertEquals("application/pdf", pdf.getContentType());
        assertTrue(pdf.getContentAsByteArray().length <= 500 * 1024);

        // 改价后预览：同样内容第二次命中缓存
        line(body, 0).put("unitPrice", new BigDecimal("400.00"));
        String preview = write(Map.of("quotationId", id, "content", body));
        JsonNode p1 = ok(call(json(post(QT + "/preview"), preview), admin));
        assertTrue(p1.path("pages").get(0).asText().startsWith("data:image/jpeg;base64,"));
        long start = System.nanoTime();
        JsonNode p2 = ok(call(json(post(QT + "/preview"), preview), admin));
        assertEquals(p1.path("pages").get(0).asText(), p2.path("pages").get(0).asText());
        assertTrue((System.nanoTime() - start) / 1_000_000 < 1500, "同样内容不重复转换");
        money("463.20", ok(call(get(QT + "/" + id), admin)).path("items").get(0).path("unitPrice"));
    }

    // ---------------------------------------------------------------- 状态流转

    @Test
    void sendCopyLostWonVoid_pushInquiryStatuses() throws Exception {
        long c = customer("Pacific Controls", "Australia");
        long a = seedInquiry(c, 6, "2026-10-03", m("6ES7214-1AG40-0XB0", "2640"));
        long b = seedInquiry(c, 6, "2026-10-02", m("6ES7231-4HD32-0XB0", "880"));
        JsonNode q = byInquiries(a, b);
        long id = q.path("id").asLong();

        JsonNode sent = ok(call(json(post(QT + "/" + id + "/send"), "{\"channel\":3}"), admin));
        assertEquals(2, sent.path("status").asInt());
        assertEquals("PDF", sent.path("sendLogs").get(0).path("channelName").asText());
        assertEquals(7, inquiryStatus(a), "发送报价单推进询盘");
        assertEquals(7, inquiryStatus(b));
        assertTrue(fail(save(id, saveBody(q))).path("message").asText().contains("修改（出新版本）"), "已发送只读");
        ok(call(json(post(QT + "/" + id + "/send"), "{\"channel\":1}"), admin));
        assertEquals(2, ok(call(get(QT + "/" + id), admin)).path("sendLogs").size(), "发送记录可追加");

        // 改价重报
        JsonNode copy = ok(call(post(QT + "/" + id + "/copy"), admin));
        assertEquals(1, copy.path("status").asInt());
        assertEquals(q.path("quotationNo").asText(), copy.path("copiedFromNo").asText());
        Map<String, Object> body = saveBody(copy);
        line(body, 0).put("marginRate", new BigDecimal("8"));
        ok(save(copy.path("id").asLong(), body));
        money(sent.path("totalAmount").asText(), ok(call(get(QT + "/" + id), admin)).path("totalAmount"));

        // 未成交须选原因、选其他须说明
        assertEquals("请选择未成交原因", fail(call(json(post(QT + "/" + id + "/lost"), "{}"), admin)).path("message").asText());
        assertEquals("选择「其他」时请填写说明", fail(call(json(post(QT + "/" + id + "/lost"), "{\"reason\":\"OTHER\"}"), admin))
                .path("message").asText());
        assertEquals(2, ok(call(get(QT + "/" + id), admin)).path("status").asInt(), "状态不变");

        // 不能手动标成交：成交由销售订单推进（见 sales 模块的契约测试）
        assertTrue(perform(post(QT + "/" + id + "/won"), admin).getStatus() >= 400, "没有手动标成交的接口");
        assertEquals(2, ok(call(get(QT + "/" + id), admin)).path("status").asInt());
        assertEquals(2, ok(call(get(QT + "/by-inquiry/" + a), admin)).size(), "询盘详情看到两张报价单");

        // 唯一一张已发送的报价单未成交 → 询盘未成交，不能再报价
        long lostInq = seedInquiry(c, 6, "2026-10-01", m("1756-L83E", "6000"));
        long lostId = byInquiries(lostInq).path("id").asLong();
        ok(call(json(post(QT + "/" + lostId + "/send"), "{\"channel\":2}"), admin));
        String reason = jdbc.queryForObject("select item_code from dict_item where dict_type = 'quotation_lost_reason' and item_code <> 'OTHER' "
                + "order by sort_order limit 1", String.class);
        JsonNode lost = ok(call(json(post(QT + "/" + lostId + "/lost"), "{\"reason\":\"" + reason + "\"}"), admin));
        assertEquals(4, lost.path("status").asInt());
        assertFalse(lost.path("lostReasonName").asText().isEmpty());
        assertEquals(9, inquiryStatus(lostInq));

        long voidInq = seedInquiry(c, 6, "2026-09-30", m("1756-L85E", "9000"));
        long voidId = byInquiries(voidInq).path("id").asLong();
        assertTrue(fail(call(post(QT + "/" + voidId + "/void"), admin)).path("message").asText().contains("先标为已发送"));
        ok(call(json(post(QT + "/" + voidId + "/send"), "{\"channel\":4}"), admin));
        ok(call(post(QT + "/" + voidId + "/void"), admin));
        assertEquals(6, inquiryStatus(voidInq), "作废视为没报过：型号都有价格，回到可报价");
        long again = byInquiries(voidInq).path("id").asLong();
        assertTrue(again != voidId, "作废后可以再报一张");
        ok(call(json(post(QT + "/" + again + "/send"), "{\"channel\":4}"), admin));
        assertEquals(7, inquiryStatus(voidInq));

        // 作废时还有型号在询价 → 回到询价中
        long pendingInq = seedInquiry(c, 5, "2026-09-29", m("1756-IB16", "800"), m("1756-OB16", null));
        long pendingId = byInquiries(pendingInq).path("id").asLong();
        ok(call(json(post(QT + "/" + pendingId + "/send"), "{\"channel\":4}"), admin));
        assertEquals(7, inquiryStatus(pendingInq));
        ok(call(post(QT + "/" + pendingId + "/void"), admin));
        assertEquals(5, inquiryStatus(pendingInq));

        // 一张作废、一张未成交 → 未成交优先
        long mixInq = seedInquiry(c, 6, "2026-09-28", m("1756-IF8", "1500"));
        long mixA = byInquiries(mixInq).path("id").asLong();
        long mixB = byInquiries(mixInq).path("id").asLong();
        ok(call(json(post(QT + "/" + mixA + "/send"), "{\"channel\":4}"), admin));
        ok(call(post(QT + "/" + mixA + "/void"), admin));
        assertEquals(6, inquiryStatus(mixInq), "作废加草稿：回到可报价");
        ok(call(json(post(QT + "/" + mixB + "/send"), "{\"channel\":4}"), admin));
        ok(call(json(post(QT + "/" + mixB + "/lost"), "{\"reason\":\"" + reason + "\"}"), admin));
        assertEquals(9, inquiryStatus(mixInq));
        assertTrue(fail(create(write(Map.of("inquiryIds", List.of(mixInq))))).path("message").asText().contains("当前状态不能报价"));

        // 成交由销售订单推进；这里直接置为部分成交，验证本月成交统计把部分成交算在内
        jdbc.update("update quotation set status = 6, closed_at = NOW() where id = ?", id);
        JsonNode stats = ok(call(get(QT + "/stats"), admin));
        assertEquals(1, stats.path("draftCount").asInt(), "复制出的草稿");
        assertEquals(1, stats.path("monthWonCount").asInt());
        money(ok(call(get(QT + "/" + id), admin)).path("totalAmountCny").asText(), stats.path("monthWonAmountCny"));

        // 草稿可删除（软删除）
        ok(call(delete(QT + "/" + copy.path("id").asLong()), admin));
        assertEquals(1, ok(call(get(QT + "/by-inquiry/" + a), admin)).size());
        assertEquals(1, jdbc.queryForObject("select count(*) from quotation where id = ? and deleted_at is not null", Integer.class,
                copy.path("id").asLong()));
    }

    @Test
    void reviseSendAbandon_versionsKept_editingDoesNotAffectInquiry() throws Exception {
        long c = customer("Pacific Controls", "Australia");
        long a = seedInquiry(c, 6, "2026-10-03", m("6ES7214-1AG40-0XB0", "2640"), m("6ES7231-4HD32-0XB0", "1680"),
                m("6ES7972-0BA42-0XA0", "200"));
        JsonNode q = byInquiries(a);
        long id = q.path("id").asLong();
        assertEquals("草稿报价单可以直接修改", fail(call(post(QT + "/" + id + "/revise"), admin)).path("message").asText());
        JsonNode rev1 = ok(call(json(post(QT + "/" + id + "/send"), "{\"channel\":3}"), admin));
        assertEquals(1, rev1.path("versions").size(), "发送时保存 Rev.1");

        // 出新版本：编号不变、内容复制、可编辑；第 1 行数量改为 3，删掉第 3 行
        JsonNode rev = ok(call(post(QT + "/" + id + "/revise"), admin));
        assertEquals(2, rev.path("versionNo").asInt());
        assertEquals(2, rev.path("editingVersionNo").asInt());
        assertEquals(q.path("quotationNo").asText(), rev.path("quotationNo").asText());
        assertTrue(rev.path("editable").asBoolean());
        assertEquals(3, rev.path("items").size());
        assertTrue(fail(call(post(QT + "/" + id + "/revise"), admin)).path("message").asText().contains("已有修改中的 Rev.2"));
        Map<String, Object> body = saveBody(rev);
        line(body, 0).put("quantity", 3);
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> lines = (List<Map<String, Object>>) body.get("items");
        lines.remove(2);
        Map<String, Object> eur = new LinkedHashMap<>(body);
        eur.put("currencyCode", "EUR");
        assertTrue(fail(save(id, eur)).path("message").asText().contains("新版本不能改币种"));
        JsonNode saved = ok(save(id, body));
        assertEquals(2, saved.path("items").size());

        // 编辑中：当前版本、询盘状态与列表都还按 Rev.1
        JsonNode current = ok(call(get(QT + "/" + id).param("version", "1"), admin));
        assertEquals(3, current.path("items").size());
        assertFalse(current.path("editable").asBoolean());
        assertEquals(7, inquiryStatus(a));
        JsonNode row = ok(call(json(post(QT + "/page"), "{}"), admin)).path("records").get(0);
        assertEquals(3, row.path("itemCount").asInt());
        assertEquals(2, row.path("editingVersionNo").asInt());
        money(rev1.path("totalAmount").asText(), row.path("totalAmount"));

        // 发送 Rev.2：成为当前版本
        JsonNode sent = ok(call(json(post(QT + "/" + id + "/send"), "{\"channel\":3}"), admin));
        assertEquals(2, sent.path("currentVersionNo").asInt());
        assertTrue(sent.path("editingVersionNo").isNull() || sent.path("editingVersionNo").isMissingNode());
        assertEquals(2, sent.path("items").size());
        assertEquals(2, sent.path("versions").size());
        assertEquals(2, sent.path("sendLogs").get(1).path("versionNo").asInt());
        money(saved.path("totalAmount").asText(), sent.path("totalAmount"));
        assertEquals(2, ok(call(json(post(QT + "/page"), "{}"), admin)).path("records").get(0).path("itemCount").asInt());
        assertEquals(3, ok(call(get(QT + "/" + id).param("version", "1"), admin)).path("items").size(), "Rev.1 只读可查");
        assertEquals(7, inquiryStatus(a));

        // 放弃：回到 Rev.2；再出新版本时版本号不重复
        ok(call(post(QT + "/" + id + "/revise"), admin));
        JsonNode abandoned = ok(call(post(QT + "/" + id + "/abandon"), admin));
        assertEquals(2, abandoned.path("versionNo").asInt());
        assertEquals(2, abandoned.path("versions").size());
        assertEquals(4, ok(call(post(QT + "/" + id + "/revise"), admin)).path("versionNo").asInt());

        // 修改中的报价单标为未成交时一并放弃新版本
        String reason = jdbc.queryForObject("select item_code from dict_item where dict_type = 'quotation_lost_reason' and item_code <> 'OTHER' "
                + "order by sort_order limit 1", String.class);
        JsonNode lost = ok(call(json(post(QT + "/" + id + "/lost"), "{\"reason\":\"" + reason + "\"}"), admin));
        assertEquals(4, lost.path("status").asInt());
        assertTrue(lost.path("editingVersionNo").isNull() || lost.path("editingVersionNo").isMissingNode());
        assertEquals(2, lost.path("items").size());
    }

    @Test
    void pricedDiscontinuedLine_replacementShownInTextAndExport_clearable() throws Exception {
        long c = customer("Replacement Co", "Kenya");
        long inq = seedInquiry(c, 6, "2026-10-05", m("6ES7315-2AH14-0AB0", "9800"), m("6ES7214-1AG40-0XB0", "2640"));
        jdbc.update("update inquiry_item set lifecycle = 2, replacement_model = '6ES7315-2EH14-0AB0' where customer_inquiry_id = ? and line_no = 1", inq);
        JsonNode q = byInquiries(inq);
        JsonNode first = q.path("items").get(0);
        assertFalse(first.path("noStockLine").asBoolean(), "有回价，不是无货行");
        assertEquals("6ES7315-2EH14-0AB0", first.path("replacementModel").asText(), "停产替代型号带到有价格的行");
        assertEquals("", q.path("items").get(1).path("replacementModel").asText());
        long id = q.path("id").asLong();
        Map<String, Object> body = saveBody(q);
        line(body, 0).put("pricingMode", 3);
        line(body, 0).put("unitPrice", new BigDecimal("1420.00"));
        line(body, 1).put("pricingMode", 3);
        line(body, 1).put("unitPrice", new BigDecimal("286.00"));
        ok(save(id, body));
        String text = ok(call(get(QT + "/" + id + "/text"), admin)).path("text").asText();
        String[] lines = text.split("\n");
        String l1 = java.util.Arrays.stream(lines).filter(x -> x.startsWith("6ES7315-2AH14-0AB0")).findFirst().orElse("");
        assertTrue(l1.endsWith(" (discontinued, replaced by 6ES7315-2EH14-0AB0)"), text);
        assertTrue(l1.contains("1420"), l1);
        assertFalse(java.util.Arrays.stream(lines).filter(x -> x.startsWith("6ES7214")).findFirst().orElse("").contains("discontinued"));

        MockHttpServletResponse xlsx = perform(get(QT + "/" + id + "/export").param("format", "xlsx"), admin);
        StringBuilder all = new StringBuilder();
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(xlsx.getContentAsByteArray()))) {
            DataFormatter fmt = new DataFormatter();
            for (Row row : wb.getSheetAt(0)) {
                row.forEach(cell -> all.append(fmt.formatCellValue(cell)).append('|'));
            }
        }
        assertTrue(all.toString().contains("Discontinued, replaced by 6ES7315-2EH14-0AB0"), all.toString());

        // 清空替代型号后不再提示
        line(body, 0).put("replacementModel", "");
        assertEquals("", ok(save(id, body)).path("items").get(0).path("replacementModel").asText());
        assertFalse(ok(call(get(QT + "/" + id + "/text"), admin)).path("text").asText().contains("discontinued"));
    }

    @Test
    void noStockLine_byInquiry_replacement_textExport_sendable_notInPi() throws Exception {
        long c = customer("Pacific Controls", "Australia");
        long inq = seedInquiry(c, 6, "2026-10-03", m("6ES7214-1AG40-0XB0", "2640"), m("6ES7313-6CE01-0AB0", "NOSTOCK"));
        jdbc.update("update inquiry_item set lifecycle = 2, replacement_model = '6ES7313-6CG04-0AB0' where customer_inquiry_id = ? and line_no = 2", inq);
        JsonNode q = byInquiries(inq);
        assertEquals(2, q.path("items").size(), "按询盘报价时无货型号一起带入");
        JsonNode noStock = q.path("items").get(1);
        assertTrue(noStock.path("noStockLine").asBoolean());
        assertEquals("6ES7313-6CG04-0AB0", noStock.path("replacementModel").asText());
        money(q.path("items").get(0).path("amount").asText(), q.path("itemAmount"));
        long id = q.path("id").asLong();
        Map<String, Object> body = saveBody(q);
        line(body, 0).put("pricingMode", 3);
        line(body, 0).put("unitPrice", new BigDecimal("463.20"));
        ok(save(id, body));
        String text = ok(call(get(QT + "/" + id + "/text"), admin)).path("text").asText();
        assertTrue(text.endsWith("6ES7313-6CE01-0AB0 Siemens 1 no stock, discontinued, replacement: 6ES7313-6CG04-0AB0"), text);

        MockHttpServletResponse xlsx = perform(get(QT + "/" + id + "/export").param("format", "xlsx"), admin);
        StringBuilder all = new StringBuilder();
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(xlsx.getContentAsByteArray()))) {
            wb.getCreationHelper().createFormulaEvaluator().evaluateAll();
            DataFormatter fmt = new DataFormatter();
            for (Row row : wb.getSheetAt(0)) {
                row.forEach(cell -> all.append(fmt.formatCellValue(cell, wb.getCreationHelper().createFormulaEvaluator())).append('|'));
            }
        }
        assertTrue(all.toString().contains("No stock"), all.toString());
        assertTrue(all.toString().contains("Discontinued, replacement: 6ES7313-6CG04-0AB0"));
        assertFalse(all.toString().contains("#VALUE"), "无货行的行内公式已清空");

        ok(call(json(post(QT + "/" + id + "/send"), "{\"channel\":1}"), admin));
        JsonNode candidate = ok(call(get("/api/v1/sales/pis/candidates/quotations/" + id), admin));
        assertEquals(1, candidate.path("items").size(), "无货行不能开 PI");

        // 填了售价就按正常报价，清空售价回到无货行
        long inq2 = seedInquiry(c, 6, "2026-10-04", m("6ES7-ALL-NOSTOCK", "NOSTOCK"));
        JsonNode allNoStock = byInquiries(inq2);
        long allId = allNoStock.path("id").asLong();
        assertEquals(1, allNoStock.path("items").get(0).path("noStockReason").asInt(), "没有替代型号默认「暂时缺货」");
        Map<String, Object> priced = saveBody(allNoStock);
        line(priced, 0).put("unitPrice", new BigDecimal("120.00"));
        JsonNode after = ok(save(allId, priced));
        assertFalse(after.path("items").get(0).path("noStockLine").asBoolean());
        money("120.00", after.path("itemAmount"));
        line(priced, 0).put("unitPrice", BigDecimal.ZERO);
        assertTrue(ok(save(allId, priced)).path("items").get(0).path("noStockLine").asBoolean());

        // 整单都是无货也能发送，合计为 0
        JsonNode sentAll = ok(call(json(post(QT + "/" + allId + "/send"), "{\"channel\":1}"), admin));
        assertEquals(2, sentAll.path("status").asInt());
        money("0.00", sentAll.path("totalAmount"));
    }

    @Test
    void noStockReason_pendingPickedAsNoStock_reasonsRenderedAndValidated() throws Exception {
        long c = customer("Andes Industrial", "Chile");
        long inq = seedInquiry(c, 5, "2026-11-01", m("1756-L61", "3850"), m("6ES7315-2AG10-0AB0", null), m("1769-L33ER", "NOSTOCK"),
                m("6AV2124-0GC01-0AX0", "NOSTOCK"));
        jdbc.update("update inquiry_item set lifecycle = 2, replacement_model = '6AV2124-0GC01-0AX1' where customer_inquiry_id = ? and line_no = 4", inq);
        List<Long> ids = itemIds(inq);
        // 按询盘报价只带入已回价的，还在询价的提示数量
        JsonNode auto = byInquiries(inq);
        assertEquals(3, auto.path("items").size());
        assertEquals(1, auto.path("pendingItemCount").asInt());

        // 手动勾选还在询价的型号：带入为无货行，原因默认「暂时缺货」，不计入合计；询价任务不受影响
        JsonNode q = ok(create(write(Map.of("itemIds", ids))));
        assertEquals(4, q.path("items").size());
        JsonNode pending = q.path("items").get(1);
        assertTrue(pending.path("noStockLine").asBoolean());
        assertTrue(pending.path("pendingAsNoStock").asBoolean());
        assertEquals(1, pending.path("noStockReason").asInt());
        assertEquals(3, q.path("items").get(3).path("noStockReason").asInt(), "停产有替代型号默认原因 3");
        money(q.path("items").get(0).path("amount").asText(), q.path("itemAmount"));
        assertEquals(1, jdbc.queryForObject("select quote_status from inquiry_item where id = ?", Integer.class, ids.get(1)));

        long id = q.path("id").asLong();
        Map<String, Object> body = saveBody(q);
        line(body, 0).put("pricingMode", 3);
        line(body, 0).put("unitPrice", new BigDecimal("612.00"));
        // 停产有替代型号必须填替代型号；其他必须填英文说明
        line(body, 1).put("noStockReason", 3);
        line(body, 1).put("replacementModel", "");
        assertTrue(fail(save(id, body)).path("message").asText().contains("请填写替代型号"));
        line(body, 1).put("noStockReason", 4);
        line(body, 1).put("noStockNote", "");
        assertTrue(fail(save(id, body)).path("message").asText().contains("请填写给客户看的英文说明"));
        line(body, 1).put("noStockNote", "十二周交期");
        assertTrue(fail(save(id, body)).path("message").asText().contains("请用英文填写"));
        line(body, 1).put("noStockNote", "Lead time 12 weeks, please confirm");
        line(body, 2).put("noStockReason", 2);
        line(body, 3).put("noStockReason", 9);
        assertTrue(fail(save(id, body)).path("message").asText().contains("无货原因不存在"));
        line(body, 3).put("noStockReason", 3);
        JsonNode saved = ok(save(id, body));
        assertEquals("Lead time 12 weeks, please confirm", saved.path("items").get(1).path("noStockNote").asText());

        String text = ok(call(get(QT + "/" + id + "/text"), admin)).path("text").asText();
        assertTrue(text.contains("6ES7315-2AG10-0AB0 Siemens 1 lead time 12 weeks, please confirm"), text);
        assertTrue(text.contains("1769-L33ER Siemens 1 discontinued"), text);
        assertTrue(text.contains("6AV2124-0GC01-0AX0 Siemens 1 no stock, discontinued, replacement: 6AV2124-0GC01-0AX1"), text);

        MockHttpServletResponse xlsx = perform(get(QT + "/" + id + "/export").param("format", "xlsx"), admin);
        StringBuilder all = new StringBuilder();
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(xlsx.getContentAsByteArray()))) {
            DataFormatter fmt = new DataFormatter();
            for (Row row : wb.getSheetAt(0)) {
                row.forEach(cell -> all.append(fmt.formatCellValue(cell)).append('|'));
            }
        }
        assertTrue(all.toString().contains("|Lead time 12 weeks, please confirm|"), all.toString());
        assertTrue(all.toString().contains("|Discontinued|"), all.toString());
        assertTrue(all.toString().contains("Discontinued, replacement: 6AV2124-0GC01-0AX1"), all.toString());

        // 新版本保留原因与「按无货报」标记
        ok(call(json(post(QT + "/" + id + "/send"), "{\"channel\":1}"), admin));
        JsonNode rev = ok(call(post(QT + "/" + id + "/revise"), admin));
        assertEquals(4, rev.path("items").get(1).path("noStockReason").asInt());
        assertTrue(rev.path("items").get(1).path("pendingAsNoStock").asBoolean());
    }

    @Test
    void brandsInCustomerDocumentsUseEnglishName() throws Exception {
        jdbc.update("delete from product_brand_alias where alias_key = '烛龙测试品牌'");
        jdbc.update("delete from product_brand where tenant_id = 0 and brand_name = 'Zhul Test Brand'");
        jdbc.update("insert into product_brand (tenant_id, brand_name) values (0, 'Zhul Test Brand')");
        long brand = jdbc.queryForObject("select id from product_brand where tenant_id = 0 and brand_name = 'Zhul Test Brand'", Long.class);
        jdbc.update("insert into product_brand_alias (tenant_id, brand_id, alias, alias_key) values (0, ?, '烛龙测试品牌', '烛龙测试品牌')", brand);
        try {
            long c = customer("Pacific Controls", "Australia");
            long inq = seedInquiry(c, 6, "2026-10-03", new M("ZT-001", "烛龙测试品牌", "PLC", 2, "1000", 1, 1),
                    new M("UN-001", "没收录的牌子", "PLC", 1, "500", 1, 1));
            JsonNode q = byInquiries(inq);
            assertEquals("烛龙测试品牌", q.path("items").get(0).path("brand").asText(), "系统内仍显示原文");
            String text = ok(call(get(QT + "/" + q.path("id").asLong() + "/text"), admin)).path("text").asText();
            assertTrue(text.contains("ZT-001 Zhul Test Brand 2 "), text);
            assertTrue(text.contains("UN-001 没收录的牌子 1 "), "匹配不到品牌主数据时保留原文");
        } finally {
            jdbc.update("delete from product_brand_alias where brand_id = ?", brand);
            jdbc.update("delete from product_brand where id = ?", brand);
        }
    }

    @Test
    void priceHistory_orderFirst_sameCustomer_andStrategyTiers() throws Exception {
        long c = customer("ACROBOT", "India");
        long old = seedInquiry(c, 6, "2026-09-01", m("6ES7214-1AG40-0XB0", "2640"), m("6ES7231-4HD32-0XB0", "1680"));
        JsonNode first = byInquiries(old);
        Map<String, Object> body = saveBody(first);
        line(body, 0).put("pricingMode", 3);
        line(body, 0).put("unitPrice", new BigDecimal("463.20"));
        line(body, 1).put("pricingMode", 3);
        line(body, 1).put("unitPrice", new BigDecimal("267.00"));
        ok(save(first.path("id").asLong(), body));
        ok(call(json(post(QT + "/" + first.path("id").asLong() + "/send"), "{\"channel\":1}"), admin));
        jdbc.update("delete from sales_order_item where tenant_id = 0");
        jdbc.update("delete from sales_order where tenant_id = 0");
        jdbc.update("insert into sales_order (tenant_id, so_no, source, sales_date, customer_id, owner_id, currency_code, status) "
                + "values (0, 'SO20260912001', 2, '2026-09-12', ?, ?, 'USD', 1)", c, ADMIN_USER);
        long so = jdbc.queryForObject("select id from sales_order where so_no = 'SO20260912001'", Long.class);
        jdbc.update("insert into sales_order_item (tenant_id, so_id, line_no, model, quantity, unit_price) values (0, ?, 1, '6ES7214-1AG40-0XB0', 1, 440.00)", so);
        try {
            long now = seedInquiry(c, 6, "2026-10-08", m("6ES7214-1AG40-0XB0", "2640"), m("6es7231 4hd32 0xb0", "1680"), m("1756-PB72", "3100"));
            long id = byInquiries(now).path("id").asLong();
            JsonNode history = ok(call(get(QT + "/" + id + "/price-history"), admin));
            assertEquals(2, history.size(), "没有历史价的型号不返回");
            assertEquals("ORDER", history.get(0).path("kind").asText(), "成交价优先");
            assertEquals("SO20260912001", history.get(0).path("docNo").asText());
            money("440.00", history.get(0).path("unitPrice"));
            assertEquals("QUOTATION", history.get(1).path("kind").asText(), "型号写法不同也能按归一化型号匹配");
            assertEquals(first.path("quotationNo").asText(), history.get(1).path("docNo").asText());
        } finally {
            jdbc.update("delete from sales_order_item where tenant_id = 0");
            jdbc.update("delete from sales_order where tenant_id = 0");
        }

        JsonNode tiers = ok(call(get(QT + "/strategy-tiers"), admin));
        assertEquals(3, tiers.size());
        money("35", tiers.get(0).path("marginRate"));
        assertTrue(tiers.get(2).path("maxCost").isNull() || tiers.get(2).path("maxCost").isMissingNode());
        assertEquals("最后一档不设上限", fail(call(json(put(QT + "/strategy-tiers"),
                "{\"tiers\":[{\"maxCost\":500,\"marginRate\":30}]}"), admin)).path("message").asText());
        assertEquals("各档的采购成本价上限需要大于 0 且逐档递增", fail(call(json(put(QT + "/strategy-tiers"),
                "{\"tiers\":[{\"maxCost\":500,\"marginRate\":30},{\"maxCost\":200,\"marginRate\":20},{\"marginRate\":10}]}"), admin))
                .path("message").asText());
        try {
            JsonNode saved = ok(call(json(put(QT + "/strategy-tiers"), "{\"tiers\":[{\"maxCost\":500,\"marginRate\":30},{\"marginRate\":15}]}"), admin));
            assertEquals(2, saved.size());
            assertEquals(2, ok(call(get(QT + "/strategy-tiers"), admin)).size());
        } finally {
            jdbc.update("delete from sys_config where tenant_id <> 0 and config_key = 'quotation.strategy.cost-tiers'");
            jdbc.update("update sys_config set config_value = '[{\"maxCost\":300,\"marginRate\":35},{\"maxCost\":3000,\"marginRate\":20},{\"maxCost\":null,\"marginRate\":12}]' "
                    + "where tenant_id = 0 and config_key = 'quotation.strategy.cost-tiers'");
        }
    }

    @Test
    void bilingualDescriptions_confirmQuotationPiExport_andTranslation() throws Exception {
        // 解析确认：中英文两份描述都保存
        long c = customer("Pacific Controls", "Australia");
        long manual = ok(call(json(post(INQ), "{\"customerId\":" + c + ",\"source\":1,\"urgent\":false,\"rawContent\":\"rfq\"}"), admin))
                .path("id").asLong();
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("brand", "Siemens");
        row.put("category", "断路器");
        row.put("confirmedModel", "3VA2340-5JQ42-0AA0");
        row.put("quantity", 3);
        row.put("description", "西门子 3VA2 塑壳断路器，400A 4P");
        row.put("descriptionEn", "Siemens 3VA2 MCCB, 400A 4P");
        ok(call(json(post(INQ + "/" + manual + "/confirm"), write(Map.of("rows", List.of(row)))), admin));
        assertEquals("Siemens 3VA2 MCCB, 400A 4P", jdbc.queryForObject(
                "select description_en from inquiry_item where customer_inquiry_id = ?", String.class, manual));
        JsonNode inquiryItem = ok(call(get(INQ + "/" + manual), admin)).path("items").get(0);
        assertEquals("西门子 3VA2 塑壳断路器，400A 4P", inquiryItem.path("description").asText(), "系统内显示中文");

        // 报价单：两份都带入，页面中文，导出与文字报价英文
        long inq = seedInquiry(c, 6, "2026-10-03", m("6ES7214-1AG40-0XB0", "2640"), m("6ES7231-4HD32-0XB0", "1680"));
        jdbc.update("update inquiry_item set description = 'CPU 1214C 紧凑型', description_en = 'CPU 1214C compact' where customer_inquiry_id = ? and line_no = 1", inq);
        jdbc.update("update inquiry_item set description = '模拟量输入模块', description_en = '' where customer_inquiry_id = ? and line_no = 2", inq);
        JsonNode q = byInquiries(inq);
        assertEquals("CPU 1214C 紧凑型", q.path("items").get(0).path("description").asText());
        assertEquals("CPU 1214C compact", q.path("items").get(0).path("descriptionEn").asText());
        long id = q.path("id").asLong();
        Map<String, Object> body = saveBody(q);
        line(body, 0).put("descriptionEn", "S7-1200 CPU 1214C, 24VDC");
        line(body, 1).put("descriptionEn", "");
        for (int n = 0; n < 2; n++) {
            line(body, n).put("pricingMode", 3);
            line(body, n).put("unitPrice", new BigDecimal("100.00"));
        }
        JsonNode saved = ok(save(id, body));
        assertEquals("S7-1200 CPU 1214C, 24VDC", saved.path("items").get(0).path("descriptionEn").asText());
        assertEquals("CPU 1214C 紧凑型", saved.path("items").get(0).path("description").asText(), "中文描述不变");

        MockHttpServletResponse xlsx = perform(get(QT + "/" + id + "/export").param("format", "xlsx"), admin);
        StringBuilder all = new StringBuilder();
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(xlsx.getContentAsByteArray()))) {
            DataFormatter fmt = new DataFormatter();
            for (Row r : wb.getSheetAt(0)) {
                r.forEach(cell -> all.append(fmt.formatCellValue(cell)).append('|'));
            }
        }
        assertTrue(all.toString().contains("S7-1200 CPU 1214C, 24VDC"), "导出用英文描述");
        assertFalse(all.toString().contains("CPU 1214C 紧凑型"));
        assertTrue(all.toString().contains("模拟量输入模块"), "没有英文描述时退回中文");

        // 生成英文描述：提交任务 → 回调 → 询盘型号补英文（只补空的），结果按调用方的 key 返回
        long inquiryItem2 = jdbc.queryForObject("select id from inquiry_item where customer_inquiry_id = ? and line_no = 2", Long.class, inq);
        long lineId = q.path("items").get(1).path("id").asLong();
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("key", String.valueOf(lineId));
        item.put("text", "模拟量输入模块");
        item.put("inquiryItemId", inquiryItem2);
        long task = ok(call(json(post("/api/v1/translations/item-descriptions"), write(Map.of("items", List.of(item)))), admin))
                .path("taskId").asLong();
        com.zhul.erp.modules.aitask.dto.AiTaskCallbackRequest cb = new com.zhul.erp.modules.aitask.dto.AiTaskCallbackRequest();
        cb.setStatus("success");
        cb.setOutput(Map.of("items", List.of(
                Map.of("key", inquiryItem2 + "#" + lineId, "text", "Wrong, no check code"),
                Map.of("key", com.zhul.erp.modules.aitask.support.AiTaskKeys.sign(inquiryItem2 + "#" + lineId), "text", "Analog input module"))));
        aiTaskService.handleCallback(task, cb);
        JsonNode result = ok(call(get("/api/v1/translations/item-descriptions/" + task), admin));
        assertEquals(3, result.path("status").asInt());
        assertEquals(1, result.path("results").size(), "没有校验码的 key 丢弃（audit AI-011）");
        assertEquals(String.valueOf(lineId), result.path("results").get(0).path("key").asText());
        assertEquals("Analog input module", result.path("results").get(0).path("text").asText());
        assertEquals("Analog input module", jdbc.queryForObject("select description_en from inquiry_item where id = ?", String.class, inquiryItem2));
        fail(call(get("/api/v1/translations/item-descriptions/" + task), token("it_lin")));
    }

    @Test
    void listSortsByItemCountQuantityAndTotal_unknownFieldFallsBack() throws Exception {
        long c = customer("Pacific Controls", "Australia");
        long small = byInquiries(seedInquiry(c, 6, "2026-10-03", new M("A-1", "Siemens", "PLC", 9, "100", 1, 1))).path("id").asLong();
        long big = byInquiries(seedInquiry(c, 6, "2026-10-04", m("B-1", "5000"), m("B-2", "5000"))).path("id").asLong();
        java.util.function.Function<String, List<Long>> ids = body -> {
            try {
                List<Long> list = new ArrayList<>();
                ok(call(json(post(QT + "/page"), body), admin)).path("records").forEach(r -> list.add(r.path("id").asLong()));
                return list;
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        };
        assertEquals(List.of(small, big), ids.apply("{\"sortField\":\"itemCount\",\"sortOrder\":\"ascend\"}"));
        assertEquals(List.of(small, big), ids.apply("{\"sortField\":\"totalQuantity\",\"sortOrder\":\"descend\"}"), "9 件多于 2 件");
        assertEquals(List.of(big, small), ids.apply("{\"sortField\":\"totalAmount\",\"sortOrder\":\"descend\"}"));
        assertEquals(List.of(big, small), ids.apply("{\"sortField\":\"id; drop table quotation\",\"sortOrder\":\"ascend\"}"), "不认识的字段按更新时间倒序");
    }

    @Test
    void listShowsFirstModelBrandsCategories_andModelsPage() throws Exception {
        long c = customer("Pacific Controls", "Australia");
        long id = byInquiries(seedInquiry(c, 6, "2026-10-03",
                new M("6ES7214-1AG40-0XB0", "西门子", "PLC", 2, "100", 1, 1),
                new M("6ES7313-6CE01-0AB0", "西门子", "PLC", 1, "100", 1, 1),
                new M("E3Z-D61", "欧姆龙", "传感器", 3, "100", 1, 1))).path("id").asLong();
        JsonNode row = ok(call(json(post(QT + "/page"), "{}"), admin)).path("records").get(0);
        assertEquals(id, row.path("id").asLong());
        assertEquals("6ES7214-1AG40-0XB0", row.path("firstModel").asText());
        assertEquals(3, row.path("itemCount").asInt());
        assertEquals(List.of("西门子", "欧姆龙"), texts(row.path("brands")), "去重，型号多的在前");
        assertEquals(List.of("PLC", "传感器"), texts(row.path("categories")));

        JsonNode page = ok(call(get(QT + "/" + id + "/models").param("page", "2").param("pageSize", "2"), admin));
        assertEquals(3, page.path("total").asInt());
        assertEquals("E3Z-D61", page.path("records").get(0).path("model").asText());
        assertEquals("USD", page.path("records").get(0).path("currencyCode").asText());

        // 没有明细的报价单（只剩费用）：型号、品牌、品类为空
        jdbc.update("update quotation_item set deleted_at = now() where quotation_id = ?", id);
        JsonNode empty = ok(call(json(post(QT + "/page"), "{}"), admin)).path("records").get(0);
        assertTrue(empty.path("firstModel").isNull() || empty.path("firstModel").isMissingNode());
        assertEquals(0, empty.path("brands").size());
    }

    private static List<String> texts(JsonNode arr) {
        List<String> out = new ArrayList<>();
        arr.forEach(n -> out.add(n.asText()));
        return out;
    }

    // ---------------------------------------------------------------- 型号级锁定（真实询价录入）

    @Test
    void partiallyQuotedInquiry_onlyQuotedItemsLocked() throws Exception {
        long c = customer("Pacific Controls", "Australia");
        long inq = ok(call(json(post(INQ), "{\"customerId\":" + c + ",\"source\":1,\"urgent\":false,\"rawContent\":\"rfq\"}"), admin))
                .path("id").asLong();
        List<Map<String, Object>> rows = new ArrayList<>();
        for (String model : List.of("HG-SN202BJ", "HG-KN43J-S100")) {
            rows.add(Map.of("brand", "Mitsubishi", "category", "伺服电机", "confirmedModel", model, "quantity", 1));
        }
        ok(call(json(post(INQ + "/" + inq + "/confirm"), write(Map.of("rows", rows))), admin));
        long task = jdbc.queryForObject("select id from sourcing_task where customer_inquiry_id = ?", Long.class, inq);
        ok(call(json(post(BOARD + "/assign"), "{\"taskIds\":[" + task + "],\"assigneeId\":" + BUYER_LIN + "}"), admin));
        List<Long> items = itemIds(inq);
        String lin = token("it_lin");
        ok(call(json(put(MY + "/" + task + "/quotes"), quotesBody(items.get(0), "2640")), lin));
        assertEquals(5, inquiryStatus(inq), "还有型号在询价");

        long id = byInquiries(inq).path("id").asLong();
        ok(call(json(post(QT + "/" + id + "/send"), "{\"channel\":1}"), admin));
        assertEquals(7, inquiryStatus(inq), "只报了部分型号也进入已报价");
        JsonNode inquiryItems = ok(call(get(INQ + "/" + inq), admin)).path("items");
        int quotedCount = 0;
        for (JsonNode it : inquiryItems) {
            quotedCount += it.path("quoted").asBoolean() ? 1 : 0;
        }
        assertEquals(1, quotedCount, "询盘详情里已报出的型号有标记");

        assertEquals("HG-SN202BJ 已报给客户，回价不能再修改",
                call(json(put(MY + "/" + task + "/quotes"), quotesBody(items.get(0), "2500")), lin).path("message").asText());
        ok(call(json(put(MY + "/" + task + "/quotes"), quotesBody(items.get(1), "1800")), lin));
        JsonNode detail = ok(call(get(MY + "/" + task), lin));
        assertTrue(detail.path("task").path("editable").asBoolean());
        assertTrue(detail.path("items").get(0).path("locked").asBoolean());
        assertFalse(detail.path("items").get(1).path("locked").asBoolean());
    }

    @Test
    void remainingModelsQuotedAsNoStock_completeTask_voidReopens() throws Exception {
        // BUS-031：采购报了一部分，剩下的业务员直接按无货报给客户 → 任务完结；报价单作废后剩下的回到待询价，任务回到询价中
        long c = customer("Pacific Controls", "Australia");
        long inq = ok(call(json(post(INQ), "{\"customerId\":" + c + ",\"source\":1,\"urgent\":false,\"rawContent\":\"rfq\"}"), admin))
                .path("id").asLong();
        List<Map<String, Object>> rows = new ArrayList<>();
        for (String model : List.of("HG-SN202BJ", "HG-KN43J-S100", "HG-KN73J-S100")) {
            rows.add(Map.of("brand", "Mitsubishi", "category", "伺服电机", "confirmedModel", model, "quantity", 1));
        }
        ok(call(json(post(INQ + "/" + inq + "/confirm"), write(Map.of("rows", rows))), admin));
        long task = jdbc.queryForObject("select id from sourcing_task where customer_inquiry_id = ?", Long.class, inq);
        ok(call(json(post(BOARD + "/assign"), "{\"taskIds\":[" + task + "],\"assigneeId\":" + BUYER_LIN + "}"), admin));
        List<Long> items = itemIds(inq);
        String lin = token("it_lin");
        ok(call(json(put(MY + "/" + task + "/quotes"), quotesBody(items.get(0), "2640")), lin));
        assertEquals(2, taskStatus(task), "还有两个型号待询价");

        // 业务员把三个型号都报出：没价格的两个带入为无货行
        JsonNode q = ok(create(write(Map.of("itemIds", items))));
        long id = q.path("id").asLong();
        assertEquals(2, taskStatus(task), "草稿不算报出");
        ok(call(json(post(QT + "/" + id + "/send"), "{\"channel\":1}"), admin));
        assertEquals(3, taskStatus(task), "剩下的型号已报给客户，任务完结");
        assertNotNull(jdbc.queryForObject("select completed_at from sourcing_task where id = ?", java.time.LocalDateTime.class, task));
        assertEquals("没有可以交出的型号",
                call(json(post(MY + "/" + task + "/return"), "{\"reason\":2}"), lin).path("message").asText());

        ok(call(post(QT + "/" + id + "/void"), admin));
        assertEquals(2, taskStatus(task), "作废视为没报过：剩下的型号回到待询价");
        assertNull(jdbc.queryForObject("select completed_at from sourcing_task where id = ?", java.time.LocalDateTime.class, task));
    }

    @Test
    void quotedBeforeAssign_assignCompletesTask() throws Exception {
        // BUS-095：型号先报给客户、任务后分配，分配后直接为已回价，不留在询价中
        long c = customer("Andes Automation", "Peru");
        long inq = ok(call(json(post(INQ), "{\"customerId\":" + c + ",\"source\":1,\"urgent\":false,\"rawContent\":\"rfq\"}"), admin))
                .path("id").asLong();
        List<Map<String, Object>> rows = new ArrayList<>();
        for (String model : List.of("RD8200", "TX-5")) {
            rows.add(Map.of("brand", "Rosemount", "category", "变送器", "confirmedModel", model, "quantity", 1));
        }
        ok(call(json(post(INQ + "/" + inq + "/confirm"), write(Map.of("rows", rows))), admin));
        long task = jdbc.queryForObject("select id from sourcing_task where customer_inquiry_id = ?", Long.class, inq);
        int before = taskStatus(task);

        JsonNode q = ok(create(write(Map.of("itemIds", itemIds(inq)))));
        ok(call(json(post(QT + "/" + q.path("id").asLong() + "/send"), "{\"channel\":1}"), admin));
        assertEquals(before, taskStatus(task), "还没分配的任务发送报价单时不动");

        ok(call(json(post(BOARD + "/assign"), "{\"taskIds\":[" + task + "],\"assigneeId\":" + BUYER_LIN + "}"), admin));
        assertEquals(3, taskStatus(task), "型号都已报给客户，分配后直接为已回价");
        assertNotNull(jdbc.queryForObject("select completed_at from sourcing_task where id = ?", java.time.LocalDateTime.class, task));
    }

    private int taskStatus(long task) {
        return jdbc.queryForObject("select status from sourcing_task where id = ?", Integer.class, task);
    }

    private String quotesBody(long itemId, String price) throws Exception {
        Map<String, Object> entry = new LinkedHashMap<>();
        entry.put("channel", 2);
        entry.put("shopName", "三菱配件专营");
        entry.put("unitPrice", new BigDecimal(price));
        entry.put("itemCondition", 1);
        entry.put("leadTime", 1);
        entry.put("recommended", true);
        return write(Map.of("submit", true, "items", List.of(Map.of("itemId", itemId, "quotes", List.of(entry)))));
    }

    // ---------------------------------------------------------------- 权限与数据范围

    @Test
    void dataScope_andPartTimerCannotAccess() throws Exception {
        long c = customer("Pacific Controls", "Australia");
        long mineId = byInquiries(seedInquiry(c, 6, "2026-10-03", m("6ES7214-1AG40-0XB0", "2640"))).path("id").asLong();
        long othersId = byInquiries(seedInquiry(c, 6, "2026-10-02", m("6ES7231-4HD32-0XB0", "880"))).path("id").asLong();
        jdbc.update("update quotation set owner_id = ? where id = ?", BUYER_LIN, othersId);
        JsonNode byModel = ok(call(json(post(QT + "/page"), "{\"keyword\":\"6ES7214\"}"), admin));
        assertEquals(1, byModel.path("total").asInt(), "按型号搜索");
        jdbc.update("update customer set contact_name = 'Maria Lopez', contact_name_cn = '玛丽亚' where id = ?", c);
        assertEquals(2, ok(call(json(post(QT + "/page"), "{\"keyword\":\"lopez\"}"), admin)).path("total").asInt(), "按联系人搜索");
        assertEquals(2, ok(call(json(post(QT + "/page"), write(Map.of("keyword", "玛丽"))), admin)).path("total").asInt(), "按联系人中文名搜索");
        assertEquals("Australia", byModel.path("records").get(0).path("customerCountry").asText());
        assertEquals(1, byModel.path("records").get(0).path("totalQuantity").asInt());

        loginWithResources("it_qt_staff", MENU_QUOTATION);
        String staff = token("it_qt_staff");
        assertEquals("报价单不存在", call(get(QT + "/" + othersId), staff).path("message").asText());
        JsonNode page = ok(call(json(post(QT + "/page"), "{}"), staff));
        assertEquals(1, page.path("total").asInt());
        assertEquals(mineId, page.path("records").get(0).path("id").asLong());
        assertEquals(403, perform(json(post(QT + "/page"), "{}"), token("it_wang")).getStatus(), "兼职采购不能访问报价单");
    }

    // ---------------------------------------------------------------- 发送前确认供应（供应链第三期）

    @Test
    void supplyHints_requireConfirmBeforeSend_andRecordOnTimeline() throws Exception {
        jdbc.update("insert into product_brand (tenant_id, brand_name, status) values (0, 'ITQSBRAND', 1)");
        long brand = jdbc.queryForObject("select id from product_brand where brand_name = 'ITQSBRAND'", Long.class);
        try {
            long c = customer("Pacific Controls", "Australia");
            long a = seedInquiry(c, 6, "2026-10-03", new M("ITQS-001", "ITQSBRAND", "PLC", 1, "100", 1, 1),
                    new M("ITQS-002", "ITQSBRAND", "PLC", 1, "200", 1, 1), new M("ITQS-003", "ITQSBRAND", "PLC", 1, "300", 1, 1));
            List<Long> items = itemIds(a);
            // 第 1 行成本 45 天前；第 2 行正好 30 天（不提示）；第 3 行型号在覆盖矩阵、需确认
            jdbc.update("update sourcing_quote set quoted_at = now() - interval 45 day where inquiry_item_id = ?", items.get(0));
            jdbc.update("update sourcing_quote set quoted_at = now() - interval 30 day where inquiry_item_id = ?", items.get(1));
            jdbc.update("insert into sc_demand (tenant_id, brand_id, model_key, model, scope_key, status, coverage_status)"
                    + " values (0, ?, 'itqs003', 'ITQS-003', 'm:itqs003', 2, 3)", brand);
            long demand = jdbc.queryForObject("select id from sc_demand where tenant_id = 0 and model_key = 'itqs003'", Long.class);

            JsonNode q = byInquiries(a);
            long id = q.path("id").asLong();
            assertEquals("[\"成本 45 天前\"]", q.path("items").get(0).path("supplyHints").toString());
            assertEquals(0, q.path("items").get(1).path("supplyHints").size(), "正好 30 天不提示");
            assertEquals("[\"货源需确认\"]", q.path("items").get(2).path("supplyHints").toString());

            assertEquals("有 2 个型号的成本或货源要先确认",
                    fail(call(json(post(QT + "/" + id + "/send"), "{\"channel\":3}"), admin)).path("message").asText());
            assertEquals(1, ok(call(get(QT + "/" + id), admin)).path("status").asInt(), "没确认不发送");
            JsonNode sent = ok(call(json(post(QT + "/" + id + "/send"), "{\"channel\":3,\"supplyConfirmed\":true}"), admin));
            assertEquals(2, sent.path("status").asInt());
            assertEquals(0, sent.path("items").get(0).path("supplyHints").size(), "已发送版本不再算提示");
            List<Map<String, Object>> logs = jdbc.queryForList("select record_type, source_type, source_doc_no, content, operator_id"
                    + " from sc_followup_log where tenant_id = 0 and json_contains(demand_ids, ?)", String.valueOf(demand));
            assertEquals(1, logs.size(), "只有在需求对象里的型号写时间线：" + logs);
            assertEquals(1, ((Number) logs.get(0).get("record_type")).intValue(), "人工记录");
            assertEquals(5, ((Number) logs.get(0).get("source_type")).intValue());
            assertEquals(q.path("quotationNo").asText(), logs.get(0).get("source_doc_no"));
            assertTrue(((String) logs.get(0).get("content")).contains("发送前确认了成本和交期（提示：货源需确认）"));
            assertEquals(ADMIN_USER, ((Number) logs.get(0).get("operator_id")).longValue());
            long line3 = sent.path("items").get(2).path("id").asLong();
            com.zhul.erp.modules.quotation.event.QuoteSupplyConfirmedEvent again = new com.zhul.erp.modules.quotation.event
                    .QuoteSupplyConfirmedEvent(0, q.path("quotationNo").asText(), ADMIN_USER, List.of(new com.zhul.erp.modules
                    .quotation.event.QuoteSupplyConfirmedEvent.Line(line3, "ITQSBRAND", "ITQS-003", List.of("货源需确认"))));
            int[] written = new int[1];
            com.zhul.erp.framework.tenant.TenantContext.runAs(0, () -> written[0] = supplyCheck.record(again));
            assertEquals(0, written[0], "重复事件不重复写");

            // 记一次发送：不再校验
            ok(call(json(post(QT + "/" + id + "/send"), "{\"channel\":1}"), admin));

            // 新版本：重新计算提示，发送前再确认；行ID不同，时间线再记一条
            JsonNode rev = ok(call(post(QT + "/" + id + "/revise"), admin));
            assertEquals("[\"货源需确认\"]", rev.path("items").get(2).path("supplyHints").toString());
            assertTrue(fail(call(json(post(QT + "/" + id + "/send"), "{\"channel\":3}"), admin)).path("message").asText()
                    .contains("要先确认"));
            ok(call(json(post(QT + "/" + id + "/send"), "{\"channel\":3,\"supplyConfirmed\":true}"), admin));
            assertEquals(2, jdbc.queryForObject("select count(*) from sc_followup_log where tenant_id = 0 and source_type = 5",
                    Integer.class));

            // 没有提示的报价单直接发送
            jdbc.update("update sc_demand set coverage_status = 4 where id = ?", demand);
            jdbc.update("update sourcing_quote set quoted_at = now() where inquiry_item_id in (?, ?)", items.get(0), items.get(1));
            JsonNode copy = ok(call(post(QT + "/" + id + "/copy"), admin));
            ok(call(json(post(QT + "/" + copy.path("id").asLong() + "/send"), "{\"channel\":3}"), admin));
        } finally {
            jdbc.update("delete from sc_followup_log where tenant_id = 0");
            jdbc.update("delete from sc_demand where tenant_id = 0");
            jdbc.update("delete from product_brand where brand_name = 'ITQSBRAND'");
        }
    }

    // ---------------------------------------------------------------- 按询价记录直接报价（openspec feedback-1217 第 6 条）

    @Test
    void priceRecord_textQuote_marginTenByDefault_savesNothing() throws Exception {
        long c = customer("ACROBOT", "India");
        seedInquiry(c, 6, "2026-10-08", m("6ES7214-1AG40-0XB0", "2640"), m("NO-PRICE", "NOSTOCK"));
        long record = jdbc.queryForObject("select max(id) from sourcing_quote where tenant_id = 0 and no_stock = 0", Long.class);
        long noStock = jdbc.queryForObject("select max(id) from sourcing_quote where tenant_id = 0 and no_stock = 1", Long.class);
        int before = jdbc.queryForObject("select count(*) from quotation", Integer.class);
        String url = "/api/v1/inquiry/price-history/" + record + "/text-quote";

        // 2640 ÷ 0.9 ÷ 7.15 = 410.2564 → 410.26
        JsonNode q = ok(call(json(post(url), "{}"), admin));
        money("410.26", q.path("unitPrice"));
        money("10.00", q.path("marginRate"));
        assertFalse(q.path("belowFloor").asBoolean());
        assertTrue(q.path("text").asText().contains("6ES7214-1AG40-0XB0"), q.path("text").asText());
        assertTrue(q.path("text").asText().contains("$410.26"), q.path("text").asText());
        assertFalse(q.path("text").asText().contains("1688"), "不带货源信息");

        // 直接填单价：毛利率反算，1 − 2640 ÷ (400 × 7.15) = 7.69%，低于全新原装红线 10%
        q = ok(call(json(post(url), "{\"unitPrice\":400,\"quantity\":3}"), admin));
        money("7.69", q.path("marginRate"));
        assertTrue(q.path("belowFloor").asBoolean());
        assertTrue(q.path("text").asText().contains(" 3 $400 "), q.path("text").asText());

        // 人民币报价汇率为 1
        q = ok(call(json(post(url), "{\"currencyCode\":\"CNY\",\"marginRate\":0}"), admin));
        money("2640.00", q.path("unitPrice"));

        assertEquals("这条询价记录没有价格，不能报价",
                fail(call(json(post("/api/v1/inquiry/price-history/" + noStock + "/text-quote"), "{}"), admin)).path("message").asText());
        assertEquals(before, jdbc.queryForObject("select count(*) from quotation", Integer.class), "不留报价单");
        // 只有询价记录菜单、不能报价的采购员用不了
        assertEquals(403, perform(json(post(url), "{}"), token("it_lin")).getStatus());
    }

    /** 「我的」：列表、状态数量、统计一起只算自己名下的（openspec feedback-1217 第 8 条） */
    @Test
    void dataScopeMine_narrowsListCountsAndStats() throws Exception {
        long c = customer("ACROBOT", "India");
        byInquiries(seedInquiry(c, 6, "2026-10-08", m("A-1", "100")));
        long other = byInquiries(seedInquiry(c, 6, "2026-10-08", m("A-2", "100"))).path("id").asLong();
        jdbc.update("update quotation set owner_id = ? where id = ?", BUYER_LIN, other);

        assertEquals(2, ok(call(json(post(QT + "/page"), "{}"), admin)).path("total").asInt());
        assertEquals(1, ok(call(json(post(QT + "/page?dataScope=mine"), "{}"), admin)).path("total").asInt());
        assertEquals(2, ok(call(get(QT + "/stats"), admin)).path("draftCount").asInt());
        assertEquals(1, ok(call(get(QT + "/stats").param("dataScope", "mine"), admin)).path("draftCount").asInt());
        assertTrue(ok(call(get("/api/v1/auth/sees-others"), admin)).asBoolean());
    }
}
