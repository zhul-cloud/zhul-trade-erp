package com.zhul.erp.modules.finance;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.finance.service.PayableBackfill;
import com.zhul.erp.modules.finance.service.PayableSyncService;
import com.zhul.erp.modules.sales.SalesContractSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockMultipartFile;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static com.zhul.erp.support.TestDates.today;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * spec finance/accounts-payable、finance/supplier-payment，与 purchase/purchase-order「付款条件」「采购订单的付款」、
 * purchase/receiving-discrepancy（折价冲减应付）、logistics/forwarder-statement（对账确认生成应付）。
 */
class PayableContractTest extends SalesContractSupport {

    private static final String AP = "/api/v1/finance/payables";
    private static final String PY = "/api/v1/finance/payments";
    private static final String SHIP = "/api/v1/purchase/shipments";
    private static final String GR = "/api/v1/warehouse/receipts";
    private static final String DIFF = "/api/v1/purchase/discrepancies";
    private static final int MENU_PO = 100088;
    private static final int MENU_SHIP = 100089;
    private static final int[] BUYER_BUTTONS = {110189, 110190, 110191, 110192, 110205};

    @Autowired
    private PayableBackfill backfill;
    @Autowired
    private com.zhul.erp.modules.finance.service.PayableDueNotifyJob dueJob;
    @Autowired
    private PayableSyncService payableSync;
    @Autowired
    private com.zhul.erp.modules.purchase.service.PurchaseOrderService purchaseOrderService;
    @Autowired
    private org.springframework.transaction.support.TransactionTemplate tx;
    @Autowired
    private com.zhul.erp.modules.inventory.service.InventoryWarehouses invWarehouses;
    @Autowired
    private com.zhul.erp.modules.inventory.service.InventoryPosting posting;
    @Autowired
    private com.zhul.erp.modules.inventory.service.InventoryCosting costing;

    private String lin;
    private long account;

    @BeforeEach
    void people() {
        jdbc.update("insert into role_resource (role_code, resource_id, resource_code) values (?, ?, '')", BUYER_ROLE, MENU_PO);
        jdbc.update("insert into role_resource (role_code, resource_id, resource_code) values (?, ?, '')", BUYER_ROLE, MENU_SHIP);
        for (int id : BUYER_BUTTONS) {
            jdbc.update("insert into role_resource (role_code, resource_id, resource_code) values (?, ?, '')", BUYER_ROLE, id);
        }
        lin = token("it_lin");
        // PI 用最早的美元收款账户；公司付款账户为后建的人民币账户
        bankAccount("USD");
        jdbc.update("insert into tenant_bank_account (tenant_id, currency_code, bank_name, account_name, account_no, is_default) "
                + "values (0, 'CNY', '招商银行', '基本户', '6225888866886688', 0)");
        syncFundAccounts();
        account = jdbc.queryForObject("select max(id) from tenant_bank_account where tenant_id = 0", Long.class);
    }

    // ---------------------------------------------------------------- 准备数据

    /** 确认下单的采购订单：一行，单价 price；付款条件 terms（JSON 数组的 Java 形式） */
    private JsonNode orderedPo(long supplierId, String model, int qty, String price, List<Map<String, Object>> terms) throws Exception {
        long c = customer("ACROBOT", "India");
        List<Long> items = quotationItemIds(quotation(c, 2, "USD", null, l(model, qty, "100", "200")));
        for (Long i : items) {
            long inquiryItem = jdbc.queryForObject("select inquiry_item_id from quotation_item where id = ?", Long.class, i);
            jdbc.update("insert into sourcing_quote (tenant_id, inquiry_item_id, quoted_by, supplier_id, channel, shop_name) values (0, ?, ?, ?, 4, '')",
                    inquiryItem, BUYER_LIN, supplierId);
            jdbc.update("update quotation_item set cost_quote_id = (select max(id) from sourcing_quote where inquiry_item_id = ?) where id = ?",
                    inquiryItem, i);
        }
        long pi = sentPi(items, null);
        ok(uploadSlip(pi, "1.00", "2026-10-07", admin));
        ok(call(json(post(PI + "/" + pi + "/convert"), "{}"), admin));
        long draft = jdbc.queryForObject("select max(id) from purchase_order where tenant_id = 0 and supplier_id = ? and status = 1 "
                + "and deleted_at is null", Long.class, supplierId);
        Map<String, Object> body = poBody(po(draft, admin), price);
        body.put("paymentTerms", terms);
        ok(savePo(draft, body, admin));
        return ok(confirmPo(draft, admin));
    }

    /** 空值不输出：缺失或 null 都算空 */
    private static boolean blank(JsonNode n) {
        return n.isMissingNode() || n.isNull();
    }

    private static Map<String, Object> term(int percent, int trigger, int days) {
        return Map.of("percent", percent, "trigger", trigger, "days", days);
    }

    private JsonNode bySource(long poId, String token) throws Exception {
        return ok(call(get(AP + "/by-source").param("sourceType", "1").param("sourceId", String.valueOf(poId)), token));
    }

    private long screenshot(String token) throws Exception {
        long id = ok(call(multipart("/api/v1/attachments").file(new MockMultipartFile("file", "回单.png", "image/png", PNG))
                .param("ownerType", "PAYMENT"), token)).path("id").asLong();
        // 付款截图属于财务凭证，放在财务目录
        String key = jdbc.queryForObject("select file_key from biz_attachment where id = ?", String.class, id);
        assertTrue(key.matches("tenant/\\d+/finance/\\d{6}/[0-9a-f]{32}\\.png"), key);
        return id;
    }

    private Map<String, Object> payBody(int method, String amount, Map<Long, String> allocations, String token) throws Exception {
        Map<String, Object> b = new HashMap<>();
        b.put("method", method);
        if (method == 1) {
            b.put("bankAccountId", account);
        }
        b.put("payDate", LocalDate.now().toString());
        b.put("amount", new BigDecimal(amount));
        b.put("attachmentIds", List.of(screenshot(token)));
        List<Map<String, Object>> lines = new ArrayList<>();
        allocations.forEach((k, v) -> lines.add(Map.of("payableId", k, "amount", new BigDecimal(v))));
        b.put("allocations", lines);
        b.put("idempotencyKey", UUID.randomUUID().toString());
        return b;
    }

    private JsonNode pay(Map<String, Object> body, String token) throws Exception {
        return call(json(post(PY), write(body)), token);
    }

    // ---------------------------------------------------------------- 生成与付款计划

    @Test
    void supplierRenamed_payablePayeeFollows() throws Exception {
        long sup = supplier("旧名工控", null);
        long poId = orderedPo(sup, "R-1", 1, "100", List.of(term(100, 1, 0))).path("id").asLong();
        assertEquals("旧名工控", bySource(poId, admin).path("payeeName").asText());

        ok(call(json(put("/api/v1/masterdata/suppliers/" + sup), write(Map.of("name", "新名工控", "status", 1, "supplierType", 1))), admin));
        assertEquals("新名工控", bySource(poId, admin).path("payeeName").asText(), "按供应商关联，改名后收款方跟着变");
    }

    private long supplierAccount(long sup, int type, String name, String bank, String no, String phone, int isDefault) {
        jdbc.update("insert into supplier_bank_account (tenant_id, supplier_id, account_type, account_name, bank_name, account_no, "
                + "payee_phone, payee_id_no, is_default) values (0, ?, ?, ?, ?, ?, ?, 'cipher-not-returned', ?)",
                sup, type, name, bank, no, phone, isDefault);
        return jdbc.queryForObject("select max(id) from supplier_bank_account where supplier_id = ?", Long.class, sup);
    }

