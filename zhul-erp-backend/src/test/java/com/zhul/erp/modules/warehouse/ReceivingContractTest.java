package com.zhul.erp.modules.warehouse;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.modules.sales.SalesContractSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartFile;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static com.zhul.erp.support.TestDates.today;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * spec purchase/supplier-shipment、purchase/receiving-discrepancy、warehouse/*、system/file-attachment
 * 与 sales/sales-order「订单进度」的入库联动。
 */
class ReceivingContractTest extends SalesContractSupport {

    private static final String SHIP = "/api/v1/purchase/shipments";
    private static final String DIFF = "/api/v1/purchase/discrepancies";
    private static final String GR = "/api/v1/warehouse/receipts";
    private static final String SHOOT = "/api/v1/warehouse/shoots";
    private static final String FILE = "/api/v1/attachments";
    private static final long KEEPER = 99000041L;
    private static final int MENU_PO = 100088;
    private static final int MENU_SHIP = 100089;
    private static final int[] BUYER_BUTTONS = {110189, 110190, 110191, 110192};
    private static final byte[] MP4 = {0, 0, 0, 0x18, 'f', 't', 'y', 'p', 'i', 's', 'o', 'm', 0, 0, 2, 0};

    @org.springframework.beans.factory.annotation.Autowired
    private com.zhul.erp.modules.warehouse.service.ShipmentService shipmentService;

    private String lin;
    private String keeper;

    @BeforeEach
    void people() {
        jdbc.update("insert into role_resource (role_code, resource_id, resource_code) values (?, ?, '')", BUYER_ROLE, MENU_PO);
        jdbc.update("insert into role_resource (role_code, resource_id, resource_code) values (?, ?, '')", BUYER_ROLE, MENU_SHIP);
        for (int id : BUYER_BUTTONS) {
            jdbc.update("insert into role_resource (role_code, resource_id, resource_code) values (?, ?, '')", BUYER_ROLE, id);
        }
        jdbc.update("insert into user_basic (id, tenant_id, name, username, role_code, status) values (?, 0, '陈晨', 'it_keeper', 'ROLE_WH', 1)", KEEPER);
        jdbc.update("insert into account (id, tenant_id, user_id, username, admin_flag) values (?, 0, ?, 'it_keeper', 0)", KEEPER, KEEPER);
        lin = token("it_lin");
        keeper = token("it_keeper");
    }

    @AfterEach
    void cleanup() {
        jdbc.update("delete from account where id = ?", KEEPER);
        jdbc.update("delete from user_basic where id = ?", KEEPER);
    }

    // ---------------------------------------------------------------- 准备数据

    /** 一张订单：每行的采购回价来自林熙对 supplier 的报价；采购订单确认下单后返回采购订单详情 */
    private JsonNode orderedPo(long supplierId, L... lines) throws Exception {
        return priceAndConfirm(draftPo(supplierId, lines), "800", admin);
    }

    /** 同上，但停在草稿，返回草稿 ID */
    private long draftPo(long supplierId, L... lines) throws Exception {
        long c = customer("ACROBOT", "India");
        List<Long> items = quotationItemIds(quotation(c, 2, "USD", null, lines));
        for (Long i : items) {
            long inquiryItem = jdbc.queryForObject("select inquiry_item_id from quotation_item where id = ?", Long.class, i);
            jdbc.update("insert into sourcing_quote (tenant_id, inquiry_item_id, quoted_by, supplier_id, channel, shop_name) values (0, ?, ?, ?, 4, '')",
                    inquiryItem, BUYER_LIN, supplierId);
            long quote = jdbc.queryForObject("select max(id) from sourcing_quote where inquiry_item_id = ?", Long.class, inquiryItem);
            jdbc.update("update quotation_item set cost_quote_id = ? where id = ?", quote, i);
        }
        long pi = sentPi(items, null);
        ok(uploadSlip(pi, "1.00", "2026-10-07", admin));
        ok(call(json(post(PI + "/" + pi + "/convert"), "{}"), admin));
        return jdbc.queryForObject("select max(id) from purchase_order where tenant_id = 0 and supplier_id = ? and status = 1 and deleted_at is null",
                Long.class, supplierId);
    }

    private static long item(JsonNode po, int index) {
        return po.path("items").get(index).path("id").asLong();
    }

    private JsonNode ship(long poId, Map<Long, Integer> qty, String token) throws Exception {
        List<Map<String, Object>> items = new ArrayList<>();
        qty.forEach((k, v) -> items.add(Map.of("poItemId", k, "quantity", v)));
        Map<String, Object> body = new HashMap<>();
        body.put("poId", poId);
        body.put("carrier", "顺丰");
        body.put("trackingNo", "SF1234568812");
        body.put("shipDate", LocalDate.now().toString());
        body.put("items", items);
        return call(json(post(SHIP), write(body)), token);
    }

    /** 每个发货行 {实收, 合格, 不良} */
    private JsonNode accept(long shipmentId, List<int[]> qty, String token) throws Exception {
        JsonNode s = ok(call(get(GR + "/shipments/" + shipmentId), keeper));
        List<Map<String, Object>> items = new ArrayList<>();
        for (int i = 0; i < qty.size(); i++) {
            int[] q = qty.get(i);
            items.add(Map.of("shipmentItemId", s.path("shipment").path("items").get(i).path("id").asLong(),
                    "receivedQty", q[0], "qualifiedQty", q[1], "defectiveQty", q[2]));
        }
        return call(json(post(GR), write(Map.of("shipmentId", shipmentId, "receivedDate", LocalDate.now().toString(), "items", items))), token);
    }

    private JsonNode order(long soId) throws Exception {
        return ok(call(get(SO + "/" + soId), admin));
    }

    private long soOf(JsonNode po) {
        return po.path("items").get(0).path("soId").asLong();
    }

    private JsonNode diffs(String token, Map<String, Object> query) throws Exception {
        return ok(call(json(post(DIFF + "/page"), write(query)), token));
    }

    private JsonNode handle(long id, Map<String, Object> body) throws Exception {
        return call(json(post(DIFF + "/" + id + "/handle"), write(body)), lin);
    }

    private long upload(String ownerType, String name, byte[] bytes, String token) throws Exception {
        return ok(call(multipart(FILE).file(new MockMultipartFile("file", name, "application/octet-stream", bytes)).param("ownerType", ownerType),
                token)).path("id").asLong();
    }

    // ---------------------------------------------------------------- 供应商发货

