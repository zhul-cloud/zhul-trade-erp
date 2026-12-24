package com.zhul.erp.modules.sales;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import org.springframework.mock.web.MockMultipartFile;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static com.zhul.erp.support.TestDates.today;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** spec sales/sales-order：销售日期、手动建单、型号进度与采购员、现货 / 期货、订单毛利；sales/payment-receipt：手动订单的收款 */
class SalesOrderTrackingContractTest extends SalesContractSupport {

    private static final long ZHANG = 99000101L;
    private static final long LI = 99000102L;
    private static final String FIN = "/api/v1/finance/receipts";

    @BeforeEach
    void users() {
        cleanupUsers();
        jdbc.update("insert into user_basic (id, tenant_id, name, username, role_code) values (?, 0, '张三', 'it_so_zhang', ''), (?, 0, '李四', 'it_so_li', '')",
                ZHANG, LI);
    }

    @AfterEach
    void cleanupUsers() {
        jdbc.update("delete from user_basic where id in (?, ?)", ZHANG, LI);
        jdbc.update("delete from sourcing_quote where tenant_id = 0 and quoted_by in (?, ?)", ZHANG, LI);
    }

    private JsonNode convert(long piId, String salesDate) throws Exception {
        return call(json(post(PI + "/" + piId + "/convert"), salesDate == null ? "{}" : write(Map.of("salesDate", salesDate))), admin);
    }

    private JsonNode order(long id) throws Exception {
        return ok(call(get(SO + "/" + id), admin));
    }

    private JsonNode items(long soId, String action, Map<String, Object> body) throws Exception {
        return call(json(post(SO + "/" + soId + "/" + action), write(body)), admin);
    }