    @Test
    void payeeAccounts_listedForPayment_recordedAsSnapshot_typeChecked() throws Exception {
        long sup = supplier("深圳捷运", null);
        long other = supplier("别家供应商", null);
        long pub2 = supplierAccount(sup, 1, "深圳捷运", "中国工商银行深圳南山支行", "4000021309100123456", "", 0);
        long pub = supplierAccount(sup, 1, "深圳捷运", "招商银行深圳分行科技园支行", "755912345678901", "", 1);
        long priv = supplierAccount(sup, 2, "王建国", "中国农业银行义乌稠城支行", "6228480408123456789", "13812345678", 0);
        long foreign = supplierAccount(other, 1, "别家", "建设银行", "6217000011112222", "", 1);
        long poId = orderedPo(sup, "PA-1", 1, "300", List.of(term(100, 1, 0))).path("id").asLong();
        long apId = bySource(poId, admin).path("id").asLong();

        JsonNode list = ok(call(get(PY + "/payee-accounts").param("payableId", String.valueOf(apId)), admin));
        assertEquals(3, list.size(), list.toString());
        assertEquals(pub, list.get(0).path("id").asLong(), "默认账户在前");
        assertEquals("755912345678901", list.get(0).path("accountNo").asText(), "登记付款时给完整账号");
        assertEquals(pub2, list.get(1).path("id").asLong());
        JsonNode p = list.get(2);
        assertEquals(2, p.path("accountType").asInt());
        assertEquals("138****5678", p.path("payeePhoneMasked").asText());
        assertFalse(p.toString().contains("cipher"), "不返回身份证号");
        // 垫付登记权限也能看
        assertEquals(3, ok(call(get(PY + "/payee-accounts").param("payableId", String.valueOf(apId)), lin)).size());

        Map<String, Object> body = payBody(1, "100.00", Map.of(apId, "100.00"), admin);
        body.put("payeeAccountId", priv);
        assertEquals("公司对公请选择对方的对公账户", fail(pay(body, admin)).path("message").asText());
        body.put("payeeAccountId", foreign);
        assertEquals("对方收款账户不存在，请刷新后重试", fail(pay(body, admin)).path("message").asText());
        body.put("payeeAccountId", pub);
        JsonNode paid = ok(pay(body, admin));
        assertEquals("对公 · 招商银行深圳分行科技园支行 · 深圳捷运 ****8901", paid.path("payeeAccount").asText());
        // 改了供应商资料，已登记的付款单不变
        jdbc.update("update supplier_bank_account set bank_name = '改过的银行' where id = ?", pub);
        JsonNode rec = ok(call(get(PY).param("keyword", paid.path("paymentNo").asText()), admin)).path("records").get(0);
        assertEquals("对公 · 招商银行深圳分行科技园支行 · 深圳捷运 ****8901", rec.path("payeeAccount").asText());

        // 员工垫付不限类型；不选也可以
        Map<String, Object> adv = payBody(2, "100.00", Map.of(apId, "100.00"), lin);
        adv.put("payeeAccountId", priv);
        assertEquals("对私 · 中国农业银行义乌稠城支行 · 王建国 ****6789", ok(pay(adv, lin)).path("payeeAccount").asText());
        assertEquals("", ok(pay(payBody(1, "100.00", Map.of(apId, "100.00"), admin), admin)).path("payeeAccount").asText());
    }

    @Test
    void confirmCreatesPayable_installments_companyPayment_dueAfterReceipt() throws Exception {
        long sup = supplier("深圳工控", null);
        JsonNode po = orderedPo(sup, "A-1", 10, "1000", List.of(term(30, 1, 0), term(70, 3, 0)));
        long poId = po.path("id").asLong();

        JsonNode ap = bySource(poId, lin);
        assertEquals("AP" + today() + "001", ap.path("payableNo").asText(), "内部单据不带前缀");
        assertEquals("深圳工控", ap.path("payeeName").asText());
        assertEquals(1, ap.path("payeeType").asInt());
        money("10000.00", ap.path("amount"));
        assertEquals(1, ap.path("status").asInt());
        assertEquals(2, ap.path("installments").size());
        money("3000.00", ap.path("installments").get(0).path("amount"));
        assertEquals(LocalDate.now().toString(), ap.path("installments").get(0).path("dueDate").asText());
        money("7000.00", ap.path("installments").get(1).path("amount"));
        assertTrue(blank(ap.path("installments").get(1).path("dueDate")), "入库后的期次待入库");
        assertEquals("30% 下单后 · 70% 入库后", ap.path("paymentTerms").asText());
        long apId = ap.path("id").asLong();
        // 当期应付：第 1 期下单后今天到期；第 2 期待入库不计入（spec「登记付款」默认只付到期的定金）
        String md = LocalDate.now().format(java.time.format.DateTimeFormatter.ofPattern("MM-dd"));
        JsonNode row = ok(call(get(AP), admin)).path("records").get(0);
        money("3000.00", row.path("dueNowAmount"));
        assertEquals("第 1 期 30% 下单后，" + md + " 到期", row.path("dueNowNote").asText());
        JsonNode openRow = ok(call(get(AP + "/" + apId + "/open"), admin)).get(0);
        money("3000.00", openRow.path("dueNowAmount"));
        assertTrue(blank(openRow.path("businessUnitId")), "销售订单没有事业部时不认");
        // BUS-123：采购订单的销售订单都在同一个事业部时，应付带出该事业部，登记付款按它带出默认付款账户
        jdbc.update("update sales_order set business_unit_id = 77 where id in (select so_id from purchase_order_item where po_id = ?)", poId);
        assertEquals(77, ok(call(get(AP + "/" + apId + "/open"), admin)).get(0).path("businessUnitId").asInt());

        // 财务登记预付：核销第 1 期
        JsonNode paid = ok(pay(payBody(1, "3000.00", Map.of(apId, "3000.00"), admin), admin));
        assertEquals("PY" + today() + "001", paid.path("paymentNo").asText());
        ap = bySource(poId, admin);
        assertEquals(2, ap.path("status").asInt());
        assertEquals(3, ap.path("installments").get(0).path("status").asInt());
        money("7000.00", ap.path("unpaidAmount"));
        assertEquals(1, ap.path("payments").size());
        // 都没到期：取最早一期（待入库）
        row = ok(call(get(AP), admin)).path("records").get(0);
        money("7000.00", row.path("dueNowAmount"));
        assertEquals("第 2 期 70% 入库后，待入库", row.path("dueNowNote").asText());
        // 采购订单列表：付款列与付款状态筛选
        JsonNode list = ok(call(json(post(PO + "/page"), write(Map.of("payStatus", "PARTIAL"))), admin));
        assertEquals(1, list.path("total").asInt());
        assertEquals(2, list.path("records").get(0).path("payStatus").asInt());
        money("3000.00", list.path("records").get(0).path("paidAmount"));
        assertEquals(0, ok(call(json(post(PO + "/page"), write(Map.of("payStatus", "PAID"))), admin)).path("total").asInt());

        // 全部入库后第 2 期有到期日
        long shipItem = po.path("items").get(0).path("id").asLong();
        JsonNode s = ok(call(json(post(SHIP), write(Map.of("poId", poId, "carrier", "顺丰", "trackingNo", "SF123456",
                "shipDate", LocalDate.now().toString(), "items", List.of(Map.of("poItemId", shipItem, "quantity", 10))))), lin));
        long shipmentId = s.path("shipment").path("id").asLong();
        JsonNode form = ok(call(get(GR + "/shipments/" + shipmentId), admin));
        ok(call(json(post(GR), write(Map.of("shipmentId", shipmentId, "receivedDate", LocalDate.now().toString(),
                "items", List.of(Map.of("shipmentItemId", form.path("shipment").path("items").get(0).path("id").asLong(),
                        "receivedQty", 10, "qualifiedQty", 10, "defectiveQty", 0))))), admin));
        ap = bySource(poId, admin);
        assertEquals(LocalDate.now().toString(), ap.path("installments").get(1).path("dueDate").asText());
        assertEquals(LocalDate.now().toString(), ap.path("nextDueDate").asText());

        // 列表、统计、筛选
        JsonNode page = ok(call(get(AP).param("due", "MONTH"), admin));
        assertEquals(1, page.path("total").asInt());
        JsonNode stats = ok(call(get(AP + "/stats"), admin));
        money("7000.00", stats.path("monthDue"));
        assertEquals(0, ok(call(get(AP).param("due", "OVERDUE"), admin)).path("total").asInt());
        // 采购员没有应付单菜单
        assertFalse(call(get(AP), lin).path("code").asInt() == 0);
    }