    @Test
    void shipment_batches_limits_editVoid_andPoRestrictions() throws Exception {
        long sup = supplier("华控自动化", null);
        long c = customer("Siam", "Thailand");
        List<Long> qi = quotationItemIds(quotation(c, 2, "USD", null, l("A-1", 60, "1000", "200"), l("C-1", 10, "500", "100")));
        for (Long i : qi) {
            long inquiryItem = jdbc.queryForObject("select inquiry_item_id from quotation_item where id = ?", Long.class, i);
            jdbc.update("insert into sourcing_quote (tenant_id, inquiry_item_id, quoted_by, supplier_id, channel, shop_name) values (0, ?, ?, ?, 4, '')",
                    inquiryItem, BUYER_LIN, sup);
            jdbc.update("update quotation_item set cost_quote_id = (select max(id) from sourcing_quote where inquiry_item_id = ?) where id = ?", inquiryItem, i);
        }
        long pi = sentPi(qi, null);
        ok(uploadSlip(pi, "1.00", "2026-10-07", admin));
        ok(call(json(post(PI + "/" + pi + "/convert"), "{}"), admin));
        long draft = jdbc.queryForObject("select id from purchase_order where tenant_id = 0 and status = 1 and deleted_at is null", Long.class);
        JsonNode d = po(draft, lin);
        assertEquals("确认下单后才能登记发货", fail(ship(draft, Map.of(item(d, 0), 1), lin)).path("message").asText());

        JsonNode po = priceAndConfirm(draft, "800", admin);
        long a = item(po, 0);
        long cc = item(po, 1);
        JsonNode s1 = ok(ship(draft, Map.of(a, 40), lin));
        assertEquals("SD" + today() + "001", s1.path("shipment").path("sdNo").asText(), "内部单据不带前缀");
        assertEquals("采购员登记", s1.path("shipment").path("sourceName").asText());
        assertEquals("在途", s1.path("shipment").path("statusName").asText());

        JsonNode form = ok(call(get(SHIP + "/form").param("poId", String.valueOf(draft)), lin));
        assertEquals(2, form.path("lines").size(), "默认列出还没发完的型号");
        assertEquals(20, form.path("lines").get(0).path("quantity").asInt(), "默认为未发数量");
        assertEquals(10, form.path("lines").get(1).path("quantity").asInt());
        assertEquals("A-1 最多还能发 20 个", fail(ship(draft, Map.of(a, 30), lin)).path("message").asText());
        JsonNode future = call(json(post(SHIP), write(Map.of("poId", draft, "shipDate", LocalDate.now().plusDays(1).toString(),
                "items", List.of(Map.of("poItemId", cc, "quantity", 1))))), lin);
        assertEquals("发货日期不能晚于今天", fail(future).path("message").asText());

        // 采购订单：数量不能改到小于已发，有发货不能取消
        JsonNode p = po(draft, lin);
        assertEquals(40, p.path("items").get(0).path("shippedQty").asInt());
        assertEquals(20, p.path("items").get(0).path("unshippedQty").asInt());
        assertTrue(p.path("hasShipments").asBoolean());
        assertEquals(1, p.path("shipments").size());
        Map<String, Object> body = poBody(p, null);
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> lines = (List<Map<String, Object>>) body.get("items");
        lines.get(0).put("quantity", 30);
        assertEquals("A-1 已发 40 个，数量不能小于 40", fail(savePo(draft, body, admin)).path("message").asText());
        assertEquals("已有发货，请在到货差异里处理少发或退货",
                fail(call(json(post(PO + "/" + draft + "/cancel"), "{\"reason\":\"缺货\"}"), admin)).path("message").asText());

        // 修改：本单原数量计入可发上限；作废后数量回到未发
        long sid = s1.path("shipment").path("id").asLong();
        JsonNode edited = ok(call(json(put(SHIP + "/" + sid), write(Map.of("carrier", "中通", "trackingNo", "ZT001", "shipDate", LocalDate.now().toString(),
                "items", List.of(Map.of("poItemId", a, "quantity", 60))))), lin));
        assertEquals(60, edited.path("shipment").path("totalQuantity").asInt());
        assertEquals("ZT001", edited.path("shipment").path("trackingNo").asText());
        assertEquals("请填写原因", fail(call(json(post(SHIP + "/" + sid + "/void"), "{\"reason\":\"\"}"), lin)).path("message").asText());
        JsonNode voided = ok(call(json(post(SHIP + "/" + sid + "/void"), "{\"reason\":\"供应商发错单号\"}"), lin));
        assertEquals("已作废", voided.path("shipment").path("statusName").asText());
        assertEquals(60, po(draft, lin).path("items").get(0).path("unshippedQty").asInt());
        assertFalse(po(draft, lin).path("hasShipments").asBoolean());
        List<String> actions = new ArrayList<>();
        po(draft, lin).path("logs").forEach(l -> actions.add(l.path("action").asText()));
        assertTrue(actions.containsAll(List.of("登记发货", "修改发货", "作废发货")), actions.toString());

        // 列表：按快递单号末四位找到；状态筛选
        ok(ship(draft, Map.of(a, 10), lin));
        JsonNode page = ok(call(json(post(SHIP + "/page"), write(Map.of("keyword", "8812"))), lin));
        assertEquals(1, page.path("total").asInt());
        assertEquals(1, ok(call(json(post(SHIP + "/page"), write(Map.of("status", 3))), lin)).path("total").asInt());
        JsonNode pending = ok(call(json(post(GR + "/pending"), write(Map.of("keyword", "8812"))), keeper));
        assertEquals(1, pending.path("total").asInt(), "仓库在待收货里按快递单号找到货");
        assertEquals("林熙", pending.path("records").get(0).path("purchaserName").asText());
    }

    @Test
    void shipment_dataScope_andWarehouseCannotOpenPurchasePages() throws Exception {
        long sup = supplier("华控自动化", null);
        JsonNode po = orderedPo(sup, l("A-1", 2, "1000", "200"));
        long sid = ok(ship(po.path("id").asLong(), Map.of(item(po, 0), 2), lin)).path("shipment").path("id").asLong();
        jdbc.update("update purchase_order set purchaser_id = ? where id = ?", BUYER_JIANG, po.path("id").asLong());
        assertEquals(0, ok(call(json(post(SHIP + "/page"), "{}"), lin)).path("total").asInt(), "负责人为采购订单的采购员");
        assertEquals("发货单不存在", fail(call(get(SHIP + "/" + sid), lin)).path("message").asText());
        assertEquals(403, perform(json(post(SHIP + "/page"), "{}"), keeper).getStatus(), "仓库不能打开供应商发货");
        assertEquals(1, ok(call(json(post(GR + "/pending"), "{}"), keeper)).path("total").asInt(), "仓库看全部在途发货单");
        assertEquals(403, perform(json(post(GR + "/pending"), "{}"), lin).getStatus(), "采购员不能打开采购入库");
    }

    @Test
    void poDetail_viewsItsShipment_withoutShipmentMenu() throws Exception {
        long sup = supplier("华控自动化", null);
        JsonNode po = orderedPo(sup, l("A-1", 2, "1000", "200"));
        long poId = po.path("id").asLong();
        long sid = ok(ship(poId, Map.of(item(po, 0), 2), lin)).path("shipment").path("id").asLong();
        jdbc.update("delete from role_resource where role_code = ? and resource_id = ?", BUYER_ROLE, MENU_SHIP);
        assertEquals(sid, ok(call(get(SHIP + "/" + sid), lin)).path("shipment").path("id").asLong(),
                "没有供应商发货菜单，有采购订单菜单时可以打开自己订单的发货单详情页");
        JsonNode viewed = ok(call(get("/api/v1/purchase/orders/" + poId + "/shipments/" + sid), lin));
        assertEquals(sid, viewed.path("shipment").path("id").asLong(), "采购订单详情里可以查看自己的发货单");
        assertEquals("发货单不存在", fail(call(get("/api/v1/purchase/orders/" + (poId + 1) + "/shipments/" + sid), lin))
                .path("message").asText(), "只认这张订单下的发货单");
    }

    /** 单据化：发货单与采购入库单的详情、关联单据、备注、附件与操作日志（change warehouse-logistics-docs） */
    @Test
    void documents_shipmentAndReceipt_detailRemarkAttachmentsLogs() throws Exception {
        long sup = supplier("华控自动化", null);
        JsonNode po = orderedPo(sup, l("A-1", 2, "1000", "200"));
        long poId = po.path("id").asLong();
        long sid = ok(ship(poId, Map.of(item(po, 0), 2), lin)).path("shipment").path("id").asLong();

        JsonNode sd = ok(call(get(SHIP + "/" + sid), lin));
        assertEquals("PO", sd.path("related").get(0).path("type").asText(), "发货单关联采购订单");
        assertEquals(poId, sd.path("related").get(0).path("id").asLong());
        assertEquals(2, sd.path("shipment").path("items").get(0).path("orderQty").asInt(), "明细带订单数量");
        assertEquals("登记发货", sd.path("logs").get(0).path("action").asText());

        sd = ok(call(json(post(SHIP + "/" + sid + "/remark"), "{\"remark\":\"供应商说周五到\"}"), lin));
        assertEquals("供应商说周五到", sd.path("shipment").path("note").asText());
        long video = upload("SHIPMENT", "v.mp4", MP4, lin);
        sd = ok(call(json(post(SHIP + "/" + sid + "/attachments"), write(Map.of("ids", List.of(video)))), lin));
        assertEquals(1, sd.path("attachments").size());

        long grId = ok(accept(sid, List.of(new int[] {2, 1, 1}), keeper)).path("receipt").path("id").asLong();
        assertEquals("已入库的发货单不能上传附件", fail(call(json(post(SHIP + "/" + sid + "/attachments"),
                write(Map.of("ids", List.of(upload("SHIPMENT", "w.mp4", MP4, lin))))), lin)).path("message").asText());
        sd = ok(call(json(post(SHIP + "/" + sid + "/remark"), "{\"remark\":\"已到\"}"), lin));
        assertEquals("已到", sd.path("shipment").path("note").asText(), "已入库后备注仍可改");
        assertTrue(actions(sd).contains("验收入库"), "发货单日志记验收入库");
        assertTrue(types(sd).contains("GR"), "发货单关联采购入库单");

        JsonNode gr = ok(call(get(GR + "/" + grId), keeper));
        assertTrue(types(gr).containsAll(List.of("SD", "PO", "SHOOT")), "采购入库单关联发货单、采购订单与实拍任务");
        assertEquals("验收入库", gr.path("logs").get(0).path("action").asText());
        assertEquals(sid, ok(call(get(GR + "/" + grId), lin)).path("receipt").path("shipmentId").asLong(),
                "采购员从采购订单可以打开自己订单的采购入库单");
        gr = ok(call(json(post(GR + "/" + grId + "/remark"), "{\"remark\":\"外箱破损\"}"), keeper));
        assertEquals("外箱破损", gr.path("receipt").path("note").asText());
        long defect = upload("RECEIPT_DEFECT", "d.png", PNG, keeper);
        gr = ok(call(json(post(GR + "/" + grId + "/attachments?defect=true"), write(Map.of("ids", List.of(defect)))), keeper));
        assertEquals(1, gr.path("defectAttachments").size());
        assertTrue(actions(gr).containsAll(List.of("修改备注", "上传不良照片")));

        ok(call(json(post(GR + "/" + grId + "/reverse"), "{\"reason\":\"数量录错\"}"), keeper));
        assertEquals("采购入库单已冲销", fail(call(json(post(GR + "/" + grId + "/remark"), "{\"remark\":\"x\"}"), keeper))
                .path("message").asText(), "冲销后只读");
        assertTrue(actions(ok(call(get(SHIP + "/" + sid), lin))).contains("入库单冲销"));
        assertLinesLinked("supplier_shipment_item", "purchase_receipt_item");
    }

