package com.zhul.erp.modules.sales;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * openspec feedback-1229：缺货退款抵扣部分取消、退款申请取消未发货的型号、PI 转成的订单抵扣客户余额。
 * 同一张订单上，收款状态、应收、待处理多收、可退金额、毛利、经营统计只算一次。
 */
class ShortageRefundContractTest extends SalesContractSupport {

    private static final String CREDIT = "/api/v1/finance/credits";
    private static final String REFUND = "/api/v1/finance/refunds";
    private static final String RQ = "/api/v1/finance/refund-requests";

    private long customerId;

    private long order(Integer discountType, String discountValue, String paid, L... lines) throws Exception {
        return order(discountType, discountValue, paid, false, lines);
    }

    private long order(Integer discountType, String discountValue, String paid, boolean feeDiff, L... lines) throws Exception {
        customerId = customer("ACROBOT", "Brazil");
        bankAccount("USD");
        JsonNode created = ok(createPi(quotationItemIds(quotation(customerId, 2, "USD", null, lines))));
        long pi = created.path("id").asLong();
        Map<String, Object> body = saveBody(created);
        body.put("bankAccountId", jdbc.queryForObject("select min(id) from tenant_bank_account where tenant_id = 0", Integer.class));
        if (discountType != null) {
            body.put("discountType", discountType);
            body.put("discountValue", discountValue);
        }
        ok(savePi(pi, body));
        ok(send(pi));
        ok(confirmReceipt(pi, paid, null, feeDiff, admin));
        ok(call(json(post(PI + "/" + pi + "/convert"), "{}"), admin));
        return jdbc.queryForObject("select max(id) from sales_order where tenant_id = 0 and pi_id = ?", Long.class, pi);
    }

    private JsonNode detail(long so) throws Exception {
        return ok(call(get(SO + "/" + so), admin));
    }

    private long item(long so, int index) throws Exception {
        return detail(so).path("items").get(index).path("id").asLong();
    }

    private JsonNode refund(long so, String amount) throws Exception {
        return ok(call(json(post(REFUND), write(refundBody(so, amount))), admin));
    }

    private Map<String, Object> refundBody(long so, String amount) {
        Map<String, Object> b = new LinkedHashMap<>();
        b.put("soId", so);
        b.put("refundDate", LocalDate.now().toString());
        b.put("reason", "SHORT");
        b.put("amount", amount);
        b.put("method", 3);
        return b;
    }

    private Map<String, Object> cancelBody(long itemId, int qty, Long... refundIds) {
        Map<String, Object> b = new LinkedHashMap<>();
        b.put("items", List.of(Map.of("itemId", itemId, "quantity", qty)));
        b.put("reason", "OUT_OF_STOCK");
        b.put("refundIds", List.of(refundIds));
        return b;
    }

    private JsonNode cancel(long so, Map<String, Object> body) throws Exception {
        return call(json(post(SO + "/" + so + "/partial-cancel"), write(body)), admin);
    }

    private JsonNode overpaid() throws Exception {
        return ok(call(get(CREDIT + "/overpaid"), admin));
    }

    private JsonNode cost(long so) throws Exception {
        return detail(so).path("cost");
    }

    private JsonNode reportRow() throws Exception {
        JsonNode r = ok(call(get("/api/v1/finance/operating-report").param("year", String.valueOf(LocalDate.now().getYear())), admin));
        for (JsonNode row : r.path("rows")) {
            if (row.path("month").asInt() == LocalDate.now().getMonthValue()) {
                return row;
            }
        }
        throw new AssertionError("经营统计没有本月");
    }

    private JsonNode refundable(long so) throws Exception {
        return ok(call(get(REFUND + "/refundable/" + so), admin));
    }

    private BigDecimal receivedCny(long so) {
        return jdbc.queryForObject("select sum(amount_cny) from payment_receipt where status = 1 and kind = 2 and pi_id ="
                + " (select pi_id from sales_order where id = ?)", BigDecimal.class, so);
    }

