package com.zhul.erp.modules.sales;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.modules.sales.service.PurchaseHoldNotifyJob;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** openspec purchase-hold-and-batch：暂不采购的订单先不生成采购需求，收款或通知采购后放行 */
class PurchaseHoldContractTest extends SalesContractSupport {

    private static final long OWNER = 99000101L;

    @Autowired private PurchaseHoldNotifyJob job;

    private long supplier;

    @BeforeEach
    void before() {
        after();
        jdbc.update("insert into user_basic (id, tenant_id, name, username, role_code, status) values (?, 0, '张三', 'it_hold_owner', '', 1)", OWNER);
        supplier = supplier("华控自动化", null);
    }

    @AfterEach
    void after() {
        jdbc.update("delete from notification where tenant_id = 0 and node_code in ('SO_HOLD_RELEASED', 'SO_HOLD_DUE')");
        jdbc.update("delete from user_basic where id = ?", OWNER);
        com.zhul.erp.modules.inventory.InventoryConsistency.check(jdbc, 0);
    }

    /** 两个型号 A × 10、B × 4，成本取自供应商回价 */
    private long pi() throws Exception {
        List<Long> items = quotationItemIds(quotation(customer("ACROBOT", "Brazil"), 2, "USD", null,
                l("A-1", 10, "200", "50"), l("B-1", 4, "100", "25")));
        for (Long i : items) {
            long inquiryItem = jdbc.queryForObject("select inquiry_item_id from quotation_item where id = ?", Long.class, i);
            jdbc.update("insert into sourcing_quote (tenant_id, inquiry_item_id, quoted_by, supplier_id, channel, shop_name) values (0, ?, ?, ?, 4, '')",
                    inquiryItem, ADMIN_USER, supplier);
            jdbc.update("update quotation_item set cost_quote_id = (select max(id) from sourcing_quote where inquiry_item_id = ?) where id = ?",
                    inquiryItem, i);
        }
        return sentPi(items, null);
    }

    private JsonNode convert(long pi, Map<String, Object> body) throws Exception {
        return call(json(post(PI + "/" + pi + "/convert"), write(body)), admin);
    }

    private long held(long pi) throws Exception {
        return ok(convert(pi, Map.of("purchaseHold", true))).path("id").asLong();
    }

    private JsonNode order(long so) throws Exception {
        return ok(call(get(SO + "/" + so), admin));
    }

    private JsonNode notifyPurchase(long so, String reason) throws Exception {
        return call(json(post(SO + "/" + so + "/notify-purchase"), write(Map.of("reason", reason))), admin);
    }

    private int requirements(long so) {
        return jdbc.queryForObject("select count(*) from purchase_requirement where so_id = ? and deleted_at is null", Integer.class, so);
    }

    private int draftQty(String model) {
        return jdbc.queryForObject("select coalesce(sum(i.quantity), 0) from purchase_order_item i join purchase_order p on p.id = i.po_id"
                + " where p.supplier_id = ? and p.status = 1 and p.deleted_at is null and i.deleted_at is null and i.model = ?",
                Integer.class, supplier, model);
    }

    private JsonNode page(Map<String, Object> q) throws Exception {
        return ok(call(json(post(SO + "/page"), write(q)), admin));
    }

    private long manual(boolean hold) throws Exception {
        Map<String, Object> line = new LinkedHashMap<>();
        line.put("productId", manualProduct("M-100"));
        line.put("model", "M-100");
        line.put("quantity", 5);
        line.put("unitPrice", "20");
        line.put("costPrice", "80");
        line.put("purchaserId", ADMIN_USER);
        return ok(call(json(post(SO), write(Map.of("customerId", customer("NORDIC", "Norway"), "purchaseHold", hold,
                "items", List.of(line)))), admin)).path("id").asLong();
    }

    @Test
    void unpaid_mustChooseOne() throws Exception {
        long pi = pi();
        String expected = "客户还没有付款，请选择「暂不采购」，或选「先采购后收款」并填写原因";
        assertEquals(expected, fail(convert(pi, Map.of())).path("message").asText());
        assertEquals(expected, fail(convert(pi, Map.of("payLater", true))).path("message").asText());
        assertEquals("「暂不采购」和「先采购后收款」只能选一个",
                fail(convert(pi, Map.of("purchaseHold", true, "payLater", true, "payLaterReason", "急"))).path("message").asText());
        ok(uploadSlip(pi, "100", LocalDate.now().toString(), admin));
        assertEquals("客户已经付款，不能选「暂不采购」", fail(convert(pi, Map.of("purchaseHold", true))).path("message").asText());
    }

