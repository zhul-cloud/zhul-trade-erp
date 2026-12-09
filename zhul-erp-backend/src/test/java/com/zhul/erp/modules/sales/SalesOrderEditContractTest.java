package com.zhul.erp.modules.sales;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * openspec sales-order-edit-before-payment：客户还没付款的订单，在 PI 上出新版本修改，发送后订单同步，订单号不变；
 * 已向供应商下单的型号只能改单价；客户付款后不能再改。
 */
class SalesOrderEditContractTest extends SalesContractSupport {

    @AfterEach
    void inventoryConsistency() {
        com.zhul.erp.modules.inventory.InventoryConsistency.check(jdbc, 0);
    }

    private record Order(long pi, long so, long supplier, List<Long> quotationItems) {
    }

    /** 报价 A、B、C、D 四个型号（成本来自 supplier 的回价），PI 只开 A、B、C，先采购后收款转成订单 */
    private Order order() throws Exception {
        long sup = supplier("华控自动化", null);
        long c = customer("ACROBOT", "Brazil");
        List<Long> items = quotationItemIds(quotation(c, 2, "USD", null,
                l("A-1", 10, "200", "50"), l("B-1", 10, "200", "50"), l("C-1", 10, "200", "50"), l("D-1", 10, "200", "50")));
        for (Long i : items) {
            long inquiryItem = jdbc.queryForObject("select inquiry_item_id from quotation_item where id = ?", Long.class, i);
            jdbc.update("insert into sourcing_quote (tenant_id, inquiry_item_id, quoted_by, supplier_id, channel, shop_name) values (0, ?, ?, ?, 4, '')",
                    inquiryItem, ADMIN_USER, sup);
            jdbc.update("update quotation_item set cost_quote_id = (select max(id) from sourcing_quote where inquiry_item_id = ?) where id = ?",
                    inquiryItem, i);
        }
        long pi = sentPi(items.subList(0, 3), null);
        ok(call(json(post(PI + "/" + pi + "/convert"), write(Map.of("payLater", true, "payLaterReason", "老客户，月底前付款"))), admin));
        long so = jdbc.queryForObject("select max(id) from sales_order where tenant_id = 0 and pi_id = ?", Long.class, pi);
        return new Order(pi, so, sup, items);
    }

    private JsonNode order(long so) throws Exception {
        return ok(call(get(SO + "/" + so), admin));
    }

    private JsonNode pi(long id) throws Exception {
        return ok(call(get(PI + "/" + id), admin));
    }

    private int requirementQty(long so, String model) {
        return jdbc.queryForObject("select coalesce(sum(r.quantity), 0) from purchase_requirement r join sales_order_item i on i.id = r.so_item_id"
                + " where i.so_id = ? and i.model = ? and r.status = 1 and r.deleted_at is null", Integer.class, so, model);
    }