    private void addBalance(String amount, String cny) throws Exception {
        Map<String, Object> b = new LinkedHashMap<>();
        b.put("customerId", customerId);
        b.put("currencyCode", "USD");
        b.put("direction", 1);
        b.put("amount", amount);
        b.put("amountCny", cny);
        b.put("reason", "旧余额补登记");
        ok(call(json(post(CREDIT + "/adjust"), write(b)), admin));
    }

    private BigDecimal balance() throws Exception {
        BigDecimal sum = BigDecimal.ZERO;
        for (JsonNode a : ok(call(get(CREDIT + "/customer/" + customerId), admin))) {
            sum = sum.add(a.path("available").decimalValue());
        }
        return sum;
    }

    // ---------------------------------------------------------------- 部分取消抵扣已有退款

    /** 生产 SO20261204002 的金额：合计 2,695.33、到账 2,400.33、缺货型号 1,370.00 已退款转余额，另有 295.00 用旧余额支付 */
    @Test
    void refundedShortage_offsetsPartialCancel_thenCreditSettlesOrder() throws Exception {
        long so = order(null, null, "2400.33", l("6AV2128-3KB06-0AX0", 1, "8000", "1370"), l("B-1", 1, "5000", "1325.33"));
        long pi = jdbc.queryForObject("select pi_id from sales_order where id = ?", Long.class, so);
        long a = item(so, 0);
        long tk = refund(so, "1370").path("id").asLong();
        BigDecimal tkCny = jdbc.queryForObject("select amount_cny from fin_customer_refund where id = ?", BigDecimal.class, tk);

        // 不勾选：会再多出 1,075 待处理多收；勾选后没有
        JsonNode plain = ok(call(json(post(SO + "/" + so + "/partial-cancel/preview"), write(cancelBody(a, 1))), admin));
        money("1075", plain.path("overpaidAfter"));
        assertEquals(1, plain.path("refunds").size());
        money("1370", plain.path("refunds").get(0).path("available"));
        JsonNode pv = ok(call(json(post(SO + "/" + so + "/partial-cancel/preview"), write(cancelBody(a, 1, tk))), admin));
        money("1370", pv.path("refundOffset"));
        money("0", pv.path("overpaidAfter"));

        JsonNode after = ok(cancel(so, cancelBody(a, 1, tk)));
        money("1325.33", after.path("totalAmount"));
        money("2400.33", after.path("receivedAmount"));
        money("1370", after.path("refundOffsetAmount"));
        money("295", after.path("remainingAmount"));
        assertEquals("部分到账", after.path("receiptStatusName").asText());
        money("1370", after.path("partialCancels").get(0).path("refundOffset"));
        assertTrue(overpaid().isEmpty());
        JsonNode p = ok(call(get(PI + "/" + pi), admin));
        money("295", p.path("remainingAmount"));
        money("1370", p.path("refundOffsetAmount"));
        JsonNode receivable = ok(call(get("/api/v1/finance/receivables"), admin));
        money("295", receivable.path("rows").get(0).path("remainingAmount"));
        money("1370", receivable.path("rows").get(0).path("refundOffsetAmount"));
        // 没收齐：收入按减少后的合计，不再扣退款
        JsonNode c1 = cost(so);
        assertEquals(0, detail(so).path("totalAmountCny").decimalValue().compareTo(c1.path("revenue").decimalValue()));
        money("0", c1.path("refund"));
        money(tkCny.toPlainString(), c1.path("refundOffsetCny"));
        money("1030.33", refundable(so).path("refundable"));
        money("1370", ok(call(get(REFUND + "/" + tk), admin)).path("cancelOffsetAmount"));

        // 补登记 295 并抵到 PI 转成的订单
        addBalance("295", "1932.25");
        assertEquals("抵扣不能超过待付金额 USD 295.00",
                fail(call(json(post(SO + "/" + so + "/credit"), "{\"amount\":300}"), admin)).path("message").asText());
        JsonNode paid = ok(call(json(post(SO + "/" + so + "/credit"), "{\"amount\":295}"), admin));
        assertEquals("已到账", paid.path("receiptStatusName").asText());
        money("0", paid.path("remainingAmount"));
        money("2695.33", paid.path("receivedAmount"));
        assertTrue(overpaid().isEmpty());
        assertTrue(ok(call(get("/api/v1/finance/receivables"), admin)).path("rows").isEmpty());
        JsonNode c2 = cost(so);
        assertEquals(0, receivedCny(so).subtract(tkCny).compareTo(c2.path("revenue").decimalValue()), "收入 = 到账 − 缺货退款");
        money("0", c2.path("refund"));
        money("0", c2.path("overpaidCny"));
        JsonNode row = reportRow();
        money("0", row.path("refund"));
        money("0", row.path("refundToCredit"));
        money(tkCny.toPlainString(), row.path("refundOffset"));
        assertEquals(0, c2.path("revenue").decimalValue().compareTo(row.path("revenue").decimalValue()));
        // 抵完的退款不能再抵
        assertTrue(fail(cancel(so, cancelBody(item(so, 1), 1, tk))).path("message").asText().length() > 0);
    }

