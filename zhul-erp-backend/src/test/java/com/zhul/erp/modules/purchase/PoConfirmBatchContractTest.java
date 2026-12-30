package com.zhul.erp.modules.purchase;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.modules.sales.SalesContractSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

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

/** openspec purchase-hold-and-batch：草稿采购订单勾选部分型号先下单，其余留在草稿 */
class PoConfirmBatchContractTest extends SalesContractSupport {

    private long so;

    @AfterEach
    void inventoryConsistency() {
        com.zhul.erp.modules.inventory.InventoryConsistency.check(jdbc, 0);
    }

    /** 草稿：A × 10 @200、B × 100 @320、C × 2 没填单价、D × 1 @0 */
    private long draft() throws Exception {
        long sup = supplier("华控自动化", null);
        List<Long> items = quotationItemIds(quotation(customer("ACROBOT", "Brazil"), 2, "USD", null,
                l("A-1", 10, "200", "50"), l("B-1", 100, "320", "80"), l("C-1", 2, "100", "30"), l("D-1", 1, "10", "5")));
        for (Long i : items) {
            long inquiryItem = jdbc.queryForObject("select inquiry_item_id from quotation_item where id = ?", Long.class, i);
            jdbc.update("insert into sourcing_quote (tenant_id, inquiry_item_id, quoted_by, supplier_id, channel, shop_name) values (0, ?, ?, ?, 4, '')",
                    inquiryItem, ADMIN_USER, sup);
            jdbc.update("update quotation_item set cost_quote_id = (select max(id) from sourcing_quote where inquiry_item_id = ?) where id = ?",
                    inquiryItem, i);
        }
        long pi = sentPi(items, null);
        so = ok(call(json(post(PI + "/" + pi + "/convert"), write(Map.of("payLater", true, "payLaterReason", "急"))), admin)).path("id").asLong();
        long po = jdbc.queryForObject("select max(id) from purchase_order where tenant_id = 0 and supplier_id = ? and status = 1 and deleted_at is null",
                Long.class, sup);
        save(po, "CNY", List.of(Map.of("feeName", "运费", "feeType", 1, "amount", "120")), "200", "320", null, "0");
        return po;
    }

    private void save(long po, String currency, List<Map<String, Object>> fees, String... prices) throws Exception {
        Map<String, Object> body = poBody(po(po, admin), "1");
        for (int i = 0; i < prices.length; i++) {
            item(body, i).put("unitPrice", prices[i]);
        }
        body.put("currencyCode", currency);
        body.put("fees", fees);
        ok(savePo(po, body, admin));
    }

    private long itemId(long po, String model) throws Exception {
        for (JsonNode i : po(po, admin).path("items")) {
            if (model.equals(i.path("model").asText())) {
                return i.path("id").asLong();
            }
        }
        throw new AssertionError("草稿里没有 " + model);
    }

    private JsonNode batch(long po, boolean withFees, Object... itemQty) throws Exception {
        List<Map<String, Object>> lines = new ArrayList<>();
        for (int i = 0; i < itemQty.length; i += 2) {
            lines.add(Map.of("itemId", itemQty[i], "quantity", itemQty[i + 1]));
        }
        Map<String, Object> b = new LinkedHashMap<>();
        b.put("lines", lines);
        b.put("withFees", withFees);
        b.put("orderDate", LocalDate.now().toString());
        b.put("expectedShipDate", LocalDate.now().plusDays(3).toString());
        return call(json(post(PO + "/" + po + "/confirm-batch"), write(b)), admin);
    }

    private static List<String> models(JsonNode po) {
        List<String> out = new ArrayList<>();
        po.path("items").forEach(i -> out.add(i.path("model").asText() + "×" + i.path("quantity").asInt()));
        return out;
    }

    @Test
    void partialQuantity_restStaysInDraft() throws Exception {
        long po = draft();
        JsonNode created = ok(batch(po, false, itemId(po, "A-1"), 10, itemId(po, "B-1"), 60));
        assertEquals(2, created.path("status").asInt());
        assertFalse(created.path("poNo").asText().isEmpty(), "直接分配编号");
        assertEquals(List.of("A-1×10", "B-1×60"), models(created));
        money("21200", created.path("totalAmount"));
        money("19200", created.path("items").get(1).path("amount"));

        JsonNode left = po(po, admin);
        assertEquals(1, left.path("status").asInt());
        assertEquals(List.of("B-1×40", "C-1×2", "D-1×1"), models(left));
        money("12800", left.path("items").get(0).path("amount"));
        money("320", left.path("items").get(0).path("unitPrice"));
        money("12920", left.path("totalAmount"));

        // 需求数量守恒：B 已下单 60、草稿 40
        assertEquals(100, jdbc.queryForObject("select sum(i.quantity) from purchase_order_item i join purchase_order p on p.id = i.po_id"
                + " where i.so_id = ? and i.model = 'B-1' and i.deleted_at is null and p.deleted_at is null", Integer.class, so));
        JsonNode order = ok(call(get(SO + "/" + so), admin));
        assertEquals(60, order.path("items").get(1).path("purchaseOrderedQty").asInt());
        assertEquals(40, order.path("items").get(1).path("purchaseDraftQty").asInt());
        // 新单生成应付，草稿没有
        assertEquals(1, jdbc.queryForObject("select count(*) from fin_payable where tenant_id = 0 and deleted_at is null", Integer.class));
        // 剩下的继续下
        ok(batch(po, false, itemId(po, "B-1"), 40));
        assertEquals(List.of("C-1×2", "D-1×1"), models(po(po, admin)));
    }