    private static List<String> actions(JsonNode doc) {
        List<String> out = new ArrayList<>();
        doc.path("logs").forEach(x -> out.add(x.path("action").asText()));
        return out;
    }

    private static List<String> types(JsonNode doc) {
        List<String> out = new ArrayList<>();
        doc.path("related").forEach(x -> out.add(x.path("type").asText()));
        return out;
    }

    // ---------------------------------------------------------------- 验收入库

    @Test
    void accept_allQualified_progressReceived_shootTask_onceOnly() throws Exception {
        long sup = supplier("华控自动化", null);
        JsonNode po = orderedPo(sup, l("A-1", 2, "1000", "200"));
        long poId = po.path("id").asLong();
        long soId = soOf(po);
        assertEquals("已下单", order(soId).path("items").get(0).path("progressName").asText());
        long sid = ok(ship(poId, Map.of(item(po, 0), 2), lin)).path("shipment").path("id").asLong();

        assertEquals(403, perform(get(GR + "/orders"), lin).getStatus(), "采购员没有验收入库权限");
        assertEquals("A-1：合格数量不能多于实收", fail(accept(sid, List.of(new int[] {2, 3, 0}), keeper)).path("message").asText());
        JsonNode gr = ok(accept(sid, List.of(new int[] {2, 2, 0}), keeper));
        assertEquals("GR" + today() + "001", gr.path("receipt").path("grNo").asText());
        assertEquals(0, gr.path("discrepancies").size(), "全部合格没有差异");
        assertTrue(gr.path("reversible").asBoolean());
        assertEquals("这张发货单已经验收入库了", fail(accept(sid, List.of(new int[] {2, 2, 0}), keeper)).path("message").asText());
        assertEquals("已入库的发货单不能作废，有问题请在到货差异里处理",
                fail(call(json(post(SHIP + "/" + sid + "/void"), "{\"reason\":\"x\"}"), lin)).path("message").asText());

        JsonNode o = order(soId);
        assertEquals("已入库", o.path("items").get(0).path("progressName").asText(), "合格数到齐自动变为已入库");
        assertEquals(2, o.path("items").get(0).path("purchaseReceivedQty").asInt());
        JsonNode p = po(poId, lin);
        assertEquals(2, p.path("items").get(0).path("receivedQty").asInt());
        assertEquals("已入库", p.path("shipments").get(0).path("statusName").asText());
        assertEquals(1, p.path("receipts").size());

        JsonNode shoots = ok(call(json(post(SHOOT + "/page"), write(Map.of("status", 1))), keeper));
        assertEquals(1, shoots.path("total").asInt(), "合格入库的型号生成实拍任务");
        assertEquals("A-1", shoots.path("records").get(0).path("model").asText());
        assertEquals(o.path("soNo").asText(), shoots.path("records").get(0).path("soNo").asText());

        // 手动推进：「已入库」及之后到「已出运」都由系统推进
        long itemId = o.path("items").get(0).path("id").asLong();
        assertEquals("「待采购」「已下单」「已入库」「已交货代」「已出运」由采购、入库、出库与出运自动推进，不能手动选择",
                fail(call(json(post(SO + "/" + soId + "/progress"), write(Map.of("itemIds", List.of(itemId), "progressCode", "RECEIVED"))), admin))
                        .path("message").asText());
        assertEquals("已入库", order(soId).path("items").get(0).path("progressName").asText());

        // 已入库的列表：四个审计列与合格数
        JsonNode list = ok(call(json(post(GR + "/page"), "{}"), keeper));
        assertEquals(1, list.path("total").asInt());
        assertEquals(2, list.path("records").get(0).path("qualifiedQty").asInt());
        assertEquals("陈晨", list.path("records").get(0).path("receivedByName").asText());
        assertTrue(list.path("records").get(0).has("updateBy"));
    }

    @Test
    void partialReceipt_keepsOrdered_manualAdvanceBlockedUntilReceived() throws Exception {
        long sup = supplier("华控自动化", null);
        JsonNode po = orderedPo(sup, l("A-1", 5, "1000", "200"));
        long soId = soOf(po);
        long sid = ok(ship(po.path("id").asLong(), Map.of(item(po, 0), 3), lin)).path("shipment").path("id").asLong();
        ok(accept(sid, List.of(new int[] {3, 3, 0}), keeper));
        JsonNode o = order(soId);
        assertEquals("已下单", o.path("items").get(0).path("progressName").asText(), "部分入库进度不变");
        assertEquals(3, o.path("items").get(0).path("purchaseReceivedQty").asInt());
        long itemId = o.path("items").get(0).path("id").asLong();
        assertEquals("「待采购」「已下单」「已入库」「已交货代」「已出运」由采购、入库、出库与出运自动推进，不能手动选择",
                fail(call(json(post(SO + "/" + soId + "/progress"), write(Map.of("itemIds", List.of(itemId), "progressCode", "TO_FORWARDER"))), admin))
                        .path("message").asText(), "交货代由出库推进，不能手动跳过");
    }

    @Test
    void directReceive_createsWarehouseShipment_overflowIsOver() throws Exception {
        long sup = supplier("华控自动化", null);
        JsonNode po = orderedPo(sup, l("A-1", 2, "1000", "200"));
        long poId = po.path("id").asLong();
        JsonNode found = ok(call(get(GR + "/orders").param("keyword", "A-1"), keeper));
        assertEquals(1, found.size());
        assertEquals(2, found.get(0).path("lines").get(0).path("unshippedQty").asInt());
        JsonNode gr = ok(call(json(post(GR + "/direct"), write(Map.of("poId", poId, "receivedDate", LocalDate.now().toString(),
                "items", List.of(Map.of("poItemId", item(po, 0), "receivedQty", 3, "qualifiedQty", 3, "defectiveQty", 0))))), keeper));
        assertEquals(1, gr.path("discrepancies").size());
        assertEquals("多发", gr.path("discrepancies").get(0).path("typeName").asText());
        assertEquals(1, gr.path("discrepancies").get(0).path("quantity").asInt(), "超出未发数量的部分计为多发");
        JsonNode p = po(poId, lin);
        assertEquals("仓库补登", p.path("shipments").get(0).path("sourceName").asText());
        assertEquals(2, p.path("shipments").get(0).path("totalQuantity").asInt(), "发货数量不超过未发数量");
        assertEquals(2, p.path("items").get(0).path("receivedQty").asInt(), "多发不计入合格数");
        assertEquals("已入库", order(soOf(po)).path("items").get(0).path("progressName").asText());
    }

    // ---------------------------------------------------------------- 到货差异