    @Test
    void refundLargerSmallerAndSeveral_onlyDecreaseIsOffset_voidGoesBackToOverpaid() throws Exception {
        long so = order(null, null, "1000", l("A-1", 5, "50", "100"), l("B-1", 5, "50", "100"));
        long a = item(so, 0);
        long big = refund(so, "120").path("id").asLong();
        BigDecimal bigCny = jdbc.queryForObject("select amount_cny from fin_customer_refund where id = ?", BigDecimal.class, big);
        // 退款 120 > 减少 100：20 仍是普通退款
        ok(cancel(so, cancelBody(a, 1, big)));
        assertTrue(overpaid().isEmpty());
        BigDecimal offCny = bigCny.multiply(new BigDecimal("100")).divide(new BigDecimal("120"), 2, java.math.RoundingMode.HALF_UP);
        money(offCny.toPlainString(), cost(so).path("refundOffsetCny"));
        money(bigCny.subtract(offCny).toPlainString(), cost(so).path("refund"));
        money("880", refundable(so).path("refundable"));
        // 再取消 1 个：这张只剩 20 可抵，加上第二张 30，共抵 50，剩 50 待处理多收
        long small = refund(so, "30").path("id").asLong();
        ok(cancel(so, cancelBody(a, 1, small, big)));
        money("50", overpaid().get(0).path("pending"));
        money("0", cost(so).path("refund"));
        // 作废第二张：30 回到待处理多收
        ok(call(json(post(REFUND + "/" + small + "/void"), "{\"reason\":\"录错\"}"), admin));
        money("80", overpaid().get(0).path("pending"));
        money("120", detail(so).path("refundOffsetAmount"));
        // 作废的、别的订单的不能选
        assertEquals("选择的退款单已作废、已抵完或不属于这张订单，请刷新后重试",
                fail(cancel(so, cancelBody(a, 1, small))).path("message").asText());
    }

    @Test
    void manualOrder_offsetsOnOrder() throws Exception {
        long c = customer("Pacific Controls", "Australia");
        bankAccount("USD");
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("customerId", c);
        m.put("items", List.of(Map.of("productId", manualProduct("M-1"), "quantity", 4, "unitPrice", "100"),
                Map.of("productId", manualProduct("M-2"), "quantity", 1, "unitPrice", "100")));
        long so = ok(call(json(post(SO), write(m)), admin)).path("id").asLong();
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("amount", "500");
        r.put("receiptDate", LocalDate.now().toString());
        r.put("bankAccountId", jdbc.queryForObject("select min(id) from tenant_bank_account where tenant_id = 0", Integer.class));
        ok(call(json(post(SO + "/" + so + "/receipts"), write(r)), admin));
        long tk = refund(so, "200").path("id").asLong();
        JsonNode after = ok(cancel(so, cancelBody(item(so, 0), 2, tk)));
        assertEquals("已到账", after.path("receiptStatusName").asText());
        money("200", after.path("refundOffsetAmount"));
        money("0", after.path("remainingAmount"));
        assertTrue(overpaid().isEmpty());
        ok(call(json(post(REFUND + "/" + tk + "/void"), "{\"reason\":\"录错\"}"), admin));
        money("200", overpaid().get(0).path("pending"));
    }

    // ---------------------------------------------------------------- 退款申请取消型号