    private int draftQty(long supplier, String model) {
        return jdbc.queryForObject("select coalesce(sum(i.quantity), 0) from purchase_order_item i join purchase_order p on p.id = i.po_id"
                + " where p.supplier_id = ? and p.status = 1 and p.deleted_at is null and i.deleted_at is null and i.model = ?",
                Integer.class, supplier, model);
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> items(Map<String, Object> body) {
        return (List<Map<String, Object>>) body.get("items");
    }

    @Test
    void unpaid_reviseAndSend_syncsOrder_requirementsFollow() throws Exception {
        Order o = order();
        String soNo = order(o.so()).path("soNo").asText();
        assertEquals("", order(o.so()).path("editBlock").asText(""), "未付款的订单可以修改");
        assertEquals("", pi(o.pi()).path("order").path("editBlock").asText(""));
        assertEquals(10, draftQty(o.supplier(), "A-1"));

        // 出新版本：加 D，A 改 15 个，B 改价 60，删 C
        JsonNode rev = ok(call(post(PI + "/" + o.pi() + "/revise"), admin));
        assertTrue(rev.path("editable").asBoolean(), "已转订单的 PI 出新版本后可以编辑");
        ok(call(json(post(PI + "/" + o.pi() + "/items"),
                write(Map.of("items", List.of(Map.of("quotationItemId", o.quotationItems().get(3), "quantity", 10))))), admin));
        Map<String, Object> body = saveBody(pi(o.pi()));
        List<Map<String, Object>> lines = new ArrayList<>(items(body));
        lines.get(0).put("quantity", 15);
        lines.get(1).put("unitPrice", 60);
        lines.remove(2);
        body.put("items", lines);
        ok(savePi(o.pi(), body));
        assertEquals(10, order(o.so()).path("items").get(0).path("quantity").asInt(), "发送前订单不变");
        ok(send(o.pi()));

        JsonNode d = order(o.so());
        assertEquals(soNo, d.path("soNo").asText(), "订单号不变");
        assertEquals(2, d.path("piVersionNo").asInt());
        assertEquals(3, d.path("items").size());
        assertEquals("A-1", d.path("items").get(0).path("model").asText());
        assertEquals(15, d.path("items").get(0).path("quantity").asInt());
        money("60", d.path("items").get(1).path("unitPrice"));
        assertEquals("D-1", d.path("items").get(2).path("model").asText());
        money("1850", d.path("totalAmount"));
        assertEquals(3, pi(o.pi()).path("status").asInt(), "PI 仍是已转订单");

        // 采购需求与草稿采购单跟着改
        assertEquals(15, requirementQty(o.so(), "A-1"));
        assertEquals(0, requirementQty(o.so(), "C-1"), "删除的型号需求关闭");
        assertEquals(10, requirementQty(o.so(), "D-1"), "新增的型号生成需求");
        assertEquals(15, draftQty(o.supplier(), "A-1"));
        assertEquals(0, draftQty(o.supplier(), "C-1"));
        assertEquals(10, draftQty(o.supplier(), "D-1"));
        assertEquals(1, jdbc.queryForObject("select won from quotation_item where id = ?", Integer.class, o.quotationItems().get(3)), "新增的报价行成交");
        assertEquals(0, jdbc.queryForObject("select won from quotation_item where id = ?", Integer.class, o.quotationItems().get(2)), "删除的报价行不再成交");
    }

    @Test
    void ordered_onlyPriceChanges_paidBlocksRevise() throws Exception {
        Order o = order();
        long draft = jdbc.queryForObject("select max(id) from purchase_order where tenant_id = 0 and supplier_id = ? and status = 1 and deleted_at is null",
                Long.class, o.supplier());
        priceAndConfirm(draft, "200", admin);

        // 订单详情与 PI 新版本都标出：已下单的只能改单价，没下单的都能改
        JsonNode before = order(o.so());
        assertEquals(1, before.path("items").get(0).path("editScope").asInt());
        // 已下单的型号改数量、删除都不行
        JsonNode rev = ok(call(post(PI + "/" + o.pi() + "/revise"), admin));
        JsonNode line = rev.path("version").path("items").get(0);
        assertEquals(1, line.path("orderEditScope").asInt());
        assertEquals(10, line.path("orderQuantity").asInt());
        money("50", line.path("orderUnitPrice"));
        Map<String, Object> body = saveBody(pi(o.pi()));
        items(body).get(0).put("quantity", 12);
        ok(savePi(o.pi(), body));
        assertEquals("A-1 已向供应商下单，不能改数量；少要的请在订单上用部分取消", fail(send(o.pi())).path("message").asText());

        // 只改单价可以
        items(body).get(0).put("quantity", 10);
        items(body).get(0).put("unitPrice", 55);
        ok(savePi(o.pi(), body));
        ok(send(o.pi()));
        JsonNode d = order(o.so());
        money("55", d.path("items").get(0).path("unitPrice"));
        money("1550", d.path("totalAmount"));

        // 客户付款（有水单）后不能再出新版本
        ok(uploadSlip(o.pi(), "500", java.time.LocalDate.now().toString(), admin));
        String blocked = "客户已上传水单，订单不能再改；少要的型号请用部分取消";
        assertEquals(blocked, order(o.so()).path("editBlock").asText());
        assertEquals("PI 已转成订单 " + d.path("soNo").asText() + "，" + blocked,
                fail(call(post(PI + "/" + o.pi() + "/revise"), admin)).path("message").asText());
    }

    @Test
    void abandon_leavesOrderUnchanged() throws Exception {
        Order o = order();
        ok(call(post(PI + "/" + o.pi() + "/revise"), admin));
        Map<String, Object> body = saveBody(pi(o.pi()));
        items(body).get(0).put("quantity", 20);
        ok(savePi(o.pi(), body));
        ok(call(post(PI + "/" + o.pi() + "/abandon"), admin));
        JsonNode d = order(o.so());
        assertEquals(10, d.path("items").get(0).path("quantity").asInt());
        assertEquals(1, d.path("piVersionNo").asInt());
        assertEquals(10, requirementQty(o.so(), "A-1"));
    }

    @Test
    void manual_editQuantityPriceAndModels() throws Exception {
        long c = customer("ACROBOT", "Brazil");
        Map<String, Object> m = new java.util.LinkedHashMap<>();
        m.put("customerId", c);
        m.put("currencyCode", "USD");
        m.put("items", List.of(
                Map.of("productId", manualProduct("M-1"), "quantity", 5, "unitPrice", "10"),
                Map.of("productId", manualProduct("M-2"), "quantity", 5, "unitPrice", "10")));
        JsonNode so = ok(call(json(post(SO), write(m)), admin));
        long id = so.path("id").asLong();
        assertEquals("", so.path("editBlock").asText(""), "未付款的手动订单可以修改");
        assertEquals(2, so.path("items").get(0).path("editScope").asInt());

        long line1 = so.path("items").get(0).path("id").asLong();
        Map<String, Object> edit = Map.of(
                "items", List.of(
                        Map.of("id", line1, "productId", manualProduct("M-1"), "quantity", 3, "unitPrice", "12"),
                        Map.of("productId", manualProduct("M-3"), "quantity", 2, "unitPrice", "20")),
                "fees", List.of(Map.of("feeName", "运费", "amount", "15")));
        JsonNode d = ok(call(json(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(SO + "/" + id + "/items"), write(edit)), admin));
        assertEquals(so.path("soNo").asText(), d.path("soNo").asText());
        assertEquals(2, d.path("items").size());
        assertEquals(3, d.path("items").get(0).path("quantity").asInt());
        money("36", d.path("items").get(0).path("amount"));
        assertEquals("M-3", d.path("items").get(1).path("model").asText());
        money("91", d.path("totalAmount"));
        assertEquals(3, requirementQty(id, "M-1"));
        assertEquals(0, requirementQty(id, "M-2"));
        assertEquals(2, requirementQty(id, "M-3"));

        // PI 转成的订单不走这个接口
        Order pi = order();
        assertEquals("PI 转成的订单请在 PI 上出新版本修改",
                fail(call(json(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(SO + "/" + pi.so() + "/items"), write(edit)), admin))
                        .path("message").asText());
    }
}