    @Test
    void discrepancy_shortAndDefective_noResend_discount_reopen() throws Exception {
        long sup = supplier("华控自动化", null);
        JsonNode po = orderedPo(sup, l("A-1", 60, "1000", "200"));
        long poId = po.path("id").asLong();
        long soId = soOf(po);
        long sid = ok(ship(poId, Map.of(item(po, 0), 60), lin)).path("shipment").path("id").asLong();
        JsonNode gr = ok(accept(sid, List.of(new int[] {58, 56, 2}), keeper));
        assertEquals(2, gr.path("discrepancies").size(), "一行同时少发和不良");
        assertEquals(2, ok(call(get(DIFF + "/counts"), lin)).path("pending").asInt());
        JsonNode list = diffs(lin, Map.of("status", 1));
        assertEquals(2, list.path("total").asInt(), "采购员看自己的待办");
        assertEquals("林熙", list.path("records").get(0).path("purchaserName").asText());
        long shortId = gr.path("discrepancies").get(0).path("id").asLong();
        long badId = gr.path("discrepancies").get(1).path("id").asLong();
        assertEquals("少发", gr.path("discrepancies").get(0).path("typeName").asText());

        assertEquals("少发不能选择「折价接收」", fail(handle(shortId, Map.of("resolution", 5))).path("message").asText());
        // 少发不补：订购数量 60 → 58，2 个回到需求
        JsonNode h = ok(handle(shortId, Map.of("resolution", 2, "note", "供应商缺货")));
        assertEquals("已处理", h.path("statusName").asText());
        assertEquals("不补了", h.path("resolutionName").asText());
        JsonNode p = po(poId, lin);
        assertEquals(58, p.path("items").get(0).path("quantity").asInt());
        money("46400.00", p.path("totalAmount"));
        long req = p.path("items").get(0).path("requirementId").asLong();
        JsonNode reqs = ok(call(json(post(REQ + "/page"), write(Map.of("view", "all"))), admin));
        JsonNode r = null;
        for (JsonNode x : reqs.path("records")) {
            if (x.path("id").asLong() == req) {
                r = x;
            }
        }
        assertEquals(2, r.path("availableQty").asInt(), "需求可下单数量增加 2");
        assertEquals("待采购", order(soId).path("items").get(0).path("progressName").asText(), "订单型号回到待采购");
        assertEquals("差异已处理，需要更正请先重新打开", fail(handle(shortId, Map.of("resolution", 1))).path("message").asText());

        // 不良折价接收：合格数 56 + 2；没下齐时仍为待采购
        assertEquals("请填写折价金额", fail(handle(badId, Map.of("resolution", 5))).path("message").asText());
        JsonNode bad = ok(handle(badId, Map.of("resolution", 5, "discountAmount", "100")));
        money("100.00", bad.path("discountAmount"));
        assertEquals(58, po(poId, lin).path("items").get(0).path("receivedQty").asInt());

        // 采购入库单差异已处理，不能冲销
        long grId = gr.path("receipt").path("id").asLong();
        assertFalse(ok(call(get(GR + "/" + grId), keeper)).path("reversible").asBoolean());
        assertEquals("到货差异已经处理，不能冲销；请先让采购员重新打开差异",
                fail(call(json(post(GR + "/" + grId + "/reverse"), "{\"reason\":\"录错\"}"), keeper)).path("message").asText());

        // 重新打开「不补了」：数量回到 60；需求的 2 个还没被别的采购订单用掉
        JsonNode reopened = ok(call(post(DIFF + "/" + shortId + "/reopen"), lin));
        assertEquals("待处理", reopened.path("statusName").asText());
        assertEquals(60, po(poId, lin).path("items").get(0).path("quantity").asInt());
        assertEquals("已下单", order(soId).path("items").get(0).path("progressName").asText(), "合格 56 + 折价 2 = 58，少发的 2 个还没到");
        // 等补发：少发的 2 个计为未发
        ok(handle(shortId, Map.of("resolution", 1)));
        assertEquals(2, po(poId, lin).path("items").get(0).path("unshippedQty").asInt());
    }

    @Test
    void discrepancy_returnExchange_countsAsUnshipped_reopenBlockedAfterResend() throws Exception {
        long sup = supplier("华控自动化", null);
        JsonNode po = orderedPo(sup, l("A-1", 10, "1000", "200"));
        long poId = po.path("id").asLong();
        long sid = ok(ship(poId, Map.of(item(po, 0), 10), lin)).path("shipment").path("id").asLong();
        JsonNode gr = ok(accept(sid, List.of(new int[] {10, 8, 2}), keeper));
        long badId = gr.path("discrepancies").get(0).path("id").asLong();
        JsonNode h = ok(handle(badId, Map.of("resolution", 3)));
        assertTrue(h.path("purchaseReturnNo").asText().startsWith("PR"), "退货换货生成采购退货单：" + h);
        assertEquals(2, po(poId, lin).path("items").get(0).path("unshippedQty").asInt(), "退货换货的不良数量计为未发");
        ok(ship(poId, Map.of(item(po, 0), 2), lin));
        assertEquals("补发已经登记，不能重新打开", fail(call(post(DIFF + "/" + badId + "/reopen"), lin)).path("message").asText());
    }

    // ---------------------------------------------------------------- 多发暂存（openspec inventory-foundation：留在可用库存）

    @Test
    void over_hold_staysAvailable_noStockHold_reopen() throws Exception {
        long sup = supplier("华控自动化", null);
        JsonNode po = orderedPo(sup, l("A-1", 2, "1000", "200"));
        long sid = ok(ship(po.path("id").asLong(), Map.of(item(po, 0), 2), lin)).path("shipment").path("id").asLong();
        JsonNode gr = ok(accept(sid, List.of(new int[] {5, 5, 0}), keeper));
        long overId = gr.path("discrepancies").get(0).path("id").asLong();
        assertEquals("多发不能选择「等补发」", fail(handle(overId, Map.of("resolution", 1))).path("message").asText());
        ok(handle(overId, Map.of("resolution", 7, "freeOfCharge", true)));
        assertEquals(0, jdbc.queryForObject("select count(*) from stock_hold where tenant_id = 0", Integer.class), "不再生成闲置库存");
        long product = jdbc.queryForObject("select product_id from purchase_order_item where id = ?", Long.class, item(po, 0));
        assertEquals("5/2", jdbc.queryForObject("select concat(sum(on_hand), '/', sum(reserved)) from inv_balance where tenant_id = 0"
                + " and product_id = ?", String.class, product), "多发 3 个留在可用库存，订单预占 2");
        ok(call(post(DIFF + "/" + overId + "/reopen"), lin));
    }

    // ---------------------------------------------------------------- 冲销

    @Test
    void reverse_backToInTransit_voidsDiffAndShoot_progressBack() throws Exception {
        long sup = supplier("华控自动化", null);
        JsonNode po = orderedPo(sup, l("A-1", 2, "1000", "200"));
        long sid = ok(ship(po.path("id").asLong(), Map.of(item(po, 0), 2), lin)).path("shipment").path("id").asLong();
        long grId = ok(accept(sid, List.of(new int[] {2, 1, 1}), keeper)).path("receipt").path("id").asLong();
        JsonNode r = ok(call(json(post(GR + "/" + grId + "/reverse"), "{\"reason\":\"数量录错\"}"), keeper));
        assertEquals("已冲销", r.path("receipt").path("statusName").asText());
        assertEquals("在途", po(po.path("id").asLong(), lin).path("shipments").get(0).path("statusName").asText());
        assertEquals(0, diffs(lin, Map.of()).path("total").asInt(), "差异作废");
        assertEquals(0, ok(call(json(post(SHOOT + "/page"), "{}"), keeper)).path("total").asInt(), "实拍任务作废");
        assertEquals("已下单", order(soOf(po)).path("items").get(0).path("progressName").asText());
        // 回到在途后可以重新验收
        ok(accept(sid, List.of(new int[] {2, 2, 0}), keeper));
        assertEquals("已入库", order(soOf(po)).path("items").get(0).path("progressName").asText());
    }

    // ---------------------------------------------------------------- 实拍任务（营销拍摄）与素材库