    private static Map<String, Object> body(List<Long> itemIds, String key, Object value) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("itemIds", itemIds);
        m.put(key, value);
        return m;
    }

    private static List<Long> itemIds(JsonNode so) {
        List<Long> ids = new ArrayList<>();
        so.path("items").forEach(i -> ids.add(i.path("id").asLong()));
        return ids;
    }

    /** 报价行的采购成本价取自某位采购的回价 */
    private void costFrom(long quotationItemId, long purchaser) {
        long inquiryItem = jdbc.queryForObject("select inquiry_item_id from quotation_item where id = ?", Long.class, quotationItemId);
        jdbc.update("insert into sourcing_quote (tenant_id, inquiry_item_id, quoted_by) values (0, ?, ?)", inquiryItem, purchaser);
        long quote = jdbc.queryForObject("select max(id) from sourcing_quote where inquiry_item_id = ?", Long.class, inquiryItem);
        jdbc.update("update quotation_item set cost_quote_id = ? where id = ?", quote, quotationItemId);
    }

    private JsonNode manual(long customer, String currency, List<Map<String, Object>> lines) throws Exception {
        Map<String, Object> b = new LinkedHashMap<>();
        b.put("customerId", customer);
        if (currency != null) {
            b.put("currencyCode", currency);
        }
        b.put("items", lines);
        return call(json(post(SO), write(b)), admin);
    }

    private Map<String, Object> line(String model, int qty, String price, String cost, Long purchaser, Integer stock) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("productId", manualProduct(model));
        m.put("model", model);
        m.put("quantity", qty);
        m.put("unitPrice", price);
        m.put("costPrice", cost);
        m.put("purchaserId", purchaser);
        m.put("stockType", stock);
        return m;
    }

    @Test
    void convert_salesDateDefaultsToSlip_purchaserAndStockFromQuotation() throws Exception {
        long c = customer("ACROBOT", "India");
        long q = quotation(c, 2, "USD", null, l("2198-E4020-ERS", 1, "4000", "740.44"), l("6ES7321-1FH00-0AA0", 2, "1000", "180.00"),
                l("6ES7153-1AA03-0XB0", 2, "300", "54.39"));
        List<Long> lines = quotationItemIds(q);
        jdbc.update("update quotation_item set lead_time = 7 where id in (?, ?)", lines.get(0), lines.get(1));
        costFrom(lines.get(0), ZHANG);
        costFrom(lines.get(1), ZHANG);
        costFrom(lines.get(2), LI);
        long pi = sentPi(lines, null);
        ok(uploadSlip(pi, "667.00", "2026-10-07", admin));
        assertEquals("销售日期不能晚于今天", fail(convert(pi, LocalDate.now().plusDays(1).toString())).path("message").asText());

        JsonNode so = ok(convert(pi, null));
        assertEquals("2026-10-07", so.path("salesDate").asText(), "默认取最早的水单付款日期");
        assertEquals(1, so.path("source").asInt());
        assertEquals(2, so.path("stockType").asInt(), "有期货型号 → 期货");
        assertEquals("待采购", so.path("progressName").asText());
        assertEquals("张三", so.path("items").get(0).path("purchaserName").asText());
        assertEquals(2, so.path("items").get(0).path("stockType").asInt());
        assertEquals(1, so.path("items").get(2).path("stockType").asInt(), "货期现货 → 现货");
        assertEquals("李四", so.path("items").get(2).path("purchaserName").asText());
        assertEquals(2, so.path("purchasers").size());
        assertEquals(2, so.path("purchasers").get(0).path("itemCount").asInt());

        JsonNode page = ok(call(json(post(SO + "/page"), write(Map.of("purchaserId", LI))), admin));
        assertEquals(1, page.path("total").asInt());
        assertEquals(List.of("张三", "李四"), objectMapper.convertValue(page.path("records").get(0).path("purchaserNames"), List.class));
        // 2026-11-05 用户反馈：列表像询盘单一样显示第一个型号、品牌、品类，并能按业务员筛选
        JsonNode rec = page.path("records").get(0);
        assertEquals("2198-E4020-ERS", rec.path("firstModel").asText());
        assertEquals(List.of("Siemens"), objectMapper.convertValue(rec.path("brands"), List.class), "品牌去重");
        assertEquals(List.of("PLC"), objectMapper.convertValue(rec.path("categories"), List.class));
        long owner = rec.path("ownerId").asLong();
        assertEquals(1, ok(call(json(post(SO + "/page"), write(Map.of("ownerId", owner))), admin)).path("total").asInt());
        assertEquals(0, ok(call(json(post(SO + "/page"), write(Map.of("ownerId", 123456789L))), admin)).path("total").asInt(), "按业务员筛选");
        assertEquals(0, ok(call(json(post(SO + "/page"), write(Map.of("salesFrom", "2026-10-08", "salesTo", "2026-10-08"))), admin))
                .path("total").asInt(), "按销售日期筛选");
    }

    @Test
    void progress_perItem_orderTakesSlowest_completeOnlyAfterShipped() throws Exception {
        long c = customer("Siam", "Thailand");
        JsonNode so = ok(manual(c, null, List.of(line("A-1", 1, "100", "500", ZHANG, null), line("B-2", 1, "100", "500", ZHANG, null))));
        long id = so.path("id").asLong();
        List<Long> ids = itemIds(so);
        assertEquals("订单进度不存在或已停用", fail(items(id, "progress", body(ids, "progressCode", "NOPE"))).path("message").asText());

        // 「待采购」到「已出运」由采购、入库、出库与出运推进，不能手动选
        assertEquals("「待采购」「已下单」「已入库」「已交货代」「已出运」由采购、入库、出库与出运自动推进，不能手动选择",
                fail(items(id, "progress", body(ids, "progressCode", "ORDERED"))).path("message").asText());
        assertEquals("「待采购」「已下单」「已入库」「已交货代」「已出运」由采购、入库、出库与出运自动推进，不能手动选择",
                fail(items(id, "progress", body(List.of(ids.get(0)), "progressCode", "TO_FORWARDER"))).path("message").asText());
        long sup = supplier("华控自动化", null);
        List<Long> reqs = requirementIds(id);
        long draft = generate(sup, List.of(reqs.get(0)), admin);
        assertEquals("待采购", order(id).path("items").get(0).path("progressName").asText(), "草稿不推进进度");
        priceAndConfirm(draft, "90", admin);
        so = order(id);
        assertEquals("已下单", so.path("items").get(0).path("progressName").asText(), "确认下单后自动变为已下单");
        assertEquals(1, so.path("items").get(0).path("purchaseOrderedQty").asInt());

        // 上线前手动推进的旧进度（没有出库记录）不被自动回退
        received(ids.get(0));
        legacyProgress(ids.get(0), "TO_FORWARDER");
        priceAndConfirm(generate(sup, List.of(reqs.get(1)), admin), "95", admin);
        so = order(id);
        assertEquals("已下单", so.path("progressName").asText(), "取最靠前的型号");
        assertEquals("已交货代", so.path("items").get(0).path("progressName").asText());
        assertFalse(so.path("completable").asBoolean());

        assertEquals("还有 2 个型号还没到「已出运」，不能确认收货", fail(call(post(SO + "/" + id + "/complete"), admin)).path("message").asText());
        received(ids.get(1));
        legacyProgress(ids.get(0), "SHIPPED");
        legacyProgress(ids.get(1), "SHIPPED");
        so = order(id);
        assertTrue(so.path("completable").asBoolean());
        so = ok(call(post(SO + "/" + id + "/complete"), admin));
        assertEquals("已完成", so.path("progressName").asText());
        assertFalse(so.path("trackable").asBoolean());
        assertEquals("订单已完成，不能取消", fail(call(json(post(SO + "/" + id + "/cancel"), "{\"reason\":\"x\"}"), admin))
                .path("message").asText());
        assertEquals(1, ok(call(json(post(SO + "/page"), write(Map.of("progressCode", "COMPLETED"))), admin)).path("total").asInt());
    }

    /** 上线前手动推进过的型号：直接写进度，不经过出库与出运 */
    private void legacyProgress(long soItemId, String code) {
        jdbc.update("update sales_order_item set progress_code = ? where id = ?", code, soItemId);
    }

    /** 订单型号行合格入库 1 个（直接写采购入库单，进度推进另由入库联动测试覆盖） */
    private void received(long soItemId) {
        jdbc.update("insert into purchase_receipt (tenant_id, gr_no, status) values (0, ?, 1)", "GRIT" + soItemId);
        long gr = jdbc.queryForObject("select max(id) from purchase_receipt where tenant_id = 0", Long.class);
        jdbc.update("insert into purchase_receipt_item (tenant_id, receipt_id, so_item_id, shipped_qty, received_qty, qualified_qty) "
                + "values (0, ?, ?, 1, 1, 1)", gr, soItemId);
    }

    @Test
    void purchaserAndStock_editable_logged_stats() throws Exception {
        long c = customer("Nordic", "Sweden");
        JsonNode so = ok(manual(c, null, List.of(line("A-1", 1, "100", null, ZHANG, 1), line("B-2", 1, "100", null, null, 1))));
        long id = so.path("id").asLong();
        List<Long> ids = itemIds(so);
        assertEquals(1, so.path("stockType").asInt());
        JsonNode stats = ok(call(get(SO + "/stats"), admin));
        assertEquals(1, stats.path("unassignedCount").asInt(), "有型号未指定采购员");

        so = ok(items(id, "purchaser", body(ids, "purchaserId", LI)));
        assertEquals("李四", so.path("items").get(1).path("purchaserName").asText());
        assertEquals(1, so.path("purchasers").size());
        assertEquals("采购员不存在", fail(items(id, "purchaser", body(ids, "purchaserId", 1L))).path("message").asText());
        so = ok(items(id, "stock-type", body(List.of(ids.get(1)), "stockType", 2)));
        assertEquals(2, so.path("stockType").asInt(), "任一期货 → 期货");
        assertEquals("型号不属于这张订单", fail(items(id, "stock-type", body(List.of(-1L), "stockType", 2))).path("message").asText());
        so = ok(call(json(post(SO + "/" + id + "/sales-date"), "{\"salesDate\":\"2026-09-30\"}"), admin));
        assertEquals("2026-09-30", so.path("salesDate").asText());
        assertTrue(jdbc.queryForObject("select count(*) from sys_log where tenant_id = 0 and content like ?", Integer.class,
                "%A-1 采购员 张三 → 李四%") > 0, "改采购员写操作日志");
        assertEquals(0, ok(call(get(SO + "/stats"), admin)).path("unassignedCount").asInt());
    }

    /** 反馈 11-05 第 15 条：手动订单建单时可填费用，有权限的人事后可修改费用 */
    @Test
    void manualOrderFees_createAndEdit_recalcReceipt_guarded() throws Exception {
        bankAccount("USD");
        long c = customer("Fee Edit Co", "Kenya");
        Map<String, Object> b = new LinkedHashMap<>();
        b.put("customerId", c);
        b.put("items", List.of(line("6ES7321-1FH00-0AA0", 2, "59.81", null, null, null)));
        b.put("fees", List.of(Map.of("feeName", "Shipping Cost", "amount", "35")));
        JsonNode so = ok(call(json(post(SO), write(b)), admin));
        money("154.62", so.path("totalAmount"));
        money("35.00", so.path("feeAmount"));
        assertEquals("Shipping Cost", so.path("fees").get(0).path("feeName").asText());
        long id = so.path("id").asLong();

        // 收齐 154.62 后补一行银行费，变为部分到账
        Map<String, Object> rc = new LinkedHashMap<>();
        rc.put("amount", "154.62");
        rc.put("receiptDate", LocalDate.now().toString());
        rc.put("bankAccountId", jdbc.queryForObject("select min(id) from tenant_bank_account where tenant_id = 0", Integer.class));
        rc.put("feeDiff", false);
        ok(call(json(post(SO + "/" + id + "/receipts"), write(rc)), admin));
        assertEquals("已到账", order(id).path("receiptStatusName").asText());

        Map<String, Object> edit = new LinkedHashMap<>();
        edit.put("fees", List.of(Map.of("feeName", "Shipping Cost", "amount", "35"), Map.of("feeName", "Bank Charge", "amount", "20")));
        edit.put("reason", "业务员漏填银行费");
        edit.put("expectedTotal", "154.62");
        JsonNode after = ok(call(json(put(SO + "/" + id + "/fees"), write(edit)), admin));
        money("174.62", after.path("totalAmount"));
        money("1248.53", after.path("totalAmountCny"));
        assertEquals("部分到账", after.path("receiptStatusName").asText());
        assertEquals(2, after.path("fees").size());
        String log = jdbc.queryForObject("select content from sys_log where operation = '修改订单费用' order by id desc limit 1", String.class);
        // 日志写费用中文名（BUS-114）
        assertTrue(log.contains("业务员漏填银行费") && log.contains("银行手续费（Bank Charge） USD 20.00"), log);

        // 改少：多收
        edit.put("fees", List.of(Map.of("feeName", "Shipping Cost", "amount", "15")));
        edit.put("expectedTotal", "174.62");
        JsonNode less = ok(call(json(put(SO + "/" + id + "/fees"), write(edit)), admin));
        money("134.62", less.path("totalAmount"));
        assertEquals("已到账", less.path("receiptStatusName").asText());

        // 原合计对不上、没原因、没变化
        assertEquals("订单已被修改，请刷新后重试", fail(call(json(put(SO + "/" + id + "/fees"), write(edit)), admin)).path("message").asText());
        edit.put("expectedTotal", "134.62");
        assertEquals("费用没有变化", fail(call(json(put(SO + "/" + id + "/fees"), write(edit)), admin)).path("message").asText());
        edit.put("reason", " ");
        assertTrue(fail(call(json(put(SO + "/" + id + "/fees"), write(edit)), admin)).path("message").asText().contains("原因"));

        // 已取消的订单不能改
        ok(call(json(post(SO + "/" + id + "/cancel"), "{\"reason\":\"测试\"}"), admin));
        edit.put("reason", "x");
        edit.put("fees", List.of());
        assertEquals("订单已取消，不能修改费用", fail(call(json(put(SO + "/" + id + "/fees"), write(edit)), admin)).path("message").asText());
    }

    @Test
    void piOrderFees_addShippingLater_collectionKept_piReceiptRecalc() throws Exception {
        long c = customer("PI Fee Co", "Kenya");
        if (jdbc.queryForObject("select count(*) from tenant_bank_account where tenant_id = 0", Integer.class) == 0) {
            bankAccount("USD");
        }
        // PI：2 × 200 = 400，九折 −40，代收费 30，合计 390
        JsonNode draft = ok(createPi(quotationItemIds(quotation(c, 2, "USD", null, l("PF-1", 2, "100", "200")))));
        long pi = draft.path("id").asLong();
        Map<String, Object> body = saveBody(draft);
        body.put("bankAccountId", jdbc.queryForObject("select min(id) from tenant_bank_account where tenant_id = 0", Integer.class));
        body.put("discountType", 1);
        body.put("discountValue", 10);
        body.put("fees", List.of(new LinkedHashMap<>(Map.of("feeName", "Collected Charge", "amount", "30", "feeType", 2))));
        ok(savePi(pi, body));
        ok(send(pi));
        ok(confirmReceipt(pi, "390", null, false, admin));
        JsonNode so = ok(convert(pi, null));
        long id = so.path("id").asLong();
        money("390.00", so.path("totalAmount"));
        assertEquals("已到账", order(id).path("receiptStatusName").asText());

        // 出货时补运费：代收费保留，折扣仍按 PI 的 10%，PI 收款变部分到账
        Map<String, Object> edit = new LinkedHashMap<>();
        edit.put("fees", List.of(Map.of("feeName", "Shipping Cost", "amount", "50")));
        edit.put("reason", "实际运费");
        edit.put("expectedTotal", "390.00");
        JsonNode after = ok(call(json(put(SO + "/" + id + "/fees"), write(edit)), admin));
        money("440.00", after.path("totalAmount"));
        money("40.00", after.path("discountAmount"));
        money("80.00", after.path("feeAmount"));
        assertEquals(2, after.path("fees").size());
        assertEquals("部分到账", after.path("receiptStatusName").asText());
        assertEquals(3, jdbc.queryForObject("select receipt_status from proforma_invoice where id = ?", Integer.class, pi), "PI 部分到账");
        assertEquals(1, jdbc.queryForObject("select count(*) from sales_order_fee where so_id = ? and fee_type = 2 and deleted_at is null",
                Integer.class, id));

        // 再次修改只换普通费用，代收费仍是 1 行
        edit.put("fees", List.of());
        edit.put("expectedTotal", "440.00");
        money("390.00", ok(call(json(put(SO + "/" + id + "/fees"), write(edit)), admin)).path("totalAmount"));
        assertEquals(1, jdbc.queryForObject("select count(*) from sales_order_fee where so_id = ? and deleted_at is null", Integer.class, id));
    }

    /** audit BUS-049：PI 订单补运费后，PI 的剩余金额、待确认工作台与手续费差额都按订单合计算 */
    @Test
    void piOrderFees_remainingFollowsOrderTotal_feeDiffSettles() throws Exception {
        long c = customer("PI Fee Diff Co", "Kenya");
        long pi = sentPi(quotationItemIds(quotation(c, 2, "USD", null, l("PD-1", 2, "100", "200"))), null);
        ok(confirmReceipt(pi, "400", null, false, admin));
        long id = ok(convert(pi, null)).path("id").asLong();
        Map<String, Object> edit = new LinkedHashMap<>();
        edit.put("fees", List.of(Map.of("feeName", "Shipping Cost", "amount", "20")));
        edit.put("reason", "实际运费");
        edit.put("expectedTotal", "400.00");
        money("420.00", ok(call(json(put(SO + "/" + id + "/fees"), write(edit)), admin)).path("totalAmount"));

        money("20", ok(call(get(PI + "/" + pi), admin)).path("remainingAmount"));
        JsonNode desk = ok(call(json(post(PI + "/receipt-desk"), "{}"), admin));
        assertEquals(1, desk.path("total").asInt(), "补运费后部分到账，留在待确认");
        money("420", desk.path("records").get(0).path("totalAmount"));
        money("20", desk.path("records").get(0).path("remainingAmount"));

        // 客户付 20，银行扣 5：到账 15，差额 5 记为手续费后结清
        JsonNode paid = ok(confirmReceipt(pi, "15", null, true, admin));
        assertEquals("已到账", paid.path("receiptStatusName").asText());
        money("5", paid.path("feeDiffAmount"));
        money("0", paid.path("remainingAmount"));
        assertEquals(0, ok(call(json(post(PI + "/receipt-desk"), "{}"), admin)).path("total").asInt());
    }

    @Test
    void manualCreate_requiredOnly_rate_customerType() throws Exception {
        long c = customer("Hoorain HTF", "Pakistan");
        assertEquals("请至少添加一个型号", fail(manual(c, null, List.of())).path("message").asText());
        assertTrue(fail(manual(c, "RUB", List.of(line("A-1", 1, "10", null, null, null)))).path("message").asText().contains("RUB 汇率"));
        JsonNode so = ok(manual(c, null, List.of(line("6ES7321-1FH00-0AA0", 2, "59.81", null, null, null))));
        assertEquals("USD", so.path("currencyCode").asText(), "默认美元");
        assertEquals(LocalDate.now().toString(), so.path("salesDate").asText(), "默认当天");
        assertEquals(2, so.path("source").asInt());
        assertEquals(1, so.path("customerType").asInt(), "之前没有有效订单 → 新客户");
        money("119.62", so.path("totalAmount"));
        money("855.28", so.path("totalAmountCny"));
        assertTrue(so.path("piId").isNull() || so.path("piId").isMissingNode());
        assertEquals("待采购", so.path("progressName").asText());
        assertEquals(1, so.path("margin").path("missingCostCount").asInt());
        JsonNode second = ok(manual(c, null, List.of(line("X", 1, "1", null, null, null))));
        assertEquals(2, second.path("customerType").asInt(), "已有有效订单 → 老客户");
        JsonNode list = ok(call(json(post(SO + "/page"), "{}"), admin)).path("records").get(0);
        assertEquals("未付款", list.path("receiptStatusName").asText());
    }

    private long uploadSoFile(String name, byte[] bytes) throws Exception {
        return ok(call(multipart("/api/v1/attachments").file(new MockMultipartFile("file", name, "application/octet-stream", bytes))
                .param("ownerType", "SALES_ORDER"), admin)).path("id").asLong();
    }

    @Test
    void manualCreate_attachmentsAndRemark_maintainedOnDetail() throws Exception {
        byte[] pdf = "%PDF-1.4\n%test".getBytes(StandardCharsets.US_ASCII);
        byte[] xlsx = {'P', 'K', 3, 4, 20, 0, 6, 0, 8, 0, 0, 0, 0, 0, 0, 0};
        assertEquals("只支持 PDF、JPG、PNG、WEBP、Excel", fail(call(multipart("/api/v1/attachments")
                .file(new MockMultipartFile("file", "说明.txt", "text/plain", "hello".getBytes(StandardCharsets.UTF_8)))
                .param("ownerType", "SALES_ORDER"), admin)).path("message").asText());
        long pi = uploadSoFile("PI-1030.pdf", pdf);
        Map<String, Object> b = new LinkedHashMap<>();
        b.put("customerId", customer("Ahmed Trading", "United Arab Emirates"));
        b.put("items", List.of(line("6ES7214-1AG40-0XB0", 2, "420", null, null, null)));
        b.put("remark", " 客户要求 11 月 15 日前发货 ");
        b.put("attachmentIds", List.of(pi));
        JsonNode so = ok(call(json(post(SO), write(b)), admin));
        long id = so.path("id").asLong();
        assertEquals("客户要求 11 月 15 日前发货", so.path("remark").asText());
        assertEquals(1, so.path("attachments").size());
        assertEquals("PI-1030.pdf", so.path("attachments").get(0).path("fileName").asText());

        long sheet = uploadSoFile("报价明细.xlsx", xlsx);
        JsonNode added = ok(call(json(post(SO + "/" + id + "/attachments"), write(Map.of("attachmentIds", List.of(sheet)))), admin));
        assertEquals(2, added.path("attachments").size(), "订单详情里补传");
        JsonNode removed = ok(call(delete(SO + "/" + id + "/attachments/" + pi), admin));
        assertEquals(1, removed.path("attachments").size());
        assertEquals(1, jdbc.queryForObject("select count(*) from biz_attachment where id = ? and deleted_at is not null", Integer.class, pi),
                "删除是软删除");
        assertEquals("PI 已线下签字", ok(call(json(post(SO + "/" + id + "/remark"), write(Map.of("remark", "PI 已线下签字"))), admin))
                .path("remark").asText());

        ok(call(json(post(SO + "/" + id + "/cancel"), write(Map.of("reason", "客户取消"))), admin));
        assertEquals("订单已取消，不能修改", fail(call(json(post(SO + "/" + id + "/remark"), write(Map.of("remark", "x"))), admin))
                .path("message").asText());
    }

    @Test
    void manualOrderReceipts_platformClaimMargin_cancelledRejects() throws Exception {
        bankAccount("USD");
        long c = customer("Hoorain HTF", "Pakistan");
        JsonNode so = ok(manual(c, null, List.of(line("A-1", 10, "100", "650.00", null, null))));
        long id = so.path("id").asLong();
        money("1000.00", so.path("totalAmount"));

        Map<String, Object> platform = new LinkedHashMap<>();
        platform.put("paymentMethod", "ALIBABA_TA");
        platform.put("platformOrderNo", "SO-TA-1");
        platform.put("amount", "300");
        platform.put("platformFee", "7.50");
        platform.put("receiptDate", LocalDate.now().toString());
        platform.put("bankAccountId", platformAccount("sales_order", id, "ALIBABA_TA"));
        so = ok(call(json(post(SO + "/" + id + "/platform-receipts"), write(platform)), admin));
        assertEquals("部分到账", so.path("receiptStatusName").asText());
        assertTrue(so.path("margin").path("estimated").asBoolean());
        // 未收齐：收入按销售额折合 7150.00；成本 = 采购成本价 6500.00 + 平台手续费 (2145.00 − 2091.38) = 6553.62
        money("596.38", so.path("margin").path("profitCny"));

        Map<String, Object> unclaimed = new LinkedHashMap<>();
        unclaimed.put("currencyCode", "USD");
        unclaimed.put("amount", "700");
        unclaimed.put("receiptDate", LocalDate.now().toString());
        unclaimed.put("bankAccountId", jdbc.queryForObject("select min(id) from tenant_bank_account where tenant_id = 0", Integer.class));
        unclaimed.put("payer", "HOORAIN");
        long rid = ok(call(json(post(FIN + "/unclaimed"), write(unclaimed)), admin)).path("id").asLong();
        assertEquals(1, ok(call(get(SO + "/" + id + "/claimable-receipts"), admin)).size());
        so = ok(call(json(post(SO + "/" + id + "/claim"), write(Map.of("receiptId", rid))), admin));
        assertEquals("已到账", so.path("receiptStatusName").asText());
        assertEquals(0, ok(call(get(FIN + "/unclaimed"), admin)).path("unclaimed").size(), "认领到订单后不再是未认领");
        assertTrue(so.path("margin").path("estimated").asBoolean(), "收齐了但没下采购订单，仍未结算");
        assertFalse(so.path("cost").path("pending").toString().contains("结汇"), "到账已按记账汇率确定，不等结汇");
        // 收入按毛额 = 300 × 7.15 + 700 × 7.15 = 7150.00；成本 = 6500.00 + 手续费 53.62
        money("7150.00", so.path("margin").path("receivedCny"));
        money("596.38", so.path("margin").path("profitCny"));
        assertEquals("阿里巴巴信用保障", so.path("methodTotals").get(0).path("paymentMethodName").asText(), "线上在前");
        money("700.00", so.path("methodTotals").get(1).path("amount"));

        JsonNode records = ok(call(json(post(FIN + "/records"), "{}"), admin)).path("records");
        assertEquals("SO" + today() + "001", records.get(0).path("soNo").asText());

        assertEquals("这笔到账不是认领来的，不能取消认领", fail(call(json(post(FIN + "/" + so.path("receipts").get(0).path("id").asLong() + "/unclaim"),
                "{\"reason\":\"x\"}"), admin)).path("message").asText());
        ok(call(json(post(FIN + "/" + rid + "/unclaim"), "{\"reason\":\"认领错\"}"), admin));
        assertEquals("部分到账", order(id).path("receiptStatusName").asText(), "取消认领后订单重算");

        ok(call(json(post(SO + "/" + id + "/cancel"), "{\"reason\":\"客户取消\"}"), admin));
        platform.put("platformOrderNo", "SO-TA-2");
        platform.put("bankAccountId", platformAccount("sales_order", id, "ALIBABA_TA"));
        assertEquals("订单已取消，不能登记收款", fail(call(json(post(SO + "/" + id + "/platform-receipts"), write(platform)), admin))
                .path("message").asText());
        assertEquals(1, order(id).path("methodTotals").size(), "已有收款保留在已取消的订单上");
    }

    @Test
    void piOrder_receiptsStayOnPi() throws Exception {
        long c = customer("ACROBOT", "India");
        long pi = sentPi(quotationItemIds(quotation(c, 2, "USD", null, l("A-1", 1, "100", "200"))), null);
        ok(uploadSlip(pi, "100", "2026-10-07", admin));
        long id = ok(convert(pi, "2026-10-08")).path("id").asLong();
        Map<String, Object> platform = new LinkedHashMap<>();
        platform.put("paymentMethod", "ALIBABA_TA");
        platform.put("platformOrderNo", "PI-TA-1");
        platform.put("amount", "100");
        platform.put("receiptDate", LocalDate.now().toString());
        platform.put("bankAccountId", platformAccount("sales_order", id, "ALIBABA_TA"));
        assertEquals("这张订单由 PI 转成，收款请在 PI 上登记", fail(call(json(post(SO + "/" + id + "/platform-receipts"), write(platform)), admin))
                .path("message").asText());
    }

    @Test
    void candidatePis_onlyConvertible() throws Exception {
        long c = customer("ACROBOT", "India");
        long paid = sentPi(quotationItemIds(quotation(c, 2, "USD", null, l("A-1", 1, "100", "200"))), null);
        ok(uploadSlip(paid, "200", "2026-10-07", admin));
        long unpaid = sentPi(quotationItemIds(quotation(c, 2, "USD", null, l("B-1", 1, "100", "200"))), null);
        long converted = sentPi(quotationItemIds(quotation(c, 2, "USD", null, l("C-1", 1, "100", "200"))), null);
        ok(uploadSlip(converted, "200", "2026-10-07", admin));
        ok(convert(converted, null));

        JsonNode list = ok(call(get(SO + "/candidates/pis"), admin));
        assertEquals(1, list.size(), "没有水单的、已转订单的不列出：" + list);
        assertEquals(paid, list.get(0).path("id").asLong());
        assertEquals(1, list.get(0).path("lastKind").asInt(), "最近一笔是水单");
        money("200", list.get(0).path("lastAmount"));
        assertEquals(1, ok(call(get(SO + "/candidates/pis").param("keyword", "ACRO"), admin)).size());
        assertEquals(0, ok(call(get(SO + "/candidates/pis").param("keyword", "nobody"), admin)).size());
        assertTrue(unpaid > 0);
    }
}