    private Map<String, Object> apply(long so, String amount, Object... itemQty) {
        Map<String, Object> b = new LinkedHashMap<>();
        b.put("soId", so);
        b.put("amount", amount);
        b.put("reason", "SHORT");
        b.put("method", 3);
        List<Map<String, Object>> items = new ArrayList<>();
        for (int i = 0; i < itemQty.length; i += 2) {
            items.add(Map.of("itemId", itemQty[i], "quantity", itemQty[i + 1]));
        }
        b.put("cancelItems", items);
        return b;
    }

    private JsonNode execute(long id, String amount) throws Exception {
        return call(json(post(RQ + "/" + id + "/execute"), write(Map.of("amount", amount, "refundDate", LocalDate.now().toString()))), admin);
    }

    @Test
    void request_cancelsModelsOnExecute_andReexecuteAfterVoidOnlyOffsets() throws Exception {
        // 折扣 10%：取消 A 全部 5 个，合计 900 → 450，减少 450
        long so = order(1, "10", "900", l("A-1", 5, "50", "100"), l("B-1", 5, "50", "100"));
        long a = item(so, 0);
        long b = item(so, 1);
        JsonNode can = ok(call(get(RQ + "/refundable/" + so), admin)).path("cancellableItems");
        assertEquals(2, can.size());
        assertEquals(5, can.get(0).path("cancellable").asInt());
        assertTrue(fail(call(json(post(RQ), write(apply(so, "100"))), admin)).path("message").asText().contains("不再发货的型号"));
        assertEquals("A-1 最多还能取消 5 个", fail(call(json(post(RQ), write(apply(so, "100", a, 6))), admin)).path("message").asText());
        assertEquals("所有型号都要取消，请用「取消订单」",
                fail(call(json(post(RQ), write(apply(so, "900", a, 5, b, 5))), admin)).path("message").asText());

        JsonNode rq = ok(call(json(post(RQ), write(apply(so, "450", a, 5))), admin));
        long id = rq.path("id").asLong();
        assertEquals(3, rq.path("items").get(0).path("lineType").asInt());
        money("450", rq.path("items").get(0).path("amount"));
        assertFalse(rq.path("itemsCancelled").asBoolean());
        money("900", detail(so).path("totalAmount"));

        // 提交后 A 有 1 个在出库：整笔不生效
        jdbc.update("insert into outbound_order (tenant_id, ob_no, so_id, status) values (0, 'ITOB9', ?, 1)", so);
        long ob = jdbc.queryForObject("select max(id) from outbound_order where tenant_id = 0", Long.class);
        jdbc.update("insert into outbound_order_item (tenant_id, outbound_id, so_item_id, quantity) values (0, ?, ?, 1)", ob, a);
        assertEquals("A-1 最多还能取消 4 个（出库中 1 个）", fail(execute(id, "450")).path("message").asText());
        assertEquals(0, jdbc.queryForObject("select count(*) from fin_customer_refund where tenant_id = 0", Integer.class));
        assertEquals(0, balance().signum());
        jdbc.update("delete from outbound_order_item where tenant_id = 0");
        jdbc.update("delete from outbound_order where tenant_id = 0");

        JsonNode done = ok(execute(id, "400"));
        assertEquals("已执行", done.path("statusName").asText());
        JsonNode d = detail(so);
        money("450", d.path("totalAmount"));
        money("400", d.path("refundOffsetAmount"));
        assertEquals(0, d.path("items").get(0).path("quantity").asInt());
        assertTrue(d.path("partialCancels").get(0).path("remark").asText().contains(rq.path("requestNo").asText()));
        money("50", overpaid().get(0).path("pending"));

        // 退款单作废：钱回到待处理多收；重新执行只抵扣、不再取消
        ok(call(json(post(REFUND + "/" + done.path("refundId").asLong() + "/void"), "{\"reason\":\"改金额\"}"), admin));
        money("450", overpaid().get(0).path("pending"));
        JsonNode again = ok(call(get(RQ + "/" + id), admin));
        assertTrue(again.path("itemsCancelled").asBoolean());
        money("450", again.path("maxAmount"));
        ok(execute(id, "450"));
        assertTrue(overpaid().isEmpty());
        assertEquals(5, detail(so).path("items").get(0).path("cancelledQuantity").asInt());
        assertEquals(1, detail(so).path("partialCancels").size());
        money("450", detail(so).path("refundOffsetAmount"));
    }