    /** 营销拍摄：只收图片、带任务上传按型号归档、6 张完成、删到不足回到待拍摄、已有营销图的型号再入库不再生成、开始后不能冲销 */
    @Test
    void shoot_marketingPhotos_complete_deleteBack_noRegenerate() throws Exception {
        long sup = supplier("华控自动化", null);
        JsonNode po = orderedPo(sup, l("A-1", 4, "1000", "200"));
        long poId = po.path("id").asLong();
        long s1 = ok(ship(poId, Map.of(item(po, 0), 2), lin)).path("shipment").path("id").asLong();
        ok(accept(s1, List.of(new int[] {2, 2, 0}), keeper));
        long task = ok(call(json(post(SHOOT + "/page"), "{}"), keeper)).path("records").get(0).path("id").asLong();

        long video = upload("SHOOT", "a.mp4", MP4, keeper);
        assertEquals("营销图请上传图片", fail(call(json(post(SHOOT + "/" + task + "/media"),
                write(Map.of("attachmentId", video))), keeper)).path("message").asText());

        JsonNode t = null;
        for (int i = 0; i < 6; i++) {
            long img = ok(call(multipart(FILE).file(new MockMultipartFile("file", "p" + i + ".png", "image/png", PNG))
                    .param("ownerType", "SHOOT").param("ownerId", String.valueOf(task)), keeper)).path("id").asLong();
            if (i == 0) {
                assertTrue(jdbc.queryForObject("select file_key from biz_attachment where id = ?", String.class, img)
                        .matches("tenant/\\d+/media/[a-z0-9-]+/a-1/[0-9a-f]{32}\\.png"), "营销图按品牌与型号归档");
            }
            t = ok(call(json(post(SHOOT + "/" + task + "/media"), write(Map.of("attachmentId", img))), keeper));
            assertEquals(i < 5 ? "待拍摄" : "已完成", t.path("task").path("statusName").asText(), "拍够 6 张才完成");
        }
        assertEquals("陈晨", t.path("task").path("shooterName").asText());
        assertEquals(6, t.path("task").path("needPhotos").asInt());
        assertEquals(6, marketing("a-1"), "营销图进素材库「营销实拍」");
        long photo = t.path("media").get(2).path("id").asLong();
        JsonNode back = ok(call(delete(SHOOT + "/" + task + "/media/" + photo), keeper));
        assertEquals("待拍摄", back.path("task").path("statusName").asText(), "删到不足回到待拍摄");
        assertEquals(5, back.path("task").path("photoCount").asInt());
        assertEquals(5, marketing("a-1"), "删除的图移出素材库");
        ok(call(json(post(SHOOT + "/" + task + "/media"), write(Map.of("attachmentId", upload("SHOOT", "p6.png", PNG, keeper)))), keeper));

        // 没有实拍任务菜单的拿不到营销图链接
        long anyPhoto = ok(call(get(SHOOT + "/" + task), keeper)).path("media").get(0).path("attachmentId").asLong();
        assertEquals(403, perform(get(FILE + "/" + anyPhoto + "/url"), lin).getStatus(), "没有实拍任务菜单的人不能看");

        // 同型号再入库：已有营销图，不再生成任务
        long s2 = ok(ship(poId, Map.of(item(po, 0), 2), lin)).path("shipment").path("id").asLong();
        ok(accept(s2, List.of(new int[] {2, 2, 0}), keeper));
        assertEquals(1, ok(call(json(post(SHOOT + "/page"), "{}"), keeper)).path("total").asInt(), "已有营销图的型号不再生成");
        assertEquals("只有待拍摄的任务可以跳过",
                fail(call(json(post(SHOOT + "/" + task + "/skip"), "{\"reason\":\"重复入库\"}"), keeper)).path("message").asText());

        // 实拍任务开始后，生成它的采购入库单不能冲销
        long gr1 = jdbc.queryForObject("select receipt_id from shoot_task where id = ?", Long.class, task);
        assertEquals("实拍任务已经开始，不能冲销",
                fail(call(json(post(GR + "/" + gr1 + "/reverse"), "{\"reason\":\"x\"}"), keeper)).path("message").asText());
    }

    /** 两批到货、任务没完成：只有一条待拍摄；跳过后再到货重新生成 */
    @Test
    void shoot_oneTaskPerModel_skipThenRegenerate() throws Exception {
        long sup = supplier("华控自动化", null);
        JsonNode po = orderedPo(sup, l("A-1", 6, "1000", "200"));
        long poId = po.path("id").asLong();
        for (int n = 0; n < 2; n++) {
            long sid = ok(ship(poId, Map.of(item(po, 0), 2), lin)).path("shipment").path("id").asLong();
            ok(accept(sid, List.of(new int[] {2, 2, 0}), keeper));
        }
        JsonNode pending = ok(call(json(post(SHOOT + "/page"), write(Map.of("status", 1))), keeper));
        assertEquals(1, pending.path("total").asInt(), "两批到货只生成一条");
        long task = pending.path("records").get(0).path("id").asLong();
        JsonNode skipped = ok(call(json(post(SHOOT + "/" + task + "/skip"), "{\"reason\":\"货已发走\"}"), keeper));
        assertEquals("已跳过", skipped.path("task").path("statusName").asText());
        assertEquals("货已发走", skipped.path("task").path("skipReason").asText());

        long sid = ok(ship(poId, Map.of(item(po, 0), 2), lin)).path("shipment").path("id").asLong();
        ok(accept(sid, List.of(new int[] {2, 2, 0}), keeper));
        assertEquals(1, ok(call(json(post(SHOOT + "/page"), write(Map.of("status", 1))), keeper)).path("total").asInt(),
                "跳过后再到货重新生成");
    }

    @Test
    void shoot_concurrentPhotos_stillCompletes() throws Exception {
        long sup = supplier("华控自动化", null);
        JsonNode po = orderedPo(sup, l("A-1", 1, "1000", "200"));
        long sid = ok(ship(po.path("id").asLong(), Map.of(item(po, 0), 1), lin)).path("shipment").path("id").asLong();
        ok(accept(sid, List.of(new int[] {1, 1, 0}), keeper));
        long task = ok(call(json(post(SHOOT + "/page"), "{}"), keeper)).path("records").get(0).path("id").asLong();
        List<Long> imgs = new ArrayList<>();
        for (int i = 0; i < 6; i++) {
            imgs.add(upload("SHOOT", "p" + i + ".png", PNG, keeper));
        }
        // 6 张图同时挂上：拿到行锁后要看到别人已提交的图片
        java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(6);
        try {
            List<java.util.concurrent.Future<JsonNode>> all = new ArrayList<>();
            for (Long img : imgs) {
                all.add(pool.submit(() -> call(json(post(SHOOT + "/" + task + "/media"), write(Map.of("attachmentId", img))), keeper)));
            }
            for (java.util.concurrent.Future<JsonNode> f : all) {
                ok(f.get());
            }
        } finally {
            pool.shutdown();
        }
        assertEquals("已完成", ok(call(get(SHOOT + "/" + task), keeper)).path("task").path("statusName").asText());
    }