    @Test
    void discountAndShortReduceAmount_cancelMakesCredit_refundAndOffset() throws Exception {
        long sup = supplier("苏州欧姆龙一级", null);
        JsonNode po = orderedPo(sup, "B-1", 10, "500", List.of(term(100, 1, 0)));
        long poId = po.path("id").asLong();
        long apId = bySource(poId, admin).path("id").asLong();
        ok(pay(payBody(1, "5000.00", Map.of(apId, "5000.00"), admin), admin));
        assertEquals(3, bySource(poId, admin).path("status").asInt());

        // 到货：实收 10、合格 8，不良 2 折价接收 ¥100；少发 0
        long poItem = po.path("items").get(0).path("id").asLong();
        JsonNode s = ok(call(json(post(SHIP), write(Map.of("poId", poId, "carrier", "顺丰", "trackingNo", "SF99887766",
                "shipDate", LocalDate.now().toString(), "items", List.of(Map.of("poItemId", poItem, "quantity", 10))))), lin));
        long shipmentId = s.path("shipment").path("id").asLong();
        JsonNode form = ok(call(get(GR + "/shipments/" + shipmentId), admin));
        ok(call(json(post(GR), write(Map.of("shipmentId", shipmentId, "receivedDate", LocalDate.now().toString(),
                "items", List.of(Map.of("shipmentItemId", form.path("shipment").path("items").get(0).path("id").asLong(),
                        "receivedQty", 10, "qualifiedQty", 8, "defectiveQty", 2))))), admin));
        long diff = jdbc.queryForObject("select id from receiving_discrepancy where po_id = ? and type = 2", Long.class, poId);
        ok(call(json(post(DIFF + "/" + diff + "/handle"), write(Map.of("resolution", 5, "discountAmount", 100, "note", "外壳划伤"))), lin));
        JsonNode ap = bySource(poId, admin);
        money("4900.00", ap.path("amount"));
        money("100.00", ap.path("creditAmount"));
        assertEquals(3, ap.path("status").asInt());
        // 应付详情按算式排（UI-139 第 7 批 C1）：有欠款时 已付 - 应付 = 供应商欠款，未付为 0
        assertEquals(0, ap.path("paidAmount").decimalValue().subtract(ap.path("amount").decimalValue())
                .compareTo(ap.path("creditAmount").decimalValue()));
        money("0.00", ap.path("unpaidAmount"));

        // 退款 ¥40，剩余欠款 ¥60 抵扣另一张采购订单
        Map<String, Object> refund = new HashMap<>();
        refund.put("payableId", apId);
        refund.put("amount", 40);
        refund.put("refundDate", LocalDate.now().toString());
        refund.put("bankAccountId", account);
        refund.put("attachmentIds", List.of(screenshot(admin)));
        refund.put("idempotencyKey", UUID.randomUUID().toString());
        ok(call(json(post(PY + "/refunds"), write(refund)), admin));
        money("60.00", bySource(poId, admin).path("creditAmount"));
        refund.put("amount", 100);
        refund.put("idempotencyKey", UUID.randomUUID().toString());
        assertEquals("退款不能超过欠款 60.00", fail(call(json(post(PY + "/refunds"), write(refund)), admin)).path("message").asText());

        JsonNode po2 = orderedPo(sup, "B-2", 1, "300", List.of(term(100, 1, 0)));
        long ap2 = bySource(po2.path("id").asLong(), admin).path("id").asLong();
        JsonNode open = ok(call(get(AP + "/" + ap2 + "/open"), admin));
        assertEquals(2, open.size(), "同一收款方有未付或欠款的都列出");
        Map<String, Object> body = payBody(1, "240.00", Map.of(ap2, "300.00"), admin);
        body.put("credits", List.of(Map.of("payableId", apId, "amount", new BigDecimal("60.00"))));
        JsonNode offset = ok(pay(body, admin));
        money("60.00", offset.path("creditUsed"));
        assertEquals(3, bySource(po2.path("id").asLong(), admin).path("status").asInt());
        money("0.00", bySource(poId, admin).path("creditAmount"));

        // 作废抵扣的那笔：两边恢复
        ok(call(json(post(PY + "/" + offset.path("id").asLong() + "/void"), write(Map.of("reason", "金额填错"))), admin));
        money("60.00", bySource(poId, admin).path("creditAmount"));
        assertEquals(1, bySource(po2.path("id").asLong(), admin).path("status").asInt());
        assertTrue(ok(call(get(PY).param("showVoid", "true").param("keyword", offset.path("paymentNo").asText()), admin))
                .path("records").get(0).path("voided").asBoolean());
        assertEquals(0, ok(call(get(PY).param("keyword", offset.path("paymentNo").asText()), admin)).path("total").asInt(),
                "作废的默认不显示");
    }

    @Test
    void cancelAfterPrepayClosesWithCredit() throws Exception {
        long sup = supplier("东莞汇川代理", null);
        JsonNode po = orderedPo(sup, "C-1", 2, "1000", List.of(term(30, 1, 0), term(70, 3, 0)));
        long poId = po.path("id").asLong();
        long apId = bySource(poId, admin).path("id").asLong();
        ok(pay(payBody(1, "600.00", Map.of(apId, "600.00"), admin), admin));
        ok(call(json(post(PO + "/" + poId + "/cancel"), "{\"reason\":\"供应商缺货\",\"refund\":false}"), admin));
        JsonNode ap = bySource(poId, admin);
        assertEquals(4, ap.path("status").asInt());
        money("0.00", ap.path("amount"));
        money("600.00", ap.path("creditAmount"));
        assertTrue(blank(ap.path("nextDueDate")));
        // 已关闭但有欠款的默认仍显示
        assertEquals(1, ok(call(get(AP).param("hasCredit", "true"), admin)).path("total").asInt());
        // 已关闭的不能再核销
        assertEquals("应付单 " + ap.path("payableNo").asText() + " 已关闭，不能再核销",
                fail(pay(payBody(1, "1.00", Map.of(apId, "1.00"), admin), admin)).path("message").asText());
    }

    @Test
    void advancePayment_validation_idempotency_voidPermission() throws Exception {
        long sup = supplier("华控自动化", null);
        JsonNode po = orderedPo(sup, "D-1", 1, "860", List.of(term(100, 1, 0)));
        long poId = po.path("id").asLong();
        long apId = bySource(poId, lin).path("id").asLong();

        // 采购员不能登记公司对公
        assertEquals("没有「付款登记」权限，公司对公付款由财务登记",
                fail(pay(payBody(1, "860.00", Map.of(apId, "860.00"), lin), lin)).path("message").asText());
        // 超过未付
        assertEquals("应付单 " + bySource(poId, lin).path("payableNo").asText() + " 未付金额已变化，请刷新后重试",
                fail(pay(payBody(2, "900.00", Map.of(apId, "900.00"), lin), lin)).path("message").asText());
        // 没有截图
        Map<String, Object> noFile = payBody(2, "860.00", Map.of(apId, "860.00"), lin);
        noFile.put("attachmentIds", List.of());
        assertEquals("请上传付款截图", fail(pay(noFile, lin)).path("message").asText());
        // 合计不等
        assertEquals("核销合计须等于付款金额加欠款抵扣",
                fail(pay(payBody(2, "800.00", Map.of(apId, "860.00"), lin), lin)).path("message").asText());

        // 员工垫付，重复提交只生成一笔
        Map<String, Object> body = payBody(2, "860.00", Map.of(apId, "860.00"), lin);
        JsonNode first = ok(pay(body, lin));
        JsonNode again = ok(pay(body, lin));
        assertEquals(first.path("id").asLong(), again.path("id").asLong());
        assertEquals("it_lin", first.path("advanceUser").asText());
        assertEquals(1, first.path("reimburseStatus").asInt(), "进入待报销");
        assertEquals(1, jdbc.queryForObject("select count(*) from fin_payment where tenant_id = 0", Integer.class));
        assertEquals(3, bySource(poId, lin).path("status").asInt());

        // 付款单：按垫付人筛选、统计
        JsonNode list = ok(call(get(PY).param("method", "2").param("advanceUser", "it_lin"), admin));
        assertEquals(1, list.path("total").asInt());
        JsonNode stats = ok(call(get(PY + "/stats"), admin));
        money("860.00", stats.path("advance"));
        money("0.00", stats.path("company"));
        // 付款管理页头按算式排（UI-139 第 7 批 C1）：公司对公 + 员工垫付 + 私对私 = 付款合计
        assertEquals(0, stats.path("company").decimalValue().add(stats.path("advance").decimalValue())
                .add(stats.path("personal").decimalValue()).compareTo(stats.path("total").decimalValue()));

        // 登记人本人可以作废
        ok(call(json(post(PY + "/" + first.path("id").asLong() + "/void"), write(Map.of("reason", "重复"))), lin));
        assertEquals(1, bySource(poId, lin).path("status").asInt());
        assertEquals("付款单已作废",
                fail(call(json(post(PY + "/" + first.path("id").asLong() + "/void"), write(Map.of("reason", "x"))), admin)).path("message").asText());
    }

    private Map<String, Object> group(String amount, String cny, List<Long> payables) throws Exception {
        Map<String, Object> g = new HashMap<>();
        g.put("bankAccountId", account);
        g.put("amount", new BigDecimal(amount));
        if (cny != null) {
            g.put("amountCny", new BigDecimal(cny));
        }
        g.put("attachmentIds", List.of(screenshot(admin)));
        g.put("payableIds", payables);
        return g;
    }

    private JsonNode batch(String key, List<Map<String, Object>> groups) throws Exception {
        return call(json(post(PY + "/batch"), write(Map.of("method", 1, "payDate", LocalDate.now().toString(),
                "idempotencyKey", key, "groups", groups))), admin);
    }

    /** spec「批量付款」：跨收款方每组一笔；金额改小按到期日核销；一组失败整批回滚；重复提交不重复生成 */
    @Test
    void batchPayment_perPayeeGroup_dueDateOrder_allOrNothing() throws Exception {
        long a = supplier("华强电子", null);
        long b = supplier("工控之家", null);
        long a1 = bySource(orderedPo(a, "B-1", 1, "2400", List.of(term(100, 1, 0))).path("id").asLong(), admin).path("id").asLong();
        long a2 = bySource(orderedPo(a, "B-2", 1, "1260", List.of(term(100, 1, 0))).path("id").asLong(), admin).path("id").asLong();
        long b1 = bySource(orderedPo(b, "B-3", 1, "1200", List.of(term(100, 1, 0))).path("id").asLong(), admin).path("id").asLong();
        // a2 先到期：金额改小时先核销 a2
        jdbc.update("update fin_payable set next_due_date = ? where id = ?", LocalDate.now().plusDays(3), a1);
        jdbc.update("update fin_payable set next_due_date = ? where id = ?", LocalDate.now().plusDays(1), a2);

        // 超过未付合计：整批不保存，提示是哪一组
        JsonNode bad = fail(batch("b-over", List.of(group("1200.00", null, List.of(b1)), group("9999.00", null, List.of(a1, a2)))));
        assertTrue(bad.path("message").asText().startsWith("华强电子（CNY）：付款金额超过未付合计"), bad.toString());
        assertEquals(0, jdbc.queryForObject("select count(*) from fin_payment where idempotency_key like 'b-over%'", Integer.class));
        // 同一张应付单不能出现在两组
        assertEquals("同一张应付单不能重复付款",
                fail(batch("b-dup", List.of(group("1200.00", null, List.of(b1)), group("100.00", null, List.of(b1))))).path("message").asText());

        List<Map<String, Object>> groups = List.of(group("3000.00", null, List.of(a1, a2)), group("1200.00", null, List.of(b1)));
        JsonNode done = ok(batch("b-ok", groups));
        assertEquals(2, done.size());
        assertEquals(0, new BigDecimal("1260.00").compareTo(
                jdbc.queryForObject("select amount from fin_payment_allocation where payable_id = ?", BigDecimal.class, a2)));
        assertEquals(0, new BigDecimal("1740.00").compareTo(
                jdbc.queryForObject("select amount from fin_payment_allocation where payable_id = ?", BigDecimal.class, a1)));
        assertEquals(3, jdbc.queryForObject("select status from fin_payable where id = ?", Integer.class, a2));
        assertEquals(2, jdbc.queryForObject("select status from fin_payable where id = ?", Integer.class, a1));
        assertEquals(3, jdbc.queryForObject("select status from fin_payable where id = ?", Integer.class, b1));
        // 同一批次重复提交：不重复生成
        ok(batch("b-ok", groups));
        assertEquals(2, jdbc.queryForObject("select count(*) from fin_payment where idempotency_key like 'b-ok%'", Integer.class));
    }