    /** 多出来的钱处理过一部分：只能退剩下的 */
    @Test
    void reexecute_limitedToOverpaidLeft() throws Exception {
        long so = order(null, null, "1000", l("A-1", 5, "50", "100"), l("B-1", 5, "50", "100"));
        long id = ok(call(json(post(RQ), write(apply(so, "500", item(so, 0), 5))), admin)).path("id").asLong();
        long tk = ok(execute(id, "500")).path("refundId").asLong();
        ok(call(json(post(REFUND + "/" + tk + "/void"), "{\"reason\":\"改去向\"}"), admin));
        JsonNode over = overpaid().get(0);
        ok(call(json(post(CREDIT + "/overpaid"), write(Map.of("ownerType", over.path("ownerType").asText(),
                "ownerId", over.path("ownerId").asLong(), "amount", "300", "mode", "CREDIT"))), admin));
        money("200", ok(call(get(RQ + "/" + id), admin)).path("maxAmount"));
        assertEquals("最多还能退 USD 200.00", fail(execute(id, "500")).path("message").asText());
        ok(execute(id, "200"));
        assertTrue(overpaid().isEmpty());
    }

    /** 两个人同时登记同一张订单的退款：不能退两遍 */
    @Test
    void concurrentDirectRefund_onlyOnce() throws Exception {
        long so = order(null, null, "1000", l("A-1", 5, "50", "100"), l("B-1", 5, "50", "100"));
        String body = write(refundBody(so, "1000"));
        var start = new java.util.concurrent.CountDownLatch(1);
        List<java.util.concurrent.CompletableFuture<JsonNode>> runs = new ArrayList<>();
        for (int i = 0; i < 2; i++) {
            runs.add(java.util.concurrent.CompletableFuture.supplyAsync(() -> {
                try {
                    start.await();
                    return call(json(post(REFUND), body), admin);
                } catch (Exception e) {
                    throw new IllegalStateException(e);
                }
            }));
        }
        start.countDown();
        int done = 0;
        for (var r : runs) {
            done += r.get(30, java.util.concurrent.TimeUnit.SECONDS).path("code").asInt() == 0 ? 1 : 0;
        }
        assertEquals(1, done);
        assertEquals(1, jdbc.queryForObject("select count(*) from fin_customer_refund where so_id = ?", Integer.class, so));
    }

    @Test
    void reexecute_refusedAfterOverpaidProcessed() throws Exception {
        long so = order(null, null, "1000", l("A-1", 5, "50", "100"), l("B-1", 5, "50", "100"));
        long id = ok(call(json(post(RQ), write(apply(so, "500", item(so, 0), 5))), admin)).path("id").asLong();
        long tk = ok(execute(id, "500")).path("refundId").asLong();
        ok(call(json(post(REFUND + "/" + tk + "/void"), "{\"reason\":\"改去向\"}"), admin));
        JsonNode over = overpaid().get(0);
        ok(call(json(post(CREDIT + "/overpaid"), write(Map.of("ownerType", over.path("ownerType").asText(),
                "ownerId", over.path("ownerId").asLong(), "amount", "500", "mode", "CREDIT"))), admin));
        assertTrue(fail(execute(id, "500")).path("message").asText().contains("请驳回这张申请"));
        assertEquals(0, balance().compareTo(new BigDecimal("500")));
    }