    /** 供方发货的标注、验收照片与不良品照片进素材库；作废发货单、冲销入库单后移出 */
    @Test
    void media_shipmentTags_receiptDefect_voidAndReverseRetire() throws Exception {
        long sup = supplier("华控自动化", null);
        JsonNode po = orderedPo(sup, l("A-1", 4, "1000", "200"), l("C-1", 4, "500", "100"));
        long poId = po.path("id").asLong();
        long att = upload("SHIPMENT", "发货.png", PNG, lin);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("poId", poId);
        body.put("shipDate", LocalDate.now().toString());
        body.put("items", List.of(Map.of("poItemId", item(po, 0), "quantity", 2), Map.of("poItemId", item(po, 1), "quantity", 2)));
        body.put("attachmentIds", List.of(att));
        String brand = jdbc.queryForObject("select brand from purchase_order_item where id = ?", String.class, item(po, 0));
        body.put("attachmentModels", List.of(Map.of("attachmentId", att, "models", List.of(Map.of("brand", brand, "model", "X-9")))));
        assertEquals("只能标注本单据里的型号", fail(call(json(post(SHIP), write(body)), lin)).path("message").asText());
        body.put("attachmentModels", List.of(Map.of("attachmentId", att, "models", List.of(Map.of("brand", brand, "model", "A-1")))));
        JsonNode s = ok(call(json(post(SHIP), write(body)), lin));
        long sid = s.path("shipment").path("id").asLong();
        assertEquals("A-1", s.path("attachments").get(0).path("models").get(0).path("model").asText());
        assertEquals(List.of("6:0:a-1"), items(att), "只标了 A-1：供方发货，默认仅内部");

        // 验收：验货照片默认标两个型号；没有不良时不能传不良品照片
        long photo = upload("RECEIPT", "验货.png", PNG, keeper);
        long defect = upload("RECEIPT_DEFECT", "不良.png", PNG, keeper);
        JsonNode shipView = ok(call(get(GR + "/shipments/" + sid), keeper));
        Map<String, Object> acc = new LinkedHashMap<>();
        acc.put("shipmentId", sid);
        acc.put("receivedDate", LocalDate.now().toString());
        acc.put("items", List.of(
                Map.of("shipmentItemId", shipView.path("shipment").path("items").get(0).path("id").asLong(), "receivedQty", 2, "qualifiedQty", 2),
                Map.of("shipmentItemId", shipView.path("shipment").path("items").get(1).path("id").asLong(), "receivedQty", 2, "qualifiedQty", 2)));
        acc.put("attachmentIds", List.of(photo));
        acc.put("defectAttachmentIds", List.of(defect));
        assertEquals("没有不良品，不能上传不良品照片", fail(call(json(post(GR), write(acc)), keeper)).path("message").asText());
        acc.put("items", List.of(
                Map.of("shipmentItemId", shipView.path("shipment").path("items").get(0).path("id").asLong(), "receivedQty", 2, "qualifiedQty", 1),
                Map.of("shipmentItemId", shipView.path("shipment").path("items").get(1).path("id").asLong(), "receivedQty", 2, "qualifiedQty", 2)));
        JsonNode gr = ok(call(json(post(GR), write(acc)), keeper));
        assertEquals(List.of("7:1:a-1", "7:1:c-1"), items(photo), "验货记录默认标单据的全部型号，可发客户");
        assertEquals(List.of("8:0:a-1", "8:0:c-1"), items(defect), "不良品照片是到货异常，仅内部");
        assertEquals(1, gr.path("defectAttachments").size());

        // 冲销入库单：验货记录与到货异常移出素材库（营销拍摄还没开始，可以冲销）
        ok(call(json(post(GR + "/" + gr.path("receipt").path("id").asLong() + "/reverse"), "{\"reason\":\"录错\"}"), keeper));
        assertEquals(List.of(), items(photo));
        assertEquals(List.of(), items(defect));

        // 修改发货单、把标注改成两个型号：A-1 上运营改过的「可发客户」保留，新增的 C-1 用默认值
        jdbc.update("update media_item set can_send = 1, flag_by = 1 where source_table = 'biz_attachment' and source_id = ?", att);
        body.put("attachmentModels", List.of(Map.of("attachmentId", att, "models",
                List.of(Map.of("brand", brand, "model", "A-1"), Map.of("brand", brand, "model", "C-1")))));
        ok(call(json(put(SHIP + "/" + sid), write(body)), lin));
        assertEquals(List.of("6:1:a-1", "6:0:c-1"), items(att), "已有标记保留");
        // 不提交标注时沿用已有标注
        body.remove("attachmentModels");
        ok(call(json(put(SHIP + "/" + sid), write(body)), lin));
        assertEquals(List.of("6:1:a-1", "6:0:c-1"), items(att), "沿用已有标注");

        // 作废在途发货单：供方发货移出素材库
        ok(call(json(post(SHIP + "/" + sid + "/void"), "{\"reason\":\"供应商撤回\"}"), lin));
        assertEquals(List.of(), items(att));
    }

    /** 验收照片上限（openspec feedback-1223）：型号数 × 6，至少 20；验收、补传同一口径，不良品照片仍为 20 */
    @Test
    void receiptPhotoLimit_followsModelCount() throws Exception {
        long sup = supplier("华控自动化", null);
        // 5 行 4 个型号：同品牌同型号的两行只算一个
        JsonNode po = orderedPo(sup, l("L-1", 2, "1000", "200"), l("L-2", 2, "1000", "200"), l("L-3", 2, "1000", "200"),
                l("L-4", 2, "1000", "200"), l("L-1", 2, "1000", "200"));
        Map<Long, Integer> qty = new LinkedHashMap<>();
        for (int i = 0; i < 5; i++) {
            qty.put(item(po, i), 2);
        }
        long sid = ok(ship(po.path("id").asLong(), qty, lin)).path("shipment").path("id").asLong();
        JsonNode items = ok(call(get(GR + "/shipments/" + sid), keeper)).path("shipment").path("items");
        Map<String, Object> acc = new LinkedHashMap<>();
        acc.put("shipmentId", sid);
        acc.put("receivedDate", LocalDate.now().toString());
        List<Map<String, Object>> rows = new java.util.ArrayList<>();
        items.forEach(x -> rows.add(Map.of("shipmentItemId", x.path("id").asLong(), "receivedQty", 2, "qualifiedQty", 1)));
        acc.put("items", rows);
        acc.put("attachmentIds", photos("RECEIPT", 25));
        assertEquals("这张入库单最多 24 个照片和视频（型号数 × 6，至少 20）",
                fail(call(json(post(GR), write(acc)), keeper)).path("message").asText());
        acc.put("attachmentIds", photos("RECEIPT", 23));
        JsonNode gr = ok(call(json(post(GR), write(acc)), keeper));
        assertEquals(24, gr.path("attachmentLimit").asInt());
        long id = gr.path("receipt").path("id").asLong();
        assertEquals("这张入库单最多 24 个照片和视频（型号数 × 6，至少 20）",
                fail(call(json(post(GR + "/" + id + "/attachments"), write(Map.of("ids", photos("RECEIPT", 2)))), keeper))
                        .path("message").asText());
        assertEquals(24, ok(call(json(post(GR + "/" + id + "/attachments"), write(Map.of("ids", photos("RECEIPT", 1)))), keeper))
                .path("attachments").size());
        assertEquals("每张单据最多 20 个附件", fail(call(json(post(GR + "/" + id + "/attachments").param("defect", "true"),
                write(Map.of("ids", photos("RECEIPT_DEFECT", 21)))), keeper)).path("message").asText());
    }

    /** 直接写未挂靠的附件行，不逐个走上传 */
    private List<Long> photos(String ownerType, int n) throws Exception {
        long first = upload(ownerType, "照片.png", PNG, keeper);
        List<Long> ids = new java.util.ArrayList<>(List.of(first));
        for (int i = 1; i < n; i++) {
            jdbc.update("insert into biz_attachment (tenant_id, owner_type, owner_id, kind, storage, file_key, url, file_name, file_size,"
                    + " content_type, processing_status, uploaded_by) select tenant_id, owner_type, 0, kind, storage, file_key, url, file_name,"
                    + " file_size, content_type, processing_status, uploaded_by from biz_attachment where id = ?", first);
            ids.add(jdbc.queryForObject("select max(id) from biz_attachment", Long.class));
        }
        return ids;
    }