    @Test
    void usdPaymentRecordsActualRate() throws Exception {
        long sup = supplier("Omron HK", null);
        JsonNode po = orderedPo(sup, "E-1", 1, "1000", List.of(term(100, 1, 0)));
        long poId = po.path("id").asLong();
        // 改为美元采购订单：直接改库模拟外币下单（汇率 7.1）
        jdbc.update("update purchase_order set currency_code = 'USD', exchange_rate = 7.100000 where id = ?", poId);
        jdbc.update("update fin_payable set currency_code = 'USD', exchange_rate = 7.100000 where source_id = ? and source_type = 1", poId);
        long apId = bySource(poId, admin).path("id").asLong();
        Map<String, Object> body = payBody(1, "1000.00", Map.of(apId, "1000.00"), admin);
        assertEquals("外币付款请填写实付人民币", fail(pay(body, admin)).path("message").asText());
        body.put("amountCny", new BigDecimal("7180.00"));
        body.put("idempotencyKey", UUID.randomUUID().toString());
        JsonNode p = ok(pay(body, admin));
        assertEquals(0, new BigDecimal("7.180000").compareTo(p.path("actualRate").decimalValue()));
        JsonNode ap = bySource(poId, admin);
        assertEquals(3, ap.path("status").asInt());
        money("80.00", ap.path("exchangeDiff"));
    }

    /**
     * openspec inventory-costing 4.2：外币付款、作废付款后重算该采购订单的批次成本，生成成本调整单，来源单号为付款单号
     * （spec finance/inventory-cost「外币付清后调整」）。
     */
    @Test
    void usdPaymentAndVoid_generateCostAdjustWithPaymentNo() throws Exception {
        long sup = supplier("Omron HK", null);
        JsonNode po = orderedPo(sup, "E-2", 1, "1000", List.of(term(100, 1, 0)));
        long poId = po.path("id").asLong();
        long poItem = po.path("items").get(0).path("id").asLong();
        jdbc.update("update purchase_order set currency_code = 'USD', exchange_rate = 7.100000 where id = ?", poId);
        jdbc.update("update fin_payable set currency_code = 'USD', exchange_rate = 7.100000 where source_id = ? and source_type = 1", poId);
        long product = manualProduct("E-2");
        // 已入库 1 个（批次按下单汇率 7.1 计 ¥7,100.00）
        com.zhul.erp.framework.tenant.TenantContext.runAs(0, () -> tx.executeWithoutResult(s -> {
            com.zhul.erp.modules.inventory.entity.InvBatchDO b = invWarehouses.newBatch("GR-PAY-1", product, "",
                    com.zhul.erp.modules.inventory.constants.InvConstants.BATCH_PURCHASE, 1L, 1L, poItem, null, LocalDate.now(),
                    com.zhul.erp.modules.inventory.service.InventoryWarehouses.Price.ZERO);
            costing.initialize(b);
            posting.post(List.of(com.zhul.erp.modules.inventory.service.InventoryPosting.Line.of(
                    new com.zhul.erp.modules.inventory.service.InventoryPosting.Loc(invWarehouses.own().getId(), product, b.getId(), 1),
                    com.zhul.erp.modules.inventory.constants.InvConstants.OP_IN, 1, null,
                    com.zhul.erp.modules.inventory.service.InventoryPosting.Doc.of("PURCHASE_IN", "GR", 1L, "GR-PAY"))));
        }));
        long apId = bySource(poId, admin).path("id").asLong();
        Map<String, Object> body = payBody(1, "1000.00", Map.of(apId, "1000.00"), admin);
        body.put("amountCny", new BigDecimal("7180.00"));
        JsonNode p = ok(pay(body, admin));

        Map<String, Object> paid = jdbc.queryForMap("select reason, source_doc_type, source_doc_no, stock_amount from inv_cost_adjust"
                + " where tenant_id = 0 order by id desc limit 1");
        assertEquals(1, ((Number) paid.get("reason")).intValue(), "外币付款");
        assertEquals("PY", paid.get("source_doc_type"));
        assertEquals(p.path("paymentNo").asText(), paid.get("source_doc_no"));
        money("80.00", objectMapper.valueToTree(paid.get("stock_amount")));

        ok(call(json(post(PY + "/" + p.path("id").asLong() + "/void"), write(Map.of("reason", "金额填错"))), admin));
        Map<String, Object> voided = jdbc.queryForMap("select reason, source_doc_no, stock_amount from inv_cost_adjust"
                + " where tenant_id = 0 order by id desc limit 1");
        assertEquals(2, ((Number) voided.get("reason")).intValue(), "作废付款");
        assertEquals(p.path("paymentNo").asText(), voided.get("source_doc_no"));
        money("-80.00", objectMapper.valueToTree(voided.get("stock_amount")));
    }

    /** 某采购订单最新一张成本调整单：原因、来源单据类型与单号、在库调整金额 */
    private Map<String, Object> lastAdjust() {
        return jdbc.queryForMap("select reason, source_doc_type, source_doc_no, stock_amount from inv_cost_adjust where tenant_id = 0"
                + " order by id desc limit 1");
    }

    private long adjustCount() {
        return jdbc.queryForObject("select count(*) from inv_cost_adjust where tenant_id = 0", Long.class);
    }

    /**
     * openspec inventory-costing 4.2：折价接收、重新打开折价、采购订单补登费用后重算批次成本，
     * 成本调整单的来源单号为采购订单号。
     */
    @Test
    void discountReopenAndPoFee_generateCostAdjustWithPoNo() throws Exception {
        long sup = supplier("苏州欧姆龙二级", null);
        JsonNode po = orderedPo(sup, "C-1", 10, "500", List.of(term(100, 1, 0)));
        long poId = po.path("id").asLong();
        String poNo = po.path("poNo").asText();
        long poItem = po.path("items").get(0).path("id").asLong();
        jdbc.update("update purchase_order_item set product_id = ? where id = ?", manualProduct("C-1"), poItem);

        // 到货 10，合格 8、不良 2 → 入库生成批次（单位成本 500）
        JsonNode s = ok(call(json(post(SHIP), write(Map.of("poId", poId, "carrier", "顺丰", "trackingNo", "SF99887767",
                "shipDate", LocalDate.now().toString(), "items", List.of(Map.of("poItemId", poItem, "quantity", 10))))), lin));
        long shipmentId = s.path("shipment").path("id").asLong();
        JsonNode form = ok(call(get(GR + "/shipments/" + shipmentId), admin));
        ok(call(json(post(GR), write(Map.of("shipmentId", shipmentId, "receivedDate", LocalDate.now().toString(),
                "items", List.of(Map.of("shipmentItemId", form.path("shipment").path("items").get(0).path("id").asLong(),
                        "receivedQty", 10, "qualifiedQty", 8, "defectiveQty", 2))))), admin));
        assertEquals(1L, jdbc.queryForObject("select count(*) from inv_batch where tenant_id = 0 and po_item_id = ?", Long.class, poItem));
        long before = adjustCount();

        // 不良 2 个折价接收 ¥100：批次单位成本 −10（100 ÷ 10 个）
        long diff = jdbc.queryForObject("select id from receiving_discrepancy where po_id = ? and type = 2", Long.class, poId);
        ok(call(json(post(DIFF + "/" + diff + "/handle"), write(Map.of("resolution", 5, "discountAmount", 100, "note", "外壳划伤"))), lin));
        assertEquals(before + 1, adjustCount());
        Map<String, Object> a = lastAdjust();
        assertEquals(5, ((Number) a.get("reason")).intValue(), "折价接收");
        assertEquals("PO", a.get("source_doc_type"));
        assertEquals(poNo, a.get("source_doc_no"));
        money("-100.00", objectMapper.valueToTree(a.get("stock_amount")));

        // 重新打开折价：成本恢复
        ok(call(post(DIFF + "/" + diff + "/reopen"), lin));
        a = lastAdjust();
        assertEquals(6, ((Number) a.get("reason")).intValue(), "重新打开折价");
        assertEquals(poNo, a.get("source_doc_no"));
        money("100.00", objectMapper.valueToTree(a.get("stock_amount")));

        // 采购订单补登运费 ¥50：单位成本 +5
        Map<String, Object> body = poBody(po(poId, admin), "500");
        body.put("fees", List.of(Map.of("feeName", "运费", "feeType", 1, "amount", 50)));
        ok(savePo(poId, body, admin));
        a = lastAdjust();
        assertEquals(4, ((Number) a.get("reason")).intValue(), "采购订单费用");
        assertEquals(poNo, a.get("source_doc_no"));
        money("50.00", objectMapper.valueToTree(a.get("stock_amount")));
    }