    @Test
    void request_withExtraCompensation_andKeepItems() throws Exception {
        long so = order(null, null, "1000", l("A-1", 5, "50", "100"), l("B-1", 5, "50", "100"));
        JsonNode rq = ok(call(json(post(RQ), write(apply(so, "130", item(so, 0), 1))), admin));
        assertEquals(2, rq.path("items").size());
        money("100", rq.path("items").get(0).path("amount"));
        money("30", rq.path("items").get(1).path("amount"));
        // 驳回不影响订单
        ok(call(json(post(RQ + "/" + rq.path("id").asLong() + "/reject"), "{\"reason\":\"先不退\"}"), admin));
        money("1000", detail(so).path("totalAmount"));
        Map<String, Object> keep = apply(so, "50");
        keep.put("keepItems", true);
        long id = ok(call(json(post(RQ), write(keep)), admin)).path("id").asLong();
        ok(execute(id, "50"));
        money("1000", detail(so).path("totalAmount"));
        money("0", detail(so).path("refundOffsetAmount"));
        assertTrue(cost(so).path("refund").decimalValue().signum() > 0, "没取消型号的仍是普通退款");
    }

    // ---------------------------------------------------------------- PI 转成的订单抵扣客户余额

    @Test
    void piOrderCredit_voidAndCancelRelease_piOwnCreditUntouched() throws Exception {
        long so = order(null, null, "700", l("A-1", 5, "50", "100"), l("B-1", 5, "50", "100"));
        long pi = jdbc.queryForObject("select pi_id from sales_order where id = ?", Long.class, so);
        addBalance("200", "1400");
        assertTrue(call(json(post(SO + "/" + so + "/credit"), "{\"amount\":250}"), admin).path("message").asText().contains("余额"));
        assertEquals("抵扣金额须大于 0", fail(call(json(post(SO + "/" + so + "/credit"), "{\"amount\":0}"), admin)).path("message").asText());
        JsonNode d = ok(call(json(post(SO + "/" + so + "/credit"), "{\"amount\":200}"), admin));
        money("900", d.path("receivedAmount"));
        money("100", d.path("remainingAmount"));
        assertEquals(0, balance().signum());
        long receipt = jdbc.queryForObject("select max(id) from payment_receipt where pi_id = ? and payment_method = 'CREDIT' and status = 1",
                Long.class, pi);
        for (JsonNode r : d.path("receipts")) {
            assertEquals(r.path("id").asLong() == receipt, r.path("orderCredit").asBoolean());
            assertTrue(r.path("voidable").asBoolean());
        }
        // 作废后余额释放
        ok(call(json(post(PI + "/" + pi + "/receipts/" + receipt + "/void"), "{\"reason\":\"抵错\"}"), admin));
        assertEquals(0, balance().compareTo(new BigDecimal("200")));
        money("700", detail(so).path("receivedAmount"));
        // 取消订单释放补抵的余额，PI 保留现金到账
        ok(call(json(post(SO + "/" + so + "/credit"), "{\"amount\":200}"), admin));
        ok(call(json(post(SO + "/" + so + "/cancel"), "{\"reason\":\"客户不要了\"}"), admin));
        assertEquals(0, balance().compareTo(new BigDecimal("200")));
        money("700", ok(call(get(PI + "/" + pi), admin)).path("receivedAmount"));
        assertEquals("订单已取消，不能抵扣客户余额",
                fail(call(json(post(SO + "/" + so + "/credit"), "{\"amount\":10}"), admin)).path("message").asText());
    }

    /** 只有销售订单菜单的人能补抵，也能作废自己补抵的；不能在订单上作废 PI 的收款和别人的抵扣 */
    @Test
    void piOrderCredit_orderMenuOnly_voidsOwnOnly() throws Exception {
        long so = order(null, null, "700", l("A-1", 5, "50", "100"), l("B-1", 5, "50", "100"));
        long pi = jdbc.queryForObject("select pi_id from sales_order where id = ?", Long.class, so);
        addBalance("200", "1400");
        loginWithResources("it_sr_so", 100079);
        String staff = token("it_sr_so");
        String credit = "select max(id) from payment_receipt where pi_id = ? and payment_method = 'CREDIT' and status = 1";
        String body = "{\"reason\":\"抵错\"}";
        ok(call(json(post(SO + "/" + so + "/credit"), "{\"amount\":150}"), staff));
        long mine = jdbc.queryForObject(credit, Long.class, pi);
        long cash = jdbc.queryForObject("select max(id) from payment_receipt where pi_id = ? and payment_method <> 'CREDIT' and kind = 2 and status = 1",
                Long.class, pi);
        assertEquals("这张订单由 PI 转成，收款请在 PI 上作废",
                fail(call(json(post(SO + "/" + so + "/receipts/" + cash + "/void"), body), staff)).path("message").asText());
        ok(call(json(post(SO + "/" + so + "/receipts/" + mine + "/void"), body), staff));
        // 余额已释放：能重新抵满 200
        money("900", ok(call(json(post(SO + "/" + so + "/credit"), "{\"amount\":200}"), staff)).path("receivedAmount"));
        long others = jdbc.queryForObject(credit, Long.class, pi);
        jdbc.update("update payment_receipt set operator_id = ? where id = ?", BUYER_LIN, others);
        assertEquals("只能作废自己登记的余额抵扣",
                fail(call(json(post(SO + "/" + so + "/receipts/" + others + "/void"), body), staff)).path("message").asText());
        money("900", ok(call(get(SO + "/" + so), staff)).path("receivedAmount"));
    }