    /** 12-04 反馈第 1 条：实拍任务引用验货照片作营销图，共用文件、已加入的标出、不能重复加，删掉不影响原图 */
    @Test
    void shoot_reuseExistingPhotos() throws Exception {
        long sup = supplier("华控自动化", null);
        JsonNode po = orderedPo(sup, l("A-1", 2, "1000", "200"));
        long sid = ok(ship(po.path("id").asLong(), Map.of(item(po, 0), 2), lin)).path("shipment").path("id").asLong();
        long photo = upload("RECEIPT", "验货.png", PNG, keeper);
        long defect = upload("RECEIPT_DEFECT", "不良.png", PNG, keeper);
        JsonNode shipView = ok(call(get(GR + "/shipments/" + sid), keeper));
        Map<String, Object> acc = new LinkedHashMap<>();
        acc.put("shipmentId", sid);
        acc.put("receivedDate", LocalDate.now().toString());
        acc.put("items", List.of(Map.of("shipmentItemId", shipView.path("shipment").path("items").get(0).path("id").asLong(),
                "receivedQty", 2, "qualifiedQty", 1)));
        acc.put("attachmentIds", List.of(photo));
        acc.put("defectAttachmentIds", List.of(defect));
        ok(call(json(post(GR), write(acc)), keeper));
        long task = ok(call(json(post(SHOOT + "/page"), "{}"), keeper)).path("records").get(0).path("id").asLong();

        JsonNode list = ok(call(get(SHOOT + "/" + task + "/reusable"), keeper));
        assertEquals(1, list.size(), "只列验货记录，到货异常不用于营销");
        assertEquals("验货记录", list.get(0).path("categoryName").asText());
        assertFalse(list.get(0).path("added").asBoolean());
        long itemId = list.get(0).path("itemId").asLong();

        JsonNode t = ok(call(json(post(SHOOT + "/" + task + "/reuse"), write(Map.of("itemIds", List.of(itemId)))), keeper));
        assertEquals(1, t.path("task").path("photoCount").asInt());
        long copy = t.path("media").get(0).path("attachmentId").asLong();
        assertTrue(copy != photo, "新建一条实拍附件");
        assertEquals(jdbc.queryForObject("select file_key from biz_attachment where id = ?", String.class, photo),
                jdbc.queryForObject("select file_key from biz_attachment where id = ?", String.class, copy), "共用同一个文件");
        assertEquals(1, marketing("a-1"), "进素材库「营销实拍」");
        JsonNode again = ok(call(get(SHOOT + "/" + task + "/reusable"), keeper));
        assertEquals(1, again.size(), "加入后登记的营销实拍与原图是同一个文件，不重复列出");
        assertEquals("验货记录", again.get(0).path("categoryName").asText(), "留在原来的类别");
        assertTrue(again.get(0).path("added").asBoolean(), "已加入的标出");
        assertEquals(1, ok(call(json(post(SHOOT + "/" + task + "/reuse"), write(Map.of("itemIds", List.of(itemId)))), keeper))
                .path("task").path("photoCount").asInt(), "重复选不重复加");

        long otherDefect = jdbc.queryForObject("select id from media_item where source_table = 'biz_attachment' and source_id = ? limit 1",
                Long.class, defect);
        assertEquals("图片不存在或不能引用，请刷新后再选", fail(call(json(post(SHOOT + "/" + task + "/reuse"),
                write(Map.of("itemIds", List.of(otherDefect)))), keeper)).path("message").asText());

        ok(call(delete(SHOOT + "/" + task + "/media/" + t.path("media").get(0).path("id").asLong()), keeper));
        assertNull(jdbc.queryForObject("select deleted_at from biz_attachment where id = ?", java.time.LocalDateTime.class, photo),
                "删掉营销图不影响原来的验货照片");
        assertEquals(403, perform(get(SHOOT + "/" + task + "/reusable"), lin).getStatus(), "没有实拍任务编辑权限的不能选");
    }

    /** 营销实拍里某个型号的素材数 */
    private int marketing(String modelLower) {
        return jdbc.queryForObject("select count(*) from media_item where category = 9 and deleted_at is null and asset_key like ?",
                Integer.class, "% " + modelLower);
    }

    /** 某个附件在素材库里的「类别:可发客户:型号」（型号只取最后一段，便于断言） */
    private List<String> items(long attachmentId) {
        return jdbc.queryForList("select concat(category, ':', can_send, ':', substring_index(asset_key, ' ', -1)) from media_item "
                + "where source_table = 'biz_attachment' and source_id = ? and deleted_at is null order by asset_key", String.class, attachmentId);
    }

    // ---------------------------------------------------------------- 发货跟踪：预计发货日期、发货进度、预计到货、货物状态

    private static final String TRANSIT = "/api/v1/system/transit-times";

    @Test
    void expectedShipDate_requiredOnConfirm_editableAndLogged() throws Exception {
        long sup = supplier("华控自动化", null);
        long draft = draftPo(sup, l("A-1", 2, "1000", "200"));
        ok(savePo(draft, poBody(po(draft, admin), "800"), admin));
        String today = LocalDate.now().toString();
        assertEquals("请填写预计发货日期", fail(call(json(post(PO + "/" + draft + "/confirm"), write(Map.of("orderDate", today))), admin))
                .path("message").asText());
        assertEquals("预计发货日期不能早于下单日期", fail(call(json(post(PO + "/" + draft + "/confirm"),
                write(Map.of("orderDate", today, "expectedShipDate", LocalDate.now().minusDays(1).toString()))), admin)).path("message").asText());
        String d1 = LocalDate.now().plusDays(2).toString();
        JsonNode p = ok(call(json(post(PO + "/" + draft + "/confirm"), write(Map.of("orderDate", today, "expectedShipDate", d1))), admin));
        assertEquals(d1, p.path("expectedShipDate").asText());
        assertEquals("未发货", p.path("shipProgressName").asText());

        String d2 = LocalDate.now().plusDays(5).toString();
        Map<String, Object> body = poBody(p, null);
        body.put("expectedShipDate", d2);
        assertEquals(d2, ok(savePo(draft, body, admin)).path("expectedShipDate").asText());
        assertTrue(jdbc.queryForObject("select count(*) from purchase_order_log where po_id = ? and content like ?", Integer.class,
                draft, "%预计发货日期 " + d1 + " → " + d2 + "%") > 0, "供应商改期写日志");
        body.remove("expectedShipDate");
        assertEquals(d2, ok(savePo(draft, body, admin)).path("expectedShipDate").asText(), "已下单的不传表示不改");
    }

    @Test
    void shipProgress_filterStatsAndOverdue() throws Exception {
        long sup = supplier("华控自动化", null);
        JsonNode po = orderedPo(sup, l("A-1", 5, "1000", "200"));
        long poId = po.path("id").asLong();
        jdbc.update("update purchase_order set expected_ship_date = ? where id = ?", LocalDate.now().minusDays(2), poId);
        JsonNode list = ok(call(json(post(PO + "/page"), write(Map.of("shipProgress", "OVERDUE"))), lin));
        assertEquals(1, list.path("total").asInt(), "逾期未发");
        assertEquals(2, list.path("records").get(0).path("overdueDays").asInt());
        assertEquals("未发货", list.path("records").get(0).path("shipProgressName").asText());
        JsonNode stats = ok(call(get(PO + "/stats"), lin));
        assertEquals(1, stats.path("pendingShip").asInt());
        assertEquals(1, stats.path("overdueShip").asInt());
        assertEquals(1, ok(call(json(post(PO + "/page"), write(Map.of("shipProgress", "UNSHIPPED"))), lin)).path("total").asInt());

        ok(ship(poId, Map.of(item(po, 0), 2), lin));
        assertEquals(1, ok(call(json(post(PO + "/page"), write(Map.of("shipProgress", "PARTIAL"))), lin)).path("total").asInt());
        assertEquals(0, ok(call(json(post(PO + "/page"), write(Map.of("shipProgress", "UNSHIPPED"))), lin)).path("total").asInt());
        JsonNode partial = ok(call(json(post(PO + "/page"), "{}"), lin)).path("records").get(0);
        assertEquals("部分发货", partial.path("shipProgressName").asText());
        assertEquals(2, partial.path("shippedQty").asInt());
        assertEquals(5, partial.path("totalQty").asInt());

        long s2 = ok(ship(poId, Map.of(item(po, 0), 3), lin)).path("shipment").path("id").asLong();
        assertEquals(0, ok(call(json(post(PO + "/page"), write(Map.of("shipProgress", "OVERDUE"))), lin)).path("total").asInt(), "全部发出就不算逾期");
        assertEquals(0, ok(call(get(PO + "/stats"), lin)).path("pendingShip").asInt());
        JsonNode shipped = ok(call(json(post(PO + "/page"), write(Map.of("shipProgress", "SHIPPED"))), lin));
        assertEquals(1, shipped.path("total").asInt());
        assertTrue(shipped.path("records").get(0).hasNonNull("earliestArrival"), "在途最早预计到货");

        long s1 = jdbc.queryForObject("select min(id) from supplier_shipment where po_id = ?", Long.class, poId);
        ok(accept(s1, List.of(new int[] {2, 2, 0}), keeper));
        ok(accept(s2, List.of(new int[] {3, 3, 0}), keeper));
        assertEquals("已入库", po(poId, lin).path("shipProgressName").asText());
        assertEquals(1, ok(call(json(post(PO + "/page"), write(Map.of("shipProgress", "RECEIVED"))), lin)).path("total").asInt());
    }