    @Test
    void fees_goWithBatchWhenChosen_zeroPriceAllowed() throws Exception {
        long po = draft();
        JsonNode created = ok(batch(po, true, itemId(po, "D-1"), 1));
        money("120", created.path("totalAmount"));
        assertEquals(1, created.path("fees").size());
        JsonNode left = po(po, admin);
        assertEquals(0, left.path("fees").size());
        money("34000", left.path("totalAmount"));
    }

    @Test
    void rejects_unpriced_overQuantity_duplicate_foreignLine() throws Exception {
        long po = draft();
        long a = itemId(po, "A-1");
        assertEquals("C-1 没填单价", fail(batch(po, false, a, 1, itemId(po, "C-1"), 2)).path("message").asText());
        assertEquals("A-1 草稿里只有 10 个", fail(batch(po, false, a, 11)).path("message").asText());
        assertTrue(fail(batch(po, false, a, 0)).path("message").asText().contains("须大于 0"));
        assertTrue(fail(batch(po, false, a, -1)).path("message").asText().contains("须大于 0"));
        assertEquals("同一个型号不能重复填写", fail(batch(po, false, a, 1, a, 2)).path("message").asText());
        assertEquals("有型号已不在这张草稿里，请刷新后重试", fail(batch(po, false, 1L, 1)).path("message").asText());
        assertEquals("请勾选要下单的型号", fail(batch(po, false)).path("message").asText());
        assertEquals(4, po(po, admin).path("items").size(), "失败时草稿不变");
    }

    @Test
    void allLines_sameAsWholeOrder() throws Exception {
        long po = draft();
        save(po, "CNY", List.of(), "200", "320", "100", "0");
        JsonNode created = ok(batch(po, false, itemId(po, "A-1"), 10, itemId(po, "B-1"), 100, itemId(po, "C-1"), 2, itemId(po, "D-1"), 1));
        assertEquals(po, created.path("id").asLong(), "就是原草稿，不留空草稿");
        assertEquals(1, jdbc.queryForObject("select count(*) from purchase_order where tenant_id = 0 and deleted_at is null", Integer.class));
    }

    @Test
    void discountLargerThanBatch_rejected_leftInDraftAllowed() throws Exception {
        long po = draft();
        save(po, "CNY", List.of(Map.of("feeName", "优惠", "feeType", 2, "amount", "33000")), "200", "320", null, "0");
        assertEquals("优惠不能超过货款加费用", fail(batch(po, true, itemId(po, "A-1"), 10)).path("message").asText());
        ok(batch(po, false, itemId(po, "B-1"), 100));
        money("-31000", po(po, admin).path("totalAmount"));
    }

    @Test
    void invoiceAmount_splitsByGoods_sumUnchanged() throws Exception {
        long po = draft();
        Map<String, Object> body = poBody(po(po, admin), null);
        body.put("invoiceRequired", true);
        body.put("taxPoint", 7);
        body.put("invoiceAmount", "10000");
        body.put("expectedInvoiceDate", LocalDate.now().plusDays(10).toString());
        ok(savePo(po, body, admin));
        // 货款 34000，A 占 2000：10000 × 2000 / 34000 = 588.2353 → 588.24
        JsonNode created = ok(batch(po, false, itemId(po, "A-1"), 10));
        money("588.24", created.path("invoiceAmount"));
        money("9411.76", po(po, admin).path("invoiceAmount"));
    }

    @Test
    void foreignCurrency_andHugeAmount() throws Exception {
        long po = draft();
        save(po, "USD", List.of(), "33.33", "99999999.99", null, "0");
        JsonNode created = ok(batch(po, false, itemId(po, "A-1"), 3, itemId(po, "B-1"), 99));
        assertEquals("USD", created.path("currencyCode").asText());
        assertEquals(0, po(po, admin).path("exchangeRate").decimalValue().compareTo(created.path("exchangeRate").decimalValue()));
        money("9900000099", created.path("totalAmount"));
        money(new java.math.BigDecimal("9900000099").multiply(created.path("exchangeRate").decimalValue())
                .setScale(2, java.math.RoundingMode.HALF_UP).toPlainString(), created.path("totalAmountCny"));
    }

    @Test
    void concurrent_neverOverOrders() throws Exception {
        long po = draft();
        long b = itemId(po, "B-1");
        ExecutorService pool = Executors.newFixedThreadPool(2);
        int succeeded = 0;
        try {
            CountDownLatch go = new CountDownLatch(1);
            List<Future<JsonNode>> calls = new ArrayList<>();
            for (int i = 0; i < 2; i++) {
                calls.add(pool.submit(() -> {
                    go.await();
                    return batch(po, false, b, 60);
                }));
            }
            go.countDown();
            for (Future<JsonNode> c : calls) {
                succeeded += c.get().path("code").asInt(-1) == 0 ? 1 : 0;
            }
        } finally {
            pool.shutdown();
        }
        assertEquals(1, succeeded);
        assertEquals(100, jdbc.queryForObject("select sum(i.quantity) from purchase_order_item i join purchase_order p on p.id = i.po_id"
                + " where i.so_id = ? and i.model = 'B-1' and i.deleted_at is null and p.deleted_at is null", Integer.class, so));
    }
}