    /** openspec inventory-costing 4.2：外币供应商退款改变实付汇率，成本调整单的来源单号为退款单号 */
    @Test
    void usdSupplierRefund_generatesCostAdjustWithRefundNo() throws Exception {
        long sup = supplier("Omron SG", null);
        JsonNode po = orderedPo(sup, "D-1", 10, "100", List.of(term(100, 1, 0)));
        long poId = po.path("id").asLong();
        long poItem = po.path("items").get(0).path("id").asLong();
        jdbc.update("update purchase_order set currency_code = 'USD', exchange_rate = 7.100000 where id = ?", poId);
        jdbc.update("update fin_payable set currency_code = 'USD', exchange_rate = 7.100000 where source_id = ? and source_type = 1", poId);
        jdbc.update("update purchase_order_item set product_id = ? where id = ?", manualProduct("D-1"), poItem);
        long apId = bySource(poId, admin).path("id").asLong();
        Map<String, Object> paid = payBody(1, "1000.00", Map.of(apId, "1000.00"), admin);
        paid.put("amountCny", new BigDecimal("7100.00"));
        ok(pay(paid, admin));

        JsonNode s = ok(call(json(post(SHIP), write(Map.of("poId", poId, "carrier", "DHL", "trackingNo", "DHL5566778",
                "shipDate", LocalDate.now().toString(), "items", List.of(Map.of("poItemId", poItem, "quantity", 10))))), lin));
        long shipmentId = s.path("shipment").path("id").asLong();
        JsonNode form = ok(call(get(GR + "/shipments/" + shipmentId), admin));
        ok(call(json(post(GR), write(Map.of("shipmentId", shipmentId, "receivedDate", LocalDate.now().toString(),
                "items", List.of(Map.of("shipmentItemId", form.path("shipment").path("items").get(0).path("id").asLong(),
                        "receivedQty", 10, "qualifiedQty", 8, "defectiveQty", 2))))), admin));
        // 不良折价 100 美元 → 欠款 100 美元
        long diff = jdbc.queryForObject("select id from receiving_discrepancy where po_id = ? and type = 2", Long.class, poId);
        ok(call(json(post(DIFF + "/" + diff + "/handle"), write(Map.of("resolution", 5, "discountAmount", 100, "note", "划伤"))), lin));
        // 折价的调整达到上限、待确认：先确认，退款才会另生成一张（没确认时更新原来那张）
        Map<String, Object> pending = jdbc.queryForMap("select id, status, stock_amount, cogs_amount, other_amount from inv_cost_adjust"
                + " where tenant_id = 0 order by id desc limit 1");
        assertEquals(1, ((Number) pending.get("status")).intValue());
        ok(call(json(post("/api/v1/finance/cost-adjustments/" + pending.get("id") + "/confirm"), write(Map.of("stockAmount",
                pending.get("stock_amount"), "cogsAmount", pending.get("cogs_amount"), "otherAmount", pending.get("other_amount")))), admin));
        long before = adjustCount();

        // 供应商退回 100 美元，实收 ¥720（汇率 7.2）：净实付 ¥6,380 / 900 美元，实付汇率变化
        Map<String, Object> refund = new HashMap<>();
        refund.put("payableId", apId);
        refund.put("amount", 100);
        refund.put("amountCny", new BigDecimal("720.00"));
        refund.put("refundDate", LocalDate.now().toString());
        refund.put("bankAccountId", account);
        refund.put("attachmentIds", List.of(screenshot(admin)));
        refund.put("idempotencyKey", UUID.randomUUID().toString());
        JsonNode r = ok(call(json(post(PY + "/refunds"), write(refund)), admin));
        assertEquals(before + 1, adjustCount());
        Map<String, Object> a = lastAdjust();
        assertEquals(3, ((Number) a.get("reason")).intValue(), "供应商退款");
        assertEquals("PY", a.get("source_doc_type"));
        assertEquals(r.path("paymentNo").asText(), a.get("source_doc_no"));
    }

    /** openspec payable-payment-method：采购订单付款方式改了写日志、应付同步、可按付款方式筛选；运费账单取货代默认账户类型 */
    @Test
    void payMethod_followsPurchaseOrder_filter_statementByForwarderAccount() throws Exception {
        long sup = supplier("对私工控", null);
        long poId = orderedPo(sup, "PM-1", 1, "100", List.of(term(100, 1, 0))).path("id").asLong();
        assertEquals(2, po(poId, admin).path("payMethod").asInt(), "不开票的草稿默认对私");
        assertEquals(2, bySource(poId, admin).path("payMethod").asInt());

        Map<String, Object> body = poBody(po(poId, admin), null);
        body.put("payMethod", 1);
        ok(savePo(poId, body, admin));
        assertEquals(1, bySource(poId, admin).path("payMethod").asInt(), "采购订单改为对公，应付同步");
        assertEquals(1, jdbc.queryForObject("select count(*) from purchase_order_log where po_id = ? and content like ?",
                Integer.class, poId, "%付款方式：对私 → 对公%"));
        body.remove("payMethod");
        ok(savePo(poId, body, admin));
        assertEquals(1, po(poId, admin).path("payMethod").asInt(), "没传付款方式时保留原值");
        body.put("payMethod", 3);
        fail(savePo(poId, body, admin));

        long other = orderedPo(supplier("对私二号", null), "PM-2", 1, "100", List.of(term(100, 1, 0))).path("id").asLong();
        long otherAp = bySource(other, admin).path("id").asLong();
        JsonNode priv = ok(call(get(AP).param("payMethod", "2"), admin)).path("records");
        List<Long> privIds = new ArrayList<>();
        priv.forEach(r -> {
            assertEquals(2, r.path("payMethod").asInt());
            privIds.add(r.path("id").asLong());
        });
        assertTrue(privIds.contains(otherAp));
        assertFalse(privIds.contains(bySource(poId, admin).path("id").asLong()));

        long fwd = supplier("捷运对私", null);
        supplierAccount(fwd, 2, "王建国", "农业银行", "6228480408123456789", "13800005678", 1);
        long bare = supplier("没账户货代", null);
        jdbc.update("insert into forwarder_statement (tenant_id, forwarder_id, period, status, our_total, statement_total, confirmed_at) "
                + "values (0, ?, '2026-11', 2, 100.00, 100.00, now()), (0, ?, '2026-11', 2, 50.00, 50.00, now())", fwd, bare);
        backfill.run(null);
        assertEquals(2, jdbc.queryForObject("select p.pay_method from fin_payable p join forwarder_statement s on s.id = p.source_id "
                + "where p.source_type = 2 and s.forwarder_id = ?", Integer.class, fwd), "取货代默认账户类型");
        assertEquals(0, jdbc.queryForObject("select p.pay_method from fin_payable p join forwarder_statement s on s.id = p.source_id "
                + "where p.source_type = 2 and s.forwarder_id = ?", Integer.class, bare), "没有默认账户为未定");
    }

    @Test
    void backfillCreatesMissingPayables_onlyOnce() throws Exception {
        long sup = supplier("老供应商", null);
        JsonNode po = orderedPo(sup, "F-1", 1, "100", List.of(term(100, 1, 0)));
        long poId = po.path("id").asLong();
        jdbc.update("delete from fin_payable_installment where tenant_id = 0");
        jdbc.update("delete from fin_payable where tenant_id = 0");
        long forwarder = supplier("深圳捷运", null);
        jdbc.update("insert into forwarder_statement (tenant_id, forwarder_id, period, status, our_total, statement_total, confirmed_at) "
                + "values (0, ?, '2026-10', 2, 3200.00, 3250.00, now())", forwarder);
        long st = jdbc.queryForObject("select max(id) from forwarder_statement where tenant_id = 0", Long.class);

        backfill.run(null);
        backfill.run(null);
        assertEquals(2, jdbc.queryForObject("select count(*) from fin_payable where tenant_id = 0", Integer.class));
        money("100.00", bySource(poId, admin).path("amount"));
        JsonNode fwd = ok(call(get(AP + "/by-source").param("sourceType", "2").param("sourceId", String.valueOf(st)), admin));
        assertEquals(3, fwd.path("payeeType").asInt());
        assertEquals("深圳捷运", fwd.path("payeeName").asText());
        money("3250.00", fwd.path("amount"));
        assertEquals("运费账单 2026-10", fwd.path("sourceNo").asText());
        assertEquals(LocalDate.now().toString(), fwd.path("nextDueDate").asText());
    }

