package com.zhul.erp.modules.purchase;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.modules.sales.SalesContractSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** openspec feedback-1229：取消未发货的型号；发货跟踪「超期未到货」；资金「应付未付」 */
class PoCancelUnshippedContractTest extends SalesContractSupport {

    private static final String SHIP = "/api/v1/purchase/shipments";
    private static final String AP = "/api/v1/finance/payables";
    private static final String PY = "/api/v1/finance/payments";
    private static final String WIDGETS = "/api/v1/workbench/widgets/";

    private long so;
    private long account;

    @BeforeEach
    void account() {
        bankAccount("USD");
        jdbc.update("insert into tenant_bank_account (tenant_id, currency_code, bank_name, account_name, account_no, is_default) "
                + "values (0, 'CNY', '招商银行', '基本户', '6225888866886688', 0)");
        syncFundAccounts();
        // 老板看板的组件要求管理员角色
        jdbc.update("update user_basic set role_code = 'ROLE_ADMIN' where username = 'it_sales_admin'");
        account = jdbc.queryForObject("select max(id) from tenant_bank_account where tenant_id = 0", Long.class);
    }

    /** 生产 PO20261205009 的结构：A × 1 @8000、B × 4 @800、C × 1 @2800，优惠 370，合计 13,630，已确认下单 */
    private long orderedPo(String discount) throws Exception {
        long sup = supplier("华控自动化", null);
        long c = customer("ACROBOT", "Brazil");
        List<Long> items = quotationItemIds(quotation(c, 2, "USD", null, l("A-1", 1, "8000", "1370"), l("B-1", 4, "800", "150"),
                l("C-1", 1, "2800", "725.33")));
        for (Long i : items) {
            long inquiryItem = jdbc.queryForObject("select inquiry_item_id from quotation_item where id = ?", Long.class, i);
            jdbc.update("insert into sourcing_quote (tenant_id, inquiry_item_id, quoted_by, supplier_id, channel, shop_name) values (0, ?, ?, ?, 4, '')",
                    inquiryItem, BUYER_LIN, sup);
            jdbc.update("update quotation_item set cost_quote_id = (select max(id) from sourcing_quote where inquiry_item_id = ?) where id = ?",
                    inquiryItem, i);
        }
        long pi = sentPi(items, null);
        ok(uploadSlip(pi, "1.00", "2026-10-07", admin));
        ok(call(json(post(PI + "/" + pi + "/convert"), "{}"), admin));
        so = jdbc.queryForObject("select max(id) from sales_order where tenant_id = 0", Long.class);
        long po = jdbc.queryForObject("select max(id) from purchase_order where tenant_id = 0 and supplier_id = ? and status = 1 "
                + "and deleted_at is null", Long.class, sup);
        Map<String, Object> body = poBody(po(po, admin), "1");
        String[] prices = {"8000", "800", "2800"};
        for (int i = 0; i < 3; i++) {
            item(body, i).put("unitPrice", prices[i]);
        }
        body.put("paymentTerms", List.of(Map.of("percent", 100, "trigger", 1, "days", 0)));
        body.put("fees", List.of(Map.of("feeName", "优惠", "feeType", 2, "amount", discount)));
        ok(savePo(po, body, admin));
        ok(confirmPo(po, admin));
        return po;
    }

    private long line(long po, int index) throws Exception {
        return po(po, admin).path("items").get(index).path("id").asLong();
    }

    private long ship(long po, LocalDate arrival, Object... lineQty) throws Exception {
        List<Map<String, Object>> items = new ArrayList<>();
        for (int i = 0; i < lineQty.length; i += 2) {
            items.add(Map.of("poItemId", lineQty[i], "quantity", lineQty[i + 1]));
        }
        Map<String, Object> b = new LinkedHashMap<>();
        b.put("poId", po);
        b.put("carrier", "顺丰");
        b.put("trackingNo", "SF" + System.nanoTime());
        b.put("shipDate", LocalDate.now().toString());
        b.put("items", items);
        long id = ok(call(json(post(SHIP), write(b)), admin)).path("shipment").path("id").asLong();
        jdbc.update("update supplier_shipment set expected_arrival_date = ? where id = ?", arrival, id);
        return id;
    }

    private JsonNode cancel(long po, Object... lineQty) throws Exception {
        List<Map<String, Object>> items = new ArrayList<>();
        for (int i = 0; i < lineQty.length; i += 2) {
            items.add(Map.of("itemId", lineQty[i], "quantity", lineQty[i + 1]));
        }
        return call(json(post(PO + "/" + po + "/cancel-unshipped"), write(Map.of("items", items, "reason", "供应商缺货"))), admin);
    }

    private long payableOf(long po) {
        return jdbc.queryForObject("select id from fin_payable where source_type = 1 and source_id = ?", Long.class, po);
    }