    @Test
    void held_noRequirement_visibleAsHold_blocksShippingAndProgress() throws Exception {
        long so = held(pi());
        assertEquals(0, requirements(so));
        assertEquals(0, draftQty("A-1"));
        JsonNode o = order(so);
        assertTrue(o.path("purchaseHold").asBoolean());
        assertEquals(0, o.path("holdDays").asInt());
        assertFalse(o.path("payLater").asBoolean());
        assertEquals("暂不采购", o.path("progressName").asText());
        assertEquals("暂不采购", o.path("items").get(0).path("progressName").asText());
        assertTrue(o.path("items").get(0).path("purchaseTracked").asBoolean(), "不当作系统外采购");
        assertEquals(LocalDate.now().toString(), o.path("salesDate").asText(), "业绩照常按销售日期");

        assertEquals(1, page(Map.of("progressCode", "PURCHASE_HOLD")).path("total").asInt());
        assertEquals(0, page(Map.of("progressCode", "PENDING_PURCHASE")).path("total").asInt());
        JsonNode row = page(Map.of()).path("records").get(0);
        assertTrue(row.path("purchaseHold").asBoolean());
        assertEquals("暂不采购", row.path("progressName").asText());
        for (JsonNode c : ok(call(get(SO + "/stats"), admin)).path("progressCounts")) {
            assertEquals("PURCHASE_HOLD".equals(c.path("code").asText()) ? 1 : 0, c.path("count").asInt(), c.path("code").asText());
        }

        long item = o.path("items").get(0).path("id").asLong();
        assertEquals("订单暂不采购，请先通知采购", fail(call(json(post("/api/v1/logistics/outbounds/notice"),
                write(Map.of("soId", so, "forwarderId", 1, "items", List.of(Map.of("soItemId", item, "quantity", 1))))), admin)).path("message").asText());
    }

    @Test
    void slip_releasesOnce_voidDoesNotTakeBack() throws Exception {
        long pi = pi();
        long so = held(pi);
        jdbc.update("update sales_order set owner_id = ? where id = ?", OWNER, so);
        ok(uploadSlip(pi, "100", LocalDate.now().toString(), admin));
        assertEquals(2, requirements(so));
        assertEquals(10, draftQty("A-1"));
        JsonNode o = order(so);
        assertFalse(o.path("purchaseHold").asBoolean());
        assertEquals("待采购", o.path("progressName").asText());
        assertFalse(o.path("payLater").asBoolean(), "收到水单放行，不算先采购后收款");
        assertEquals(1, jdbc.queryForObject("select count(*) from notification where tenant_id = 0 and node_code = 'SO_HOLD_RELEASED' and recipient_id = ?",
                Integer.class, OWNER));

        // 再登记到账、作废水单都不会重复生成或收回
        long slip = jdbc.queryForObject("select max(id) from payment_receipt where pi_id = ?", Long.class, pi);
        ok(confirmReceipt(pi, "100", slip, false, admin));
        assertEquals(2, requirements(so));
        assertEquals("订单已经通知采购，请刷新", fail(notifyPurchase(so, "再来一次")).path("message").asText());
    }

    @Test
    void manualNotify_needsReason_marksPayLater() throws Exception {
        long so = manual(true);
        assertEquals(0, requirements(so));
        assertFalse(fail(notifyPurchase(so, " ")).path("message").asText().isEmpty());
        JsonNode o = ok(notifyPurchase(so, "客户已确认 1 月 5 日付款"));
        assertTrue(o.path("payLater").asBoolean());
        assertEquals("客户已确认 1 月 5 日付款", o.path("payLaterReason").asText());
        assertFalse(o.path("purchaseHold").asBoolean());
        assertEquals(1, requirements(so));
        assertEquals(ADMIN_USER, jdbc.queryForObject("select purchaser_id from purchase_requirement where so_id = ?", Long.class, so));
        // 手动创建的订单也算「先采购后收款未收款」
        assertEquals(1, page(Map.of("payLaterOpen", true)).path("total").asInt());
        jdbc.update("update sales_order set receipt_status = 4 where id = ?", so);
        assertEquals(0, page(Map.of("payLaterOpen", true)).path("total").asInt());
    }

    @Test
    void manualDefault_purchasesRightAway() throws Exception {
        assertEquals(1, requirements(manual(false)));
    }

    @Test
    void editsWhileHeld_onlyTouchOrder_releaseUsesLatest() throws Exception {
        long so = held(pi());
        long a = order(so).path("items").get(0).path("id").asLong();
        long b = order(so).path("items").get(1).path("id").asLong();
        ok(call(json(post(SO + "/" + so + "/purchaser"), write(Map.of("itemIds", List.of(a), "purchaserId", ADMIN_USER))), admin));
        ok(call(json(post(SO + "/" + so + "/partial-cancel"), write(Map.of("reason", "CUSTOMER",
                "items", List.of(Map.of("itemId", a, "quantity", 2), Map.of("itemId", b, "quantity", 4))))), admin));
        assertEquals("暂不采购，只改订单", jdbc.queryForObject("select result from sales_order_partial_cancel where so_item_id = ?", String.class, a));
        assertEquals(0, requirements(so));
        ok(notifyPurchase(so, "急"));
        assertEquals(1, requirements(so), "数量为 0 的型号不生成需求");
        assertEquals(8, jdbc.queryForObject("select quantity from purchase_requirement where so_item_id = ?", Integer.class, a));
    }