    @Test
    void shortNoResendReducesPayable_tenantIsolation() throws Exception {
        long sup = supplier("宁波伺服", null);
        JsonNode po = orderedPo(sup, "G-1", 10, "904", List.of(term(100, 3, 0)));
        long poId = po.path("id").asLong();
        long poItem = po.path("items").get(0).path("id").asLong();
        JsonNode s = ok(call(json(post(SHIP), write(Map.of("poId", poId, "carrier", "顺丰", "trackingNo", "SF55667788",
                "shipDate", LocalDate.now().toString(), "items", List.of(Map.of("poItemId", poItem, "quantity", 10))))), lin));
        long shipmentId = s.path("shipment").path("id").asLong();
        JsonNode form = ok(call(get(GR + "/shipments/" + shipmentId), admin));
        ok(call(json(post(GR), write(Map.of("shipmentId", shipmentId, "receivedDate", LocalDate.now().toString(),
                "items", List.of(Map.of("shipmentItemId", form.path("shipment").path("items").get(0).path("id").asLong(),
                        "receivedQty", 8, "qualifiedQty", 8, "defectiveQty", 0))))), admin));
        assertTrue(blank(bySource(poId, admin).path("installments").get(0).path("dueDate")), "少发未处理，还没全部入库");
        long diff = jdbc.queryForObject("select id from receiving_discrepancy where po_id = ? and type = 1", Long.class, poId);
        ok(call(json(post(DIFF + "/" + diff + "/handle"), write(Map.of("resolution", 2, "note", "不补了"))), lin));
        JsonNode ap = bySource(poId, admin);
        money("7232.00", ap.path("amount"));
        assertEquals(LocalDate.now().toString(), ap.path("installments").get(0).path("dueDate").asText(), "少发不补后视为全部入库");

        // 其他租户看不到
        String other = jwtUtils.generateToken(Map.of("tenantId", 1009), "it_sales_admin", 3600);
        redis.opsForValue().set(com.zhul.erp.common.constants.RedisKeyConstants.TOKEN_PREFIX + other, "1");
        assertEquals(0, ok(call(get(AP), other)).path("total").asInt());
        assertTrue(blank(ok(call(get(AP + "/by-source").param("sourceType", "1").param("sourceId", String.valueOf(poId)), other))));
    }

    /** audit BUS-004：没有资金往来时改币种，应付跟着改；有付款后不能再改币种 */
    @Test
    void currencyChange_followsPayableUntilMoneyMoves() throws Exception {
        long sup = supplier("币种工控", null);
        long poId = orderedPo(sup, "CUR-1", 1, "100", List.of(term(100, 1, 0))).path("id").asLong();
        Map<String, Object> body = poBody(po(poId, admin), null);
        body.put("currencyCode", "USD");
        ok(savePo(poId, body, admin));
        Map<String, Object> ap = jdbc.queryForMap("select id, currency_code, amount, exchange_rate, amount_cny from fin_payable "
                + "where source_type = 1 and source_id = ?", poId);
        assertEquals("USD", ap.get("currency_code"), "应付币种随采购订单");
        money("100.00", new com.fasterxml.jackson.databind.node.DecimalNode((BigDecimal) ap.get("amount")));
        money("715.00", new com.fasterxml.jackson.databind.node.DecimalNode((BigDecimal) ap.get("amount_cny")));

        long apId = ((Number) ap.get("id")).longValue();
        Map<String, Object> pay = payBody(1, "40.00", Map.of(apId, "40.00"), admin);
        pay.put("amountCny", new BigDecimal("286.00"));
        ok(pay(pay, admin));
        body.put("currencyCode", "CNY");
        assertEquals("这张采购订单已有付款、欠款抵扣或退款，不能修改币种；如需修改，请先作废相关付款",
                fail(savePo(poId, body, admin)).path("message").asText());
        assertEquals("USD", jdbc.queryForObject("select currency_code from purchase_order where id = ?", String.class, poId));
        assertEquals("USD", jdbc.queryForObject("select currency_code from fin_payable where id = ?", String.class, apId));
    }

    /** audit BUS-050：采购订单已有采购退货单时不能改币种（退款或抵扣按采购退货单生成时的币种登记）；作废后可以改 */
    @Test
    void currencyChange_blockedWhilePurchaseReturnExists() throws Exception {
        long sup = supplier("退货币种工控", null);
        long poId = orderedPo(sup, "CUR-PR-1", 1, "100", List.of(term(100, 1, 0))).path("id").asLong();
        jdbc.update("insert into purchase_return (tenant_id, return_no, supplier_id, source_type, po_id, status, currency_code, exchange_rate) "
                + "values (0, 'ITBUS050', ?, 1, ?, 1, 'CNY', 1)", sup, poId);
        Map<String, Object> body = poBody(po(poId, admin), null);
        body.put("currencyCode", "USD");
        assertEquals("这张采购订单已有采购退货单，退款或抵扣按原币种登记，不能修改币种",
                fail(savePo(poId, body, admin)).path("message").asText());
        assertEquals("CNY", jdbc.queryForObject("select currency_code from purchase_order where id = ?", String.class, poId));

        jdbc.update("update purchase_return set status = 4 where return_no = 'ITBUS050'");
        ok(savePo(poId, body, admin));
        assertEquals("USD", jdbc.queryForObject("select currency_code from purchase_order where id = ?", String.class, poId),
                "采购退货单作废后可以改币种");
    }