    private JsonNode payable(long po) throws Exception {
        return ok(call(get(AP + "/" + payableOf(po)), admin));
    }

    private void pay(long po, String amount) throws Exception {
        pay(po, amount, 1);
    }

    private void pay(long po, String amount, int method) throws Exception {
        long file = ok(call(multipart("/api/v1/attachments").file(new MockMultipartFile("file", "截图.png", "image/png", PNG))
                .param("ownerType", "PAYMENT"), admin)).path("id").asLong();
        Map<String, Object> b = new HashMap<>();
        b.put("method", method);
        if (method == 1) {
            b.put("bankAccountId", account);
        }
        b.put("payDate", LocalDate.now().toString());
        b.put("amount", amount);
        b.put("attachmentIds", List.of(file));
        b.put("allocations", List.of(Map.of("payableId", payableOf(po), "amount", new BigDecimal(amount))));
        b.put("idempotencyKey", UUID.randomUUID().toString());
        ok(call(json(post(PY), write(b)), admin));
    }

    private JsonNode metric(String label) throws Exception {
        for (JsonNode m : ok(call(get(WIDGETS + "cash"), admin)).path("blocks").get(0).path("metrics")) {
            if (label.equals(m.path("label").asText())) {
                return m;
            }
        }
        throw new AssertionError("没有指标 " + label);
    }

    private JsonNode shipments(Map<String, Object> q) throws Exception {
        return ok(call(json(post(SHIP + "/page"), write(q)), admin));
    }

    @Test
    void shortageAfterOthersShipped_reducesPayable_refundExpected_notBackToPool() throws Exception {
        long po = orderedPo("370");
        long a = line(po, 0);
        long b = line(po, 1);
        long c = line(po, 2);
        assertEquals("还没有发货，请用「取消采购订单」或修改数量", fail(cancel(po, a, 1)).path("message").asText());
        pay(po, "13630");
        ship(po, null, b, 3, c, 1);
        // 来源订单已部分取消 A
        long soItem = jdbc.queryForObject("select so_item_id from purchase_order_item where id = ?", Long.class, a);
        ok(call(json(post(SO + "/" + so + "/partial-cancel"), write(Map.of("items", List.of(Map.of("itemId", soItem, "quantity", 1)),
                "reason", "OUT_OF_STOCK"))), admin));

        assertEquals("B-1 最多还能取消 1 个（已发 3 个）", fail(cancel(po, b, 2)).path("message").asText());
        assertEquals("同一个型号不能重复填写", fail(cancel(po, a, 1, a, 1)).path("message").asText());
        assertEquals("型号不属于这张采购订单", fail(cancel(po, 999999999L, 1)).path("message").asText());
        JsonNode paid = ok(call(get(PO + "/" + po + "/paid"), admin));
        money("13630", paid.path("paidAmount"));
        assertTrue(paid.path("companyPaid").asBoolean());
        assertFalse(paid.path("advancePaid").asBoolean());
        money("13630", paid.path("payableAmount"));
        JsonNode d = ok(cancel(po, a, 1));
        money("5630", d.path("totalAmount"));
        assertEquals(0, d.path("items").get(0).path("quantity").asInt());
        assertEquals(1, d.path("items").get(0).path("cancelledQuantity").asInt());
        assertEquals(0, d.path("items").get(0).path("soReducedQuantity").asInt());
        assertEquals("部分发货", d.path("shipProgressName").asText(d.path("shipName").asText("部分发货")));
        JsonNode ap = payable(po);
        money("5630", ap.path("amount"));
        money("8000", ap.path("creditAmount"));
        assertTrue(ap.hasNonNull("refundExpectedAt"), "应付单标待退款");
        assertEquals(0, jdbc.queryForObject("select count(*) from purchase_requirement where so_item_id = ? and status = 1", Integer.class, soItem));

        // 剩下的 B 发完后算已发货；保存采购订单时已取消的行不能改数量
        ship(po, null, b, 1);
        assertEquals(1, ok(call(json(post(PO + "/page"), "{\"shipStatus\":\"SHIPPED\"}"), admin)).path("total").asInt());
        Map<String, Object> body = poBody(po(po, admin), "1");
        item(body, 0).put("quantity", 1);
        assertEquals("A-1 已取消，不能改数量，需要时请重新下单", fail(savePo(po, body, admin)).path("message").asText());
        assertEquals("A-1 最多还能取消 0 个", fail(cancel(po, a, 1)).path("message").asText());
        // 订单成本仍能计算（数量为 0 的行不参与）
        assertTrue(ok(call(get(SO + "/" + so), admin)).path("cost").hasNonNull("cost"));
    }