    @Test
    void receiptWithoutSlip_releases() throws Exception {
        long so = manual(true);
        if (jdbc.queryForObject("select count(*) from tenant_bank_account where tenant_id = 0", Integer.class) == 0) {
            bankAccount("USD");
        }
        ok(call(json(post(SO + "/" + so + "/receipts"), write(Map.of("amount", "10", "receiptDate", LocalDate.now().toString(),
                "bankAccountId", jdbc.queryForObject("select min(id) from tenant_bank_account where tenant_id = 0", Integer.class)))), admin));
        assertEquals(1, requirements(so));
        assertFalse(order(so).path("purchaseHold").asBoolean());
        assertFalse(order(so).path("payLater").asBoolean());
    }

    @Test
    void creditOffset_releases() throws Exception {
        long so = manual(true);
        long customerId = jdbc.queryForObject("select customer_id from sales_order where id = ?", Long.class, so);
        ok(call(json(post("/api/v1/finance/credits/adjust"), write(Map.of("customerId", customerId, "currencyCode", "USD",
                "direction", 1, "amount", "100", "amountCny", "710", "reason", "测试余额"))), admin));
        ok(call(json(post(SO + "/" + so + "/credit"), "{\"amount\":50}"), admin));
        assertEquals(1, requirements(so));
        assertFalse(order(so).path("purchaseHold").asBoolean());
    }

    @Test
    void revisedPiWhileHeld_onlyTouchesOrder() throws Exception {
        long pi = pi();
        long so = held(pi);
        ok(call(post(PI + "/" + pi + "/revise"), admin));
        Map<String, Object> body = saveBody(ok(call(get(PI + "/" + pi), admin)));
        item(body, 0).put("quantity", 15);
        ok(savePi(pi, body));
        ok(send(pi));
        assertEquals(15, order(so).path("items").get(0).path("quantity").asInt());
        assertTrue(order(so).path("purchaseHold").asBoolean());
        assertEquals(0, requirements(so));
        assertEquals(0, draftQty("A-1"));
        ok(uploadSlip(pi, "100", LocalDate.now().toString(), admin));
        assertEquals(2, requirements(so));
        assertEquals(15, draftQty("A-1"));
    }

    @Test
    void cancelled_isNotReleased() throws Exception {
        long pi = pi();
        long so = held(pi);
        ok(call(json(post(SO + "/" + so + "/cancel"), write(Map.of("reason", "客户不要了"))), admin));
        assertFalse(order(so).path("purchaseHold").asBoolean());
        assertEquals("订单已取消，不能通知采购", fail(notifyPurchase(so, "急")).path("message").asText());
        ok(uploadSlip(pi, "100", LocalDate.now().toString(), admin));
        assertEquals(0, requirements(so));
    }

    @Test
    void concurrentRelease_generatesOnce() throws Exception {
        long pi = pi();
        long so = held(pi);
        ExecutorService pool = Executors.newFixedThreadPool(3);
        try {
            CountDownLatch go = new CountDownLatch(1);
            List<Future<JsonNode>> calls = new ArrayList<>();
            calls.add(pool.submit(() -> { go.await(); return notifyPurchase(so, "急"); }));
            calls.add(pool.submit(() -> { go.await(); return notifyPurchase(so, "急"); }));
            calls.add(pool.submit(() -> { go.await(); return uploadSlip(pi, "100", LocalDate.now().toString(), admin); }));
            go.countDown();
            for (Future<JsonNode> c : calls) {
                c.get();
            }
        } finally {
            pool.shutdown();
        }
        assertEquals(2, requirements(so));
        assertEquals(10, draftQty("A-1"));
    }

    @Test
    void cancelledOrderWithOrderedGoods_cannotHold() throws Exception {
        long pi = pi();
        long so = ok(convert(pi, Map.of("payLater", true, "payLaterReason", "急"))).path("id").asLong();
        long draft = jdbc.queryForObject("select max(id) from purchase_order where tenant_id = 0 and supplier_id = ? and status = 1 and deleted_at is null",
                Long.class, supplier);
        priceAndConfirm(draft, "100", admin);
        ok(call(json(post(SO + "/" + so + "/cancel"), write(Map.of("reason", "改单"))), admin));
        assertTrue(fail(convert(pi, Map.of("purchaseHold", true))).path("message").asText().contains("还有已向供应商下单的货"));
        ok(convert(pi, Map.of("payLater", true, "payLaterReason", "急")));
    }

    @Test
    void remindsEverySevenDays() throws Exception {
        long so = manual(true);
        jdbc.update("update sales_order set owner_id = ? where id = ?", OWNER, so);
        for (int[] c : new int[][]{{6, 0}, {7, 1}, {8, 0}, {14, 1}}) {
            jdbc.update("delete from notification where tenant_id = 0 and node_code = 'SO_HOLD_DUE'");
            job.run(LocalDate.now().plusDays(c[0]));
            assertEquals(c[1], jdbc.queryForObject("select count(*) from notification where tenant_id = 0 and node_code = 'SO_HOLD_DUE' and recipient_id = ?",
                    Integer.class, OWNER), "第 " + c[0] + " 天");
        }
    }
}