    /** 「逾期未发」按预计发货日期排：表头排序白名单收 expectedShipDate（2026-12-09 用户决定 7，UI-139 第 8 批） */
    @Test
    void overdueShip_sortByExpectedShipDate() throws Exception {
        long sup = supplier("华控自动化", null);
        long late = orderedPo(sup, l("A-1", 5, "1000", "200")).path("id").asLong();
        long early = orderedPo(sup, l("B-1", 3, "1000", "200")).path("id").asLong();
        // 后建的那张预计发货更早：排序结果不是按 ID 或更新时间碰巧对上
        jdbc.update("update purchase_order set expected_ship_date = ? where id = ?", LocalDate.now().minusDays(2), late);
        jdbc.update("update purchase_order set expected_ship_date = ? where id = ?", LocalDate.now().minusDays(9), early);
        JsonNode asc = ok(call(json(post(PO + "/page"), write(Map.of("shipProgress", "OVERDUE", "sortField", "expectedShipDate",
                "sortOrder", "ascend"))), lin));
        assertEquals(2, asc.path("total").asInt());
        assertEquals(early, asc.path("records").get(0).path("id").asLong(), "从早到晚");
        assertEquals(late, asc.path("records").get(1).path("id").asLong());
        JsonNode desc = ok(call(json(post(PO + "/page"), write(Map.of("shipProgress", "OVERDUE", "sortField", "expectedShipDate",
                "sortOrder", "descend"))), lin));
        assertEquals(late, desc.path("records").get(0).path("id").asLong(), "倒序");
    }

    @Test
    void arrivalEstimate_rulesDefaultsAndOverdue() throws Exception {
        long sup = supplier("华控自动化", null);
        jdbc.update("update supplier set region = '上海市/上海市/松江区' where id = ?", sup);
        JsonNode po = orderedPo(sup, l("A-1", 4, "1000", "200"));
        long poId = po.path("id").asLong();
        String d = "2026-10-10";
        JsonNode e = ok(call(get(SHIP + "/estimate").param("poId", String.valueOf(poId)).param("carrier", "顺丰").param("shipDate", d), lin));
        assertEquals("2026-10-12", e.path("date").asText());
        assertEquals("顺丰默认 2 天（上海没有单独规则）", e.path("basis").asText(), "初始规则只有顺丰默认、福建与偏远省份");

        String admin2 = admin;
        ok(call(json(post(TRANSIT), write(Map.of("carrier", "顺丰", "originProvince", "上海市", "days", 1))), admin2));
        assertEquals("顺丰 · 上海 已有规则", fail(call(json(post(TRANSIT), write(Map.of("carrier", "顺丰", "originProvince", "上海", "days", 2))), admin2))
                .path("message").asText());
        e = ok(call(get(SHIP + "/estimate").param("poId", String.valueOf(poId)).param("carrier", "顺丰").param("shipDate", d), lin));
        assertEquals("2026-10-11", e.path("date").asText());
        assertEquals("顺丰 · 上海 → 福州 1 天", e.path("basis").asText());
        e = ok(call(get(SHIP + "/estimate").param("poId", String.valueOf(poId)).param("carrier", "某某快运").param("shipDate", d), lin));
        assertEquals("某某快运没有时效规则，按默认 3 天", e.path("basis").asText());
        assertEquals(403, perform(get(TRANSIT), lin).getStatus(), "采购员不能维护快递时效");

        // 不填预计到货时按规则补上；填了不能早于发货日期
        Map<String, Object> body = new HashMap<>();
        body.put("poId", poId);
        body.put("carrier", "顺丰");
        body.put("shipDate", LocalDate.now().toString());
        body.put("items", List.of(Map.of("poItemId", item(po, 0), "quantity", 1)));
        JsonNode s = ok(call(json(post(SHIP), write(body)), lin));
        assertEquals(LocalDate.now().plusDays(1).toString(), s.path("shipment").path("expectedArrivalDate").asText());
        body.put("expectedArrivalDate", LocalDate.now().minusDays(1).toString());
        assertEquals("预计到货日期不能早于发货日期", fail(call(json(post(SHIP), write(body)), lin)).path("message").asText());

        // 在途且过了预计到货：超时未到
        jdbc.update("update supplier_shipment set expected_arrival_date = ? where id = ?", LocalDate.now().minusDays(1),
                s.path("shipment").path("id").asLong());
        assertTrue(ok(call(json(post(SHIP + "/page"), "{}"), lin)).path("records").get(0).path("arrivalOverdue").asBoolean());
        assertTrue(ok(call(json(post(GR + "/pending"), "{}"), keeper)).path("records").get(0).path("arrivalOverdue").asBoolean());

        // 默认运输天数（平台模板，测试后恢复）
        try {
            ok(call(json(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(TRANSIT + "/default-days"), "{\"days\":5}"), admin2));
            e = ok(call(get(SHIP + "/estimate").param("poId", String.valueOf(poId)).param("shipDate", d), lin));
            assertEquals("没填快递公司，按默认 5 天", e.path("basis").asText());
            assertEquals("2026-10-15", e.path("date").asText());
        } finally {
            jdbc.update("update sys_config set config_value = '3' where tenant_id = 0 and config_key = 'purchase.transit.default-days'");
        }
    }

    @Test
    void salesOrderGoods_listAndDetail() throws Exception {
        long sup = supplier("华控自动化", null);
        JsonNode po = orderedPo(sup, l("A-1", 10, "1000", "200"));
        long soId = soOf(po);
        long sid = ok(ship(po.path("id").asLong(), Map.of(item(po, 0), 3), lin)).path("shipment").path("id").asLong();
        JsonNode it = order(soId).path("items").get(0);
        assertEquals(3, it.path("goodsInTransit").asInt());
        assertEquals(7, it.path("goodsPendingShip").asInt());
        assertEquals(0, it.path("goodsReceived").asInt());
        assertEquals(0, it.path("goodsPendingPurchase").asInt());
        assertEquals(1, it.path("transits").size());
        assertTrue(it.path("transits").get(0).hasNonNull("expectedArrivalDate"));
        assertTrue(it.path("purchaseOrders").get(0).hasNonNull("expectedShipDate"));

        ok(accept(sid, List.of(new int[] {3, 2, 1}), keeper));
        JsonNode row = null;
        for (JsonNode r : ok(call(json(post(SO + "/page"), "{}"), admin)).path("records")) {
            if (r.path("id").asLong() == soId) {
                row = r;
            }
        }
        JsonNode g = row.path("goods");
        assertEquals(2, g.path("received").asInt(), "不良的 1 个不算入库");
        assertEquals(0, g.path("inTransit").asInt());
        assertEquals(7, g.path("pendingShip").asInt());
        assertEquals(10, g.path("total").asInt());
        assertEquals("已下单", row.path("progressName").asText(), "订单状态口径不变");
        assertTrue(row.has("updateBy"), "列表审计列");
    }

    /** BUS-017：在途超过一页（101 张）时，工作台在途与超期按全部统计；唯一超期的那张按列表排序在最后一页 */
    @Test
    void workbenchTransitCounts_coverAllPages() {
        for (int i = 0; i < 100; i++) {
            jdbc.update("insert into supplier_shipment (tenant_id, sd_no, po_id, status, ship_date, expected_arrival_date, update_time) "
                    + "values (0, ?, 0, 1, curdate(), curdate() + interval 3 day, now())", "SDIT17" + i);
        }
        jdbc.update("insert into supplier_shipment (tenant_id, sd_no, po_id, status, ship_date, expected_arrival_date, update_time) "
                + "values (0, 'SDIT17LATE', 0, 1, curdate() - interval 9 day, curdate() - interval 2 day, now() - interval 1 day)");
        loginAsAdmin("it_transit_admin");
        com.zhul.erp.framework.tenant.TenantContext.setTenantId(0);
        com.zhul.erp.modules.warehouse.service.ShipmentService.TransitCounts c = shipmentService.countScopedInTransit();
        assertEquals(101L, c.inTransit());
        assertEquals(1L, c.overdue());
        // 旧实现取列表第一页记录计数：列表每页最多 100 条，会漏掉第 101 张（也就是唯一超期的那张）
        com.zhul.erp.modules.warehouse.dto.ShipmentPageQuery q = new com.zhul.erp.modules.warehouse.dto.ShipmentPageQuery();
        q.setPage(1);
        q.setPageSize(1000);
        q.setStatus(1);
        com.zhul.erp.common.result.PageResult<com.zhul.erp.modules.warehouse.dto.ShipmentListVO> first = shipmentService.page(q, true, false);
        assertEquals(100, first.getRecords().size());
        assertTrue(first.getRecords().stream().noneMatch(x -> Boolean.TRUE.equals(x.getArrivalOverdue())));
    }
}