    @Test
    void orderStillNeedsModel_backToPool_andDiscountGuard() throws Exception {
        long po = orderedPo("370");
        long a = line(po, 0);
        long b = line(po, 1);
        long c = line(po, 2);
        ship(po, null, b, 4);
        long soItem = jdbc.queryForObject("select so_item_id from purchase_order_item where id = ?", Long.class, a);
        JsonNode d = ok(cancel(po, a, 1, c, 1));
        money("2830", d.path("totalAmount"));
        assertFalse(payable(po).hasNonNull("refundExpectedAt"), "没付款，不标待退款");
        assertEquals("待采购", ok(call(get(SO + "/" + so), admin)).path("items").get(0).path("progressName").asText());
        assertEquals(1, jdbc.queryForObject("select count(*) from purchase_requirement where so_item_id = ? and status = 1 and quantity = 1",
                Integer.class, soItem));

        long po2 = orderedPo("5000");
        long b2 = line(po2, 1);
        ship(po2, null, b2, 4);
        assertEquals("取消后剩余货款不够抵优惠，请先修改优惠", fail(cancel(po2, line(po2, 0), 1, line(po2, 2), 1)).path("message").asText());
        money("9000", po(po2, admin).path("totalAmount"));
        money("9000", payable(po2).path("amount"));
    }

    @Test
    void overdueArrivalFilter_matchesWorkbench_andUnpaidMetric() throws Exception {
        long po = orderedPo("370");
        long b = line(po, 1);
        LocalDate today = LocalDate.now();
        long late = ship(po, today.minusDays(1), b, 1);
        ship(po, today, b, 1);
        ship(po, null, b, 1);
        long direct = ship(po, today.minusDays(3), b, 1);
        jdbc.update("update supplier_shipment set direct_forwarder_id = 1 where id = ?", direct);

        JsonNode page = shipments(Map.of("overdue", true));
        assertEquals(2, page.path("total").asInt());
        page.path("records").forEach(r -> assertTrue(r.path("arrivalOverdue").asBoolean()));
        assertEquals(4, page.path("statusCounts").path("1").asInt(), "状态数量不受超期筛选影响");
        JsonNode count = shipments(Map.of("overdue", true, "countOnly", true));
        assertEquals(2, count.path("total").asInt());
        assertEquals(0, count.path("records").size());
        for (JsonNode t : ok(call(get(WIDGETS + "risk-alerts"), admin)).path("blocks").get(0).path("todos")) {
            if ("超期未到货".equals(t.path("title").asText())) {
                assertEquals(2, t.path("count").asInt());
                assertEquals("/purchase/shipments?overdue=1", t.path("link").asText());
            }
        }
        jdbc.update("update supplier_shipment set status = 2 where id = ?", late);
        assertEquals(1, shipments(Map.of("overdue", true)).path("total").asInt());

        // 应付未付：部分付款只算没付的，不以欠款抵减
        BigDecimal before = metric("应付未付").path("value").decimalValue();
        pay(po, "3630");
        JsonNode m = metric("应付未付");
        assertEquals(0, before.subtract(m.path("value").decimalValue()).compareTo(new BigDecimal("3630")));
        assertEquals("/finance/payables?due=OPEN", m.path("link").asText());
        BigDecimal sum = BigDecimal.ZERO;
        JsonNode open = ok(call(get(AP).param("due", "OPEN").param("pageSize", "100"), admin));
        for (JsonNode r : open.path("records")) {
            sum = sum.add(r.path("unpaidAmount").decimalValue());
        }
        assertEquals(0, sum.compareTo(m.path("value").decimalValue()));
    }

    /** 员工垫付的不标待退款（钱退给垫付人）；垫付单不作废，欠款留在应付上 */
    @Test
    void employeeAdvance_notMarkedRefundExpected() throws Exception {
        long po = orderedPo("370");
        ship(po, null, line(po, 1), 4, line(po, 2), 1);
        pay(po, "13630", 2);
        ok(cancel(po, line(po, 0), 1));
        JsonNode ap = payable(po);
        money("8000", ap.path("creditAmount"));
        assertFalse(ap.hasNonNull("refundExpectedAt"));
        assertEquals(1, jdbc.queryForObject("select count(*) from fin_payment where tenant_id = 0 and kind = 1 and void_at is null", Integer.class));
    }

    /** 开票：没填开票金额的，开票成本跟着货款变 */
    @Test
    void invoiceCost_followsRemainingGoods() throws Exception {
        long po = orderedPo("0");
        jdbc.update("update purchase_order set invoice_required = 1, tax_point = 10 where id = ?", po);
        ship(po, null, line(po, 1), 4, line(po, 2), 1);
        JsonNode d = ok(cancel(po, line(po, 0), 1));
        money("6000", d.path("itemAmount"));
        money("600", d.path("invoiceCost"));
        money("6600", d.path("totalAmount"));
        money("6600", payable(po).path("amount"));
    }