    /** audit BUS-071：付款时登记优惠先锁采购订单再读，不会把并发提交的采购订单修改用旧值写回去 */
    @Test
    void discountOnPayment_locksOrderBeforeReading() throws Exception {
        long sup = supplier("并发优惠工控", null);
        long poId = orderedPo(sup, "DIS-LOCK-1", 1, "100", List.of(term(100, 1, 0))).path("id").asLong();
        java.util.concurrent.CountDownLatch held = new java.util.concurrent.CountDownLatch(1);
        // 另一事务先改采购订单并持锁一会儿再提交（如登记已开票、撤销已开票这类不经过应付锁的写操作）
        Thread other = new Thread(() -> tx.executeWithoutResult(st -> {
            jdbc.update("update purchase_order set contract_no = 'IT-BUS071' where id = ?", poId);
            held.countDown();
            try {
                Thread.sleep(800);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        }), "bus071-other");
        other.start();
        assertTrue(held.await(10, java.util.concurrent.TimeUnit.SECONDS));
        TenantContext.runAs(0, () -> purchaseOrderService.addDiscountOnPayment(poId, "平台优惠", new BigDecimal("5")));
        other.join(10_000);
        assertEquals("IT-BUS071", jdbc.queryForObject("select contract_no from purchase_order where id = ?", String.class, poId),
                "登记优惠不能用读到的旧采购订单覆盖别人刚提交的修改");
        assertEquals(1, jdbc.queryForObject("select count(*) from purchase_order_fee where po_id = ? and fee_type = 2 and deleted_at is null",
                Integer.class, poId));
    }

    /** 反馈 11-05 第 13 条：采购订单记优惠，应付按实付结清；付款时可以顺手登记优惠 */
    @Test
    void discountRow_reducesPayable_andDiscountRegisteredOnPayment() throws Exception {
        long sup = supplier("优惠工控", null);
        long poId = orderedPo(sup, "DIS-1", 15, "96", List.of(term(100, 1, 0))).path("id").asLong();
        long apId = jdbc.queryForObject("select id from fin_payable where source_type = 1 and source_id = ?", Long.class, poId);
        money("1440.00", new com.fasterxml.jackson.databind.node.DecimalNode(
                jdbc.queryForObject("select amount from fin_payable where id = ?", BigDecimal.class, apId)));

        // 采购订单上加优惠：合计与应付同步减少，写操作日志
        Map<String, Object> body = poBody(po(poId, admin), null);
        body.put("fees", List.of(Map.of("feeName", "运费", "feeType", 1, "amount", new BigDecimal("30")),
                Map.of("feeName", "平台优惠", "feeType", 2, "amount", new BigDecimal("90"))));
        JsonNode saved = ok(savePo(poId, body, admin));
        money("1380.00", saved.path("totalAmount"));
        assertEquals(2, saved.path("fees").get(1).path("feeType").asInt());
        money("1380.00", new com.fasterxml.jackson.databind.node.DecimalNode(
                jdbc.queryForObject("select amount from fin_payable where id = ?", BigDecimal.class, apId)));
        assertTrue(jdbc.queryForObject("select content from purchase_order_log where po_id = ? order by id desc limit 1", String.class, poId)
                .contains("优惠 平台优惠 90.00"));

        // 优惠超过货款加费用
        body.put("fees", List.of(Map.of("feeName", "平台优惠", "feeType", 2, "amount", new BigDecimal("1441"))));
        assertEquals("优惠不能超过货款加费用", fail(savePo(poId, body, admin)).path("message").asText());

        // 去掉费用和优惠，回到 1440；付款时登记优惠 60
        body.put("fees", List.of());
        ok(savePo(poId, body, admin));
        Map<String, Object> equal = payBody(2, "1440.00", Map.of(apId, "1440.00"), lin);
        equal.put("discount", Map.of("name", "平台优惠"));
        assertEquals("付款金额已等于未付金额，不需要登记优惠", fail(pay(equal, lin)).path("message").asText());

        Map<String, Object> p = payBody(2, "1380.00", Map.of(apId, "1380.00"), lin);
        p.put("discount", Map.of("name", "淘宝优惠券"));
        ok(pay(p, lin));
        Map<String, Object> ap = jdbc.queryForMap("select amount, paid_amount, status from fin_payable where id = ?", apId);
        money("1380.00", new com.fasterxml.jackson.databind.node.DecimalNode((BigDecimal) ap.get("amount")));
        money("1380.00", new com.fasterxml.jackson.databind.node.DecimalNode((BigDecimal) ap.get("paid_amount")));
        assertEquals(3, ((Number) ap.get("status")).intValue(), "已付清");
        JsonNode after = po(poId, admin);
        money("1380.00", after.path("totalAmount"));
        assertEquals("淘宝优惠券", after.path("fees").get(0).path("feeName").asText());
        assertEquals(2, after.path("fees").get(0).path("feeType").asInt());
        money("60.00", after.path("fees").get(0).path("amount"));

        // 优惠记错：改成 50 后应付回到部分付款
        Map<String, Object> fix = poBody(after, null);
        fix.put("fees", List.of(Map.of("feeName", "淘宝优惠券", "feeType", 2, "amount", new BigDecimal("50"))));
        ok(savePo(poId, fix, admin));
        assertEquals(2, (int) jdbc.queryForObject("select status from fin_payable where id = ?", Integer.class, apId), "部分付款");
    }

    /** audit BUS-009：付款形成的欠款已抵扣到另一应付时，不能直接作废原付款；先作废抵扣再作废原付款可以 */
    @Test
    void voidPaymentWhoseCreditIsUsed_rejectedUntilOffsetVoided() throws Exception {
        long sup = supplier("依赖链工控", null);
        long poA = orderedPo(sup, "DEP-1", 1, "100", List.of(term(100, 1, 0))).path("id").asLong();
        long apA = bySource(poA, admin).path("id").asLong();
        JsonNode cash = ok(pay(payBody(1, "100.00", Map.of(apA, "100.00"), admin), admin));
        ok(call(json(post(PO + "/" + poA + "/cancel"), "{\"reason\":\"供应商缺货\",\"refund\":false}"), admin));
        money("100.00", bySource(poA, admin).path("creditAmount"));

        long poB = orderedPo(sup, "DEP-2", 1, "100", List.of(term(100, 1, 0))).path("id").asLong();
        long apB = bySource(poB, admin).path("id").asLong();
        Map<String, Object> body = payBody(1, "0.00", Map.of(apB, "100.00"), admin);
        body.put("credits", List.of(Map.of("payableId", apA, "amount", new BigDecimal("100.00"))));
        JsonNode offset = ok(pay(body, admin));
        assertEquals(3, bySource(poB, admin).path("status").asInt(), "B 已用欠款付清");

        assertEquals("这笔付款形成的欠款已被 " + offset.path("paymentNo").asText() + " 使用，请先作废这些单据",
                fail(call(json(post(PY + "/" + cash.path("id").asLong() + "/void"), write(Map.of("reason", "x"))), admin))
                        .path("message").asText());
        assertEquals(3, bySource(poB, admin).path("status").asInt(), "拒绝时不改任何数据");

        ok(call(json(post(PY + "/" + offset.path("id").asLong() + "/void"), write(Map.of("reason", "先撤抵扣"))), admin));
        ok(call(json(post(PY + "/" + cash.path("id").asLong() + "/void"), write(Map.of("reason", "再撤原付款"))), admin));
        money("0.00", bySource(poA, admin).path("creditAmount"));
        money("0.00", bySource(poA, admin).path("paidAmount"));
        money("0.00", bySource(poB, admin).path("paidAmount"));
    }

    /** audit BUS-019：外币欠款抵扣把来源的实付人民币按实付汇率转到目标，目标采购成本不会变成 0 */
    @Test
    void usdCreditOffset_carriesActualCnyToTarget() throws Exception {
        long sup = supplier("Omron Credit HK", null);
        long poA = orderedPo(sup, "UC-1", 1, "100", List.of(term(100, 1, 0))).path("id").asLong();
        long poB = orderedPo(sup, "UC-2", 1, "100", List.of(term(100, 1, 0))).path("id").asLong();
        for (long po : new long[] {poA, poB}) {
            // 直接改库模拟美元下单（汇率 7.15）
            jdbc.update("update purchase_order set currency_code = 'USD', exchange_rate = 7.150000 where id = ?", po);
            jdbc.update("update fin_payable set currency_code = 'USD', exchange_rate = 7.150000 where source_id = ? and source_type = 1", po);
        }
        long apA = bySource(poA, admin).path("id").asLong();
        long apB = bySource(poB, admin).path("id").asLong();
        Map<String, Object> cash = payBody(1, "100.00", Map.of(apA, "100.00"), admin);
        cash.put("amountCny", new BigDecimal("710.00"));
        ok(pay(cash, admin));
        ok(call(json(post(PO + "/" + poA + "/cancel"), "{\"reason\":\"供应商缺货\",\"refund\":false}"), admin));

        Map<String, Object> body = payBody(1, "0.00", Map.of(apB, "100.00"), admin);
        body.put("credits", List.of(Map.of("payableId", apA, "amount", new BigDecimal("100.00"))));
        ok(pay(body, admin));
        money("100.00", bySource(poB, admin).path("paidAmount"));
        money("710.00", bySource(poB, admin).path("paidCny"));
        money("0.00", bySource(poA, admin).path("paidCny"));
        assertEquals(0, jdbc.queryForObject("select count(*) from fin_payment_allocation where payable_id = ? and from_credit = 1 "
                + "and amount_cny <> 0 and deleted_at is null", Integer.class, apB), "抵扣行的现金流仍为 0");
    }

    // ---------------------------------------------------------------- 2026-11-10 反馈（feedback-1110-fee-order-contact-ap）

    @Test
    void zeroPriceOrder_payableAndInstallmentsPaid() throws Exception {
        long sup = supplier("样品供应商", null);
        JsonNode po = orderedPo(sup, "Z-1", 2, "0", List.of(term(30, 1, 0), term(70, 3, 0)));
        JsonNode ap = bySource(po.path("id").asLong(), admin);
        money("0", ap.path("amount"));
        assertEquals(3, ap.path("status").asInt(), "合计为 0 直接已付清");
        ap.path("installments").forEach(i -> assertEquals(3, i.path("status").asInt(), "金额为 0 的期次为已付清"));
        assertTrue(blank(ap.path("nextDueDate")));
    }

    @Test
    void settledByMigration_survivesResync_sortUnpaidFirst() throws Exception {
        long sup = supplier("历史供应商", null);
        long oldPo = orderedPo(sup, "H-1", 2, "100", List.of(term(100, 1, 0))).path("id").asLong();
        long newPo = orderedPo(sup, "H-2", 2, "100", List.of(term(100, 1, 0))).path("id").asLong();
        long paidPo = orderedPo(sup, "H-3", 1, "100", List.of(term(100, 1, 0))).path("id").asLong();
        long nonMigrated = orderedPo(sup, "H-4", 1, "100", List.of(term(100, 1, 0))).path("id").asLong();
        long withPayment = orderedPo(sup, "H-5", 1, "100", List.of(term(100, 1, 0))).path("id").asLong();
        jdbc.update("update purchase_order set migrated = 1, order_date = '2026-10-31' where id in (?, ?, ?)", oldPo, paidPo, withPayment);
        jdbc.update("update purchase_order set migrated = 1, order_date = '2026-11-01' where id = ?", newPo);
        jdbc.update("update purchase_order set order_date = '2026-10-01' where id = ?", nonMigrated);
        long paidAp = bySource(paidPo, admin).path("id").asLong();
        ok(pay(payBody(1, "100.00", Map.of(paidAp, "100.00"), admin), admin));
        long partAp = bySource(withPayment, admin).path("id").asLong();
        ok(pay(payBody(1, "50.00", Map.of(partAp, "50.00"), admin), admin));

        // 迁移语句：只标记历史迁移、11-01 之前、没有核销的
        String sql = new String(getClass().getResourceAsStream("/db/migration/V1.5.23__fee_order_settled_payable.sql").readAllBytes(),
                java.nio.charset.StandardCharsets.UTF_8);
        for (String stmt : sql.replaceAll("(?m)^--.*$", "").split(";")) {
            if (stmt.trim().startsWith("UPDATE")) {
                jdbc.update(stmt);
            }
        }
        JsonNode old = bySource(oldPo, admin);
        assertTrue(old.path("settledByMigration").asBoolean());
        assertEquals(3, old.path("status").asInt());
        money("0", old.path("unpaidAmount"));
        assertEquals(3, old.path("installments").get(0).path("status").asInt());
        assertEquals(0, old.path("payments").size(), "不生成付款记录");
        for (long other : List.of(newPo, nonMigrated, withPayment)) {
            assertFalse(bySource(other, admin).path("settledByMigration").asBoolean(), "不该标记：" + other);
        }
        assertEquals(2, bySource(withPayment, admin).path("status").asInt());

        // 重算后仍为已付清
        TenantContext.runAs(0, () -> payableSync.syncPurchaseOrder(oldPo));
        old = bySource(oldPo, admin);
        assertEquals(3, old.path("status").asInt());
        money("0", old.path("unpaidAmount"));

        // 默认排序：未付、部分付款在前
        JsonNode rows = ok(call(get(AP), admin)).path("records");
        boolean seenPaid = false;
        for (JsonNode r : rows) {
            boolean paid = r.path("status").asInt() >= 3;
            assertFalse(seenPaid && !paid, "已付清的排在未付之后：" + rows);
            seenPaid |= paid;
        }
    }

    // ---------------------------------------------------------------- 付款单（change finance-cash-docs）

    @Test
    void paymentDoc_detailAllocationsRelatedLogs_remark_readOnlyAfterVoid_buyerScope() throws Exception {
        long sup = supplier("深圳工控", null);
        long poId = orderedPo(sup, "A-1", 10, "1000", List.of(term(100, 1, 0))).path("id").asLong();
        long apId = bySource(poId, admin).path("id").asLong();
        long id = ok(pay(payBody(1, "3000.00", Map.of(apId, "3000.00"), admin), admin)).path("id").asLong();

        JsonNode d = ok(call(get(PY + "/" + id), admin));
        assertEquals(1, d.path("allocations").size());
        money("3000.00", d.path("allocations").get(0).path("amount"));
        assertEquals("AP", d.path("related").get(0).path("type").asText());
        assertEquals("PO", d.path("related").get(1).path("type").asText());
        assertEquals(1, d.path("files").size());
        assertEquals("登记", d.path("logs").get(0).path("action").asText());
        assertTrue(d.path("editable").asBoolean());

        JsonNode r = ok(call(json(post(PY + "/" + id + "/remark"), "{\"remark\":\"首付款\"}"), admin));
        assertEquals("首付款", r.path("remark").asText());

        // 采购员：核销到自己范围内采购订单的付款单才能看，只读
        jdbc.update("update purchase_order set purchaser_id = ? where id = ?", BUYER_JIANG, poId);
        assertEquals("付款单不存在", fail(call(get(PY + "/" + id), lin)).path("message").asText());
        jdbc.update("update purchase_order set purchaser_id = ? where id = ?", BUYER_LIN, poId);
        assertFalse(ok(call(get(PY + "/" + id), lin)).path("editable").asBoolean());
        assertEquals(403, perform(json(post(PY + "/" + id + "/remark"), "{\"remark\":\"x\"}"), lin).getStatus());

        ok(call(json(post(PY + "/" + id + "/void"), write(Map.of("reason", "金额填错"))), admin));
        JsonNode v = ok(call(get(PY + "/" + id), admin));
        assertFalse(v.path("editable").asBoolean());
        assertTrue(v.path("logs").toString().contains("作废"));
        assertEquals("付款单已作废", fail(call(json(post(PY + "/" + id + "/remark"), "{\"remark\":\"x\"}"), admin))
                .path("message").asText());
    }

    // ---------------------------------------------------------------- 应付单（change finance-ap-fx-docs）

    @Test
    void payableDoc_detailRelatedLogs_remarkAttachments_anyStatus() throws Exception {
        long sup = supplier("佛山绍尔", null);
        long poId = orderedPo(sup, "S-1", 10, "1000", List.of(term(30, 1, 0), term(70, 3, 0))).path("id").asLong();
        long apId = bySource(poId, admin).path("id").asLong();

        JsonNode d = ok(call(get(AP + "/" + apId), admin));
        assertEquals("PO", d.path("related").get(0).path("type").asText());
        assertEquals("生成", d.path("logs").get(0).path("action").asText());
        assertTrue(d.path("editable").asBoolean());
        assertEquals("", d.path("remark").asText());

        // 采购订单改价：应付金额变化留痕
        jdbc.update("update purchase_order set total_amount = 9500 where id = ?", poId);
        TenantContext.runAs(0, () -> payableSync.syncPurchaseOrder(poId));
        d = ok(call(get(AP + "/" + apId), admin));
        assertEquals("应付金额变化", d.path("logs").get(0).path("action").asText());
        assertTrue(d.path("logs").get(0).path("content").asText().contains("CNY 10,000.00 → CNY 9,500.00"),
                d.path("logs").get(0).toString());

        // 付款核销与作废写到应付单
        long py = ok(pay(payBody(1, "2850.00", Map.of(apId, "2850.00"), admin), admin)).path("id").asLong();
        d = ok(call(get(AP + "/" + apId), admin));
        assertEquals("付款核销", d.path("logs").get(0).path("action").asText());
        assertEquals("PY", d.path("related").get(1).path("type").asText());
        ok(call(json(post(PY + "/" + py + "/void"), write(Map.of("reason", "金额填错"))), admin));
        d = ok(call(get(AP + "/" + apId), admin));
        assertEquals("付款作废", d.path("logs").get(0).path("action").asText());
        assertEquals("已作废", d.path("related").get(1).path("statusName").asText());

        // 备注与附件
        JsonNode r = ok(call(json(post(AP + "/" + apId + "/remark"), "{\"remark\":\"入库后付尾款\"}"), admin));
        assertEquals("入库后付尾款", r.path("remark").asText());
        long file = ok(call(multipart("/api/v1/attachments").file(new MockMultipartFile("file", "对账单.png", "image/png", PNG))
                .param("ownerType", "PAYABLE"), admin)).path("id").asLong();
        r = ok(call(json(post(AP + "/" + apId + "/attachments"), write(Map.of("ids", List.of(file)))), admin));
        assertEquals(1, r.path("files").size());
        r = ok(call(delete(AP + "/" + apId + "/attachments/" + file), admin));
        assertEquals(0, r.path("files").size());
        assertEquals("删除附件", r.path("logs").get(0).path("action").asText());

        // 取消采购订单后应付单关闭，仍可改备注
        ok(call(json(post(PO + "/" + poId + "/cancel"), "{\"reason\":\"供应商缺货\",\"refund\":false}"), admin));
        d = ok(call(get(AP + "/" + apId), admin));
        assertTrue(d.path("logs").toString().contains("关闭"), d.path("logs").toString());
        assertEquals("补发票", ok(call(json(post(AP + "/" + apId + "/remark"), "{\"remark\":\"补发票\"}"), admin))
                .path("remark").asText());

        // 采购员没有应付管理菜单：不能改
        assertEquals(403, perform(json(post(AP + "/" + apId + "/remark"), "{\"remark\":\"x\"}"), lin).getStatus());
    }

    // ---------------------------------------------------------------- 到期通知（openspec feedback-1217 第 7 条）

    private JsonNode dueNotice(String token, String tab) throws Exception {
        for (JsonNode n : ok(call(get("/api/v1/notifications").param("tab", tab), token)).path("records")) {
            if ("PAYABLE_DUE".equals(n.path("node").asText())) {
                return n;
            }
        }
        return null;
    }

    private int dueRows() {
        return jdbc.queryForObject("select count(*) from notification where tenant_id = 0 and node_code = 'PAYABLE_DUE'", Integer.class);
    }

    @Test
    void dueInstallment_notifiesFinance_staysUntilPaid() throws Exception {
        jdbc.update("delete from notification where tenant_id = 0");
        jdbc.update("delete from notification_receiver where tenant_id = 0");
        jdbc.update("insert into notification_receiver (tenant_id, post_code, user_id, status) values (0, 'FINANCE', ?, 1)", BUYER_LIN);
        try {
            long sup = supplier("到期通知供应商", null);
            // 30% 下单后当天到期，70% 入库后
            long poId = orderedPo(sup, "DUE-1", 1, "1000", List.of(term(30, 1, 0), term(70, 3, 0))).path("id").asLong();
            JsonNode ap = bySource(poId, admin);
            long apId = ap.path("id").asLong();
            String no = ap.path("payableNo").asText();

            JsonNode n = dueNotice(lin, "todo");
            assertEquals(no + " 今天到期", n.path("title").asText(), "下单当天就到期，不等第二天");
            assertEquals("/finance/payables/" + apId, n.path("link").asText());
            assertTrue(n.path("content").asText().startsWith("到期通知供应商 · 第 1 期 30% · CNY 300.00"), n.path("content").asText());
            assertFalse(n.path("urgent").asBoolean());

            dueJob.run(LocalDate.now());
            assertEquals(1, dueRows(), "同一张应付单不重复通知");
            dueJob.run(LocalDate.now().plusDays(3));
            assertEquals(1, dueRows());
            n = dueNotice(lin, "todo");
            assertEquals(no + " 有款逾期未付", n.path("title").asText());
            assertTrue(n.path("urgent").asBoolean());

            long paymentId = ok(pay(payBody(1, "300.00", Map.of(apId, "300.00"), admin), admin)).path("id").asLong();
            assertEquals(null, dueNotice(lin, "todo"), "到期的这期付清就处理了，没到期的不催");
            assertTrue(dueNotice(lin, "all").path("done").asBoolean());
            dueJob.run(LocalDate.now().plusDays(3));
            assertEquals(1, dueRows(), "第二期待入库，没有到期日");

            ok(call(json(post(PY + "/" + paymentId + "/void"), "{\"reason\":\"登记错了\"}"), admin));
            dueJob.run(LocalDate.now());
            assertEquals(no + " 今天到期", dueNotice(lin, "todo").path("title").asText(), "付款作废后重新提醒");
        } finally {
            jdbc.update("delete from notification where tenant_id = 0");
            jdbc.update("delete from notification_receiver where tenant_id = 0");
        }
    }
}