    /** 只抵同币种、同事业部的余额 */
    @Test
    void piOrderCredit_otherCurrencyOrUnit_notUsable() throws Exception {
        long so = order(null, null, "700", l("A-1", 5, "50", "100"), l("B-1", 5, "50", "100"));
        Map<String, Object> eur = new LinkedHashMap<>(Map.of("customerId", customerId, "currencyCode", "EUR", "direction", 1,
                "amount", "500", "amountCny", "3900", "reason", "旧余额补登记"));
        ok(call(json(post(CREDIT + "/adjust"), write(eur)), admin));
        assertTrue(fail(call(json(post(SO + "/" + so + "/credit"), "{\"amount\":10}"), admin)).path("message").asText().contains("余额"));
        addBalance("200", "1400");
        jdbc.update("update sales_order set business_unit_id = 7 where id = ?", so);
        assertTrue(fail(call(json(post(SO + "/" + so + "/credit"), "{\"amount\":10}"), admin)).path("message").asText().contains("余额"));
        money("700", detail(so).path("receivedAmount"));
    }

    /** 没有销售订单权限：写明原因、不能带型号提交；财务执行不受订单负责人范围限制 */
    @Test
    void request_withoutOrderPermission_andExecutorOutOfScope() throws Exception {
        long so = order(null, null, "1000", l("A-1", 5, "50", "100"), l("B-1", 5, "50", "100"));
        long a = item(so, 0);
        long id = ok(call(json(post(RQ), write(apply(so, "100", a, 1))), admin)).path("id").asLong();

        loginWithResources("it_sr_as", 100120);
        String staff = token("it_sr_as");
        JsonNode info = ok(call(get(RQ + "/refundable/" + so), staff));
        assertEquals(0, info.path("cancellableItems").size());
        assertTrue(info.path("cancelNote").asText().contains("没有销售订单权限"));
        assertEquals("没有销售订单权限，不能取消型号，请由业务员提出",
                fail(call(json(post(RQ), write(apply(so, "100", a, 1))), staff)).path("message").asText());
        ok(call(json(post(RQ), write(apply(so, "50"))), staff));

        jdbc.update("update sales_order set owner_id = ? where id = ?", BUYER_LIN, so);
        loginWithResources("it_sr_fin", 100110, 110209);
        String fin = token("it_sr_fin");
        assertEquals("已执行", ok(call(json(post(RQ + "/" + id + "/execute"),
                write(Map.of("amount", "100", "refundDate", LocalDate.now().toString()))), fin)).path("statusName").asText());
        assertEquals(4, jdbc.queryForObject("select quantity from sales_order_item where id = ?", Integer.class, a));
        money("100", new com.fasterxml.jackson.databind.node.DecimalNode(
                jdbc.queryForObject("select p.refund_offset_amount from proforma_invoice p join sales_order o on o.pi_id = p.id where o.id = ?",
                        BigDecimal.class, so)));
    }