    /** 填过开票金额的按货款减少的比例一起减；已开票的不动 */
    @Test
    void invoiceAmount_scaledUnlessInvoiced() throws Exception {
        for (int status : new int[]{1, 2}) {
            long po = orderedPo("0");
            jdbc.update("update purchase_order set invoice_required = 1, tax_point = 10, invoice_amount = 7000, invoice_status = ? where id = ?",
                    status, po);
            ship(po, null, line(po, 1), 4, line(po, 2), 1);
            JsonNode d = ok(cancel(po, line(po, 0), 1));
            // 货款 14,000 → 6,000：开票金额 7,000 → 3,000
            money(status == 1 ? "3000" : "7000", d.path("invoiceAmount"));
            money(status == 1 ? "6300" : "6700", d.path("totalAmount"));
        }
    }

    /** 少发还没处理的不能取消，否则到货差异选「不补了」时会再减一次 */
    @Test
    void pendingShort_handledInDiscrepancy() throws Exception {
        long po = orderedPo("0");
        long b = line(po, 1);
        ship(po, null, b, 2);
        jdbc.update("insert into receiving_discrepancy (tenant_id, po_id, po_item_id, purchaser_id, model, type, quantity, status) "
                + "values (0, ?, ?, ?, 'B-1', 1, 1, 1)", po, b, BUYER_LIN);
        assertEquals(1, po(po, admin).path("items").get(1).path("pendingShortQty").asInt());
        assertEquals("B-1 最多还能取消 1 个，1 个少发请在到货差异里处理", fail(cancel(po, b, 2)).path("message").asText());
        Map<String, Object> body = poBody(po(po, admin), "1");
        item(body, 1).put("quantity", 2);
        assertEquals("B-1 有 1 个少发还没处理，请先在到货差异里处理", fail(savePo(po, body, admin)).path("message").asText());
        ok(cancel(po, b, 1));
        long diff = jdbc.queryForObject("select max(id) from receiving_discrepancy where po_id = ?", Long.class, po);
        ok(call(json(post("/api/v1/purchase/discrepancies/" + diff + "/handle"), "{\"resolution\":2}"), admin));
        assertEquals(2, po(po, admin).path("items").get(1).path("quantity").asInt());
    }

    /** 取消前打开的页面：再保存时拒绝，不能把取消的数量改回去 */
    @Test
    void savingStalePage_refused() throws Exception {
        long po = orderedPo("0");
        long b = line(po, 1);
        ship(po, null, b, 2);
        Map<String, Object> stale = poBody(po(po, admin), "1");
        item(stale, 1).put("cancelledQuantity", 0);
        ok(cancel(po, b, 2));
        assertEquals("B-1 的数量刚被取消过，请刷新后再保存", fail(savePo(po, stale, admin)).path("message").asText());
        assertEquals(2, po(po, admin).path("items").get(1).path("quantity").asInt());
        // 累计取消超过 127 个（包装类型缓存之外）的单据照常能保存
        jdbc.update("update purchase_order_item set cancelled_quantity = 200 where id = ?", b);
        Map<String, Object> fresh = poBody(po(po, admin), "1");
        item(fresh, 1).put("cancelledQuantity", 200);
        ok(savePo(po, fresh, admin));
    }

    /** 同时登记发货与取消：同一个数量不会既发货又取消 */
    @Test
    void concurrentShipAndCancel_onlyOneTakesTheQuantity() throws Exception {
        long po = orderedPo("0");
        long a = line(po, 0);
        ship(po, null, line(po, 1), 1);
        String shipBody = write(Map.of("poId", po, "carrier", "顺丰", "trackingNo", "SF" + System.nanoTime(),
                "shipDate", LocalDate.now().toString(), "items", List.of(Map.of("poItemId", a, "quantity", 1))));
        var start = new java.util.concurrent.CountDownLatch(1);
        var ship = java.util.concurrent.CompletableFuture.supplyAsync(() -> after(start, () -> call(json(post(SHIP), shipBody), admin)));
        var cut = java.util.concurrent.CompletableFuture.supplyAsync(() -> after(start, () -> cancel(po, a, 1)));
        start.countDown();
        int done = (ship.get(30, java.util.concurrent.TimeUnit.SECONDS).path("code").asInt() == 0 ? 1 : 0)
                + (cut.get(30, java.util.concurrent.TimeUnit.SECONDS).path("code").asInt() == 0 ? 1 : 0);
        assertEquals(1, done);
        JsonNode row = po(po, admin).path("items").get(0);
        assertEquals(1, row.path("shippedQty").asInt() + row.path("cancelledQuantity").asInt());
    }

    private static JsonNode after(java.util.concurrent.CountDownLatch start, java.util.concurrent.Callable<JsonNode> action) {
        try {
            start.await();
            return action.call();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }
}