    /** 两个人同时用同一张退款单抵扣：只能抵一次 */
    @Test
    void concurrentPartialCancel_refundOffsetOnce() throws Exception {
        long so = order(null, null, "1000", l("A-1", 5, "50", "100"), l("B-1", 5, "50", "100"));
        long a = item(so, 0);
        long tk = refund(so, "100").path("id").asLong();
        String body = write(cancelBody(a, 1, tk));
        var start = new java.util.concurrent.CountDownLatch(1);
        List<java.util.concurrent.CompletableFuture<JsonNode>> runs = new ArrayList<>();
        for (int i = 0; i < 2; i++) {
            runs.add(java.util.concurrent.CompletableFuture.supplyAsync(() -> {
                try {
                    start.await();
                    return call(json(post(SO + "/" + so + "/partial-cancel"), body), admin);
                } catch (Exception e) {
                    throw new IllegalStateException(e);
                }
            }));
        }
        start.countDown();
        int done = 0;
        for (var r : runs) {
            JsonNode res = r.get(30, java.util.concurrent.TimeUnit.SECONDS);
            if (res.path("code").asInt() == 0) {
                done++;
            } else {
                assertEquals("选择的退款单已作废、已抵完或不属于这张订单，请刷新后重试", res.path("message").asText());
            }
        }
        assertEquals(1, done);
        assertEquals(4, detail(so).path("items").get(0).path("quantity").asInt());
        money("100", detail(so).path("refundOffsetAmount"));
        assertTrue(overpaid().isEmpty());
    }

    /** 差的 5 是手续费：抵扣后仍算已到账，不冒出未收或多收 */
    @Test
    void feeDiffOrder_staysPaidAfterOffset() throws Exception {
        long so = order(null, null, "995", true, l("A-1", 5, "50", "100"), l("B-1", 5, "50", "100"));
        long tk = refund(so, "100").path("id").asLong();
        JsonNode d = ok(cancel(so, cancelBody(item(so, 0), 1, tk)));
        assertEquals("已到账", d.path("receiptStatusName").asText());
        money("0", d.path("remainingAmount"));
        assertTrue(overpaid().isEmpty());
        assertTrue(ok(call(get("/api/v1/finance/receivables"), admin)).path("rows").isEmpty());
        money("895", refundable(so).path("refundable"));
    }

    /** 上个月退的款这个月才抵：退款月份不再计退款，收入在订单月份扣 */
    @Test
    void refundInPreviousMonth_reportMovesToOrderMonth() throws Exception {
        long so = order(null, null, "1000", l("A-1", 5, "50", "100"), l("B-1", 5, "50", "100"));
        long tk = refund(so, "100").path("id").asLong();
        LocalDate last = LocalDate.now().withDayOfMonth(1).minusDays(1);
        jdbc.update("update fin_customer_refund set refund_date = ? where id = ?", last, tk);
        assertTrue(refundOf(last).signum() > 0);
        ok(cancel(so, cancelBody(item(so, 0), 1, tk)));
        assertEquals(0, refundOf(last).signum());
        assertEquals(0, cost(so).path("revenue").decimalValue().compareTo(reportRow().path("revenue").decimalValue()));
    }

    private BigDecimal refundOf(LocalDate day) throws Exception {
        JsonNode r = ok(call(get("/api/v1/finance/operating-report").param("year", String.valueOf(day.getYear())), admin));
        for (JsonNode row : r.path("rows")) {
            if (row.path("month").asInt() == day.getMonthValue()) {
                return row.path("refund").decimalValue().add(row.path("refundToCredit").decimalValue());
            }
        }
        return BigDecimal.ZERO;
    }

    @Test
    void otherTenantOrder_notReachable() throws Exception {
        long so = order(null, null, "700", l("A-1", 5, "50", "100"), l("B-1", 5, "50", "100"));
        long a = item(so, 0);
        jdbc.update("update sales_order set tenant_id = 1001 where id = ?", so);
        try {
            assertTrue(fail(call(json(post(SO + "/" + so + "/credit"), "{\"amount\":10}"), admin)).path("message").asText().contains("订单不存在"));
            assertTrue(fail(cancel(so, cancelBody(a, 1))).path("message").asText().contains("订单不存在"));
            assertTrue(fail(call(json(post(RQ), write(apply(so, "100", a, 1))), admin)).path("message").asText().contains("订单不存在"));
        } finally {
            jdbc.update("update sales_order set tenant_id = 0 where id = ?", so);
        }
    }
}
