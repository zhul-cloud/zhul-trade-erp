package com.zhul.erp.modules.logistics;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.modules.sales.SalesContractSupport;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.mock.web.MockHttpServletResponse;

import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static com.zhul.erp.support.TestDates.today;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.doAnswer;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * spec warehouse/outbound、logistics/shipment、logistics/shipping-documents、logistics/freight-allocation、
 * logistics/forwarder-statement 与 sales/sales-order「订单进度」的出库、出运联动。
 */
class OutboundShippingContractTest extends SalesContractSupport {

    /** 跑完流程后核对库存（openspec inventory-foundation tasks 3.9） */
    @org.junit.jupiter.api.AfterEach
    void inventoryConsistency() {
        com.zhul.erp.modules.inventory.InventoryConsistency.check(jdbc, 0);
    }


    @org.springframework.boot.test.mock.mockito.SpyBean
    private com.zhul.erp.modules.warehouse.service.ShipmentService shipments;

    private static final String SHIP = "/api/v1/purchase/shipments";
    private static final String GR = "/api/v1/warehouse/receipts";
    private static final String OB = "/api/v1/logistics/outbounds";
    private static final String SH = "/api/v1/logistics/shipments";
    private static final String ST = "/api/v1/logistics/statements";
    private static final long KEEPER = 99000041L;

    private String keeper;
    private String lin;
    private long forwarder;

    @BeforeEach
    void people() {
        for (int id : new int[] {100088, 100089, 110189, 110190, 110191, 110192}) {
            jdbc.update("insert into role_resource (role_code, resource_id, resource_code) values (?, ?, '')", BUYER_ROLE, id);
        }
        jdbc.update("insert into user_basic (id, tenant_id, name, username, role_code, status) values (?, 0, '陈晨', 'it_keeper', 'ROLE_WH', 1)", KEEPER);
        jdbc.update("insert into account (id, tenant_id, user_id, username, admin_flag) values (?, 0, ?, 'it_keeper', 0)", KEEPER, KEEPER);
        keeper = token("it_keeper");
        lin = token("it_lin");
        forwarder = forwarder("深圳捷运", 5000);
    }

    @AfterEach
    void cleanup() {
        jdbc.update("delete from account where id = ?", KEEPER);
        jdbc.update("delete from user_basic where id = ?", KEEPER);
    }

    // ---------------------------------------------------------------- 准备数据

    private long forwarder(String name, int divisor) {
        long id = supplier(name, null);
        jdbc.update("update supplier set supplier_type = 3, volume_divisor = ? where id = ?", divisor, id);
        return id;
    }

    /** 订单型号 A × qty：采购订单确认下单；received 为已验收合格的数量（0 表示还没发货） */
    private JsonNode orderedPo(long supplierId, int qty) throws Exception {
        return orderedPo(customer("Hoorain HTF", "Bangladesh"), supplierId, qty);
    }

    /** 同上，订单客户为 c（几张订单同一客户时用） */
    private JsonNode orderedPo(long c, long supplierId, int qty) throws Exception {
        List<Long> items = quotationItemIds(quotation(c, 2, "USD", null, l("A-1", qty, "100", "20")));
        for (Long i : items) {
            long inquiryItem = jdbc.queryForObject("select inquiry_item_id from quotation_item where id = ?", Long.class, i);
            jdbc.update("insert into sourcing_quote (tenant_id, inquiry_item_id, quoted_by, supplier_id, channel, shop_name) values (0, ?, ?, ?, 4, '')",
                    inquiryItem, BUYER_LIN, supplierId);
            jdbc.update("update quotation_item set cost_quote_id = (select max(id) from sourcing_quote where inquiry_item_id = ?) where id = ?", inquiryItem, i);
        }
        long pi = sentPi(items, null);
        ok(uploadSlip(pi, "1.00", "2026-10-07", admin));
        ok(call(json(post(PI + "/" + pi + "/convert"), "{}"), admin));
        long draft = jdbc.queryForObject("select max(id) from purchase_order where tenant_id = 0 and supplier_id = ? and status = 1 and deleted_at is null",
                Long.class, supplierId);
        return priceAndConfirm(draft, "80", admin);
    }

    private long receive(JsonNode po, int qty) throws Exception {
        long poItem = po.path("items").get(0).path("id").asLong();
        long sid = ok(call(json(post(SHIP), write(Map.of("poId", po.path("id").asLong(), "shipDate", LocalDate.now().toString(),
                "items", List.of(Map.of("poItemId", poItem, "quantity", qty))))), lin)).path("shipment").path("id").asLong();
        long item = ok(call(get(GR + "/shipments/" + sid), keeper)).path("shipment").path("items").get(0).path("id").asLong();
        ok(call(json(post(GR), write(Map.of("shipmentId", sid, "receivedDate", LocalDate.now().toString(),
                "items", List.of(Map.of("shipmentItemId", item, "receivedQty", qty, "qualifiedQty", qty))))), keeper));
        return sid;
    }

    private long soOf(JsonNode po) {
        return po.path("items").get(0).path("soId").asLong();
    }

    private long soItem(long soId) {
        return jdbc.queryForObject("select id from sales_order_item where so_id = ? and deleted_at is null order by line_no limit 1", Long.class, soId);
    }

    private JsonNode notice(long soId, int qty) throws Exception {
        return call(json(post(OB + "/notice"), write(Map.of("soId", soId, "forwarderId", forwarder,
                "items", List.of(Map.of("soItemId", soItem(soId), "quantity", qty))))), admin);
    }

    /** 每箱 {长, 宽, 高, 毛重×100, 数量} */
    private JsonNode pack(JsonNode ob, int[]... boxes) throws Exception {
        long item = ob.path("items").get(0).path("id").asLong();
        List<Map<String, Object>> list = new ArrayList<>();
        for (int[] b : boxes) {
            list.add(Map.of("length", b[0], "width", b[1], "height", b[2], "grossWeight", BigDecimal.valueOf(b[3], 2),
                    "items", List.of(Map.of("outboundItemId", item, "quantity", b[4]))));
        }
        return call(json(put(OB + "/" + ob.path("id").asLong() + "/pack"), write(Map.of("boxes", list))), keeper);
    }

    private JsonNode handOver(List<Long> ids, String freight) throws Exception {
        return call(json(post(OB + "/hand-over"), write(Map.of("outboundIds", ids, "carrier", "顺丰", "trackingNo", "SF1500",
                "sentDate", LocalDate.now().toString(), "freight", freight))), keeper);
    }

    /** 本测试货代的货代仓 结存/预占 */
    private String forwarderStock() {
        return jdbc.queryForObject("select concat(coalesce(sum(b.on_hand), 0), '/', coalesce(sum(b.reserved), 0)) from inv_balance b"
                + " join inv_warehouse w on w.id = b.warehouse_id where w.tenant_id = 0 and w.forwarder_id = ?", String.class, forwarder);
    }

    private JsonNode order(long soId) throws Exception {
        return ok(call(get(SO + "/" + soId), admin));
    }

    private BigDecimal allocated(int sourceType, long sourceId) {
        BigDecimal v = jdbc.queryForObject("select sum(amount) from freight_allocation where source_type = ? and source_id = ? and deleted_at is null",
                BigDecimal.class, sourceType, sourceId);
        return v == null ? BigDecimal.ZERO : v;
    }

    // ---------------------------------------------------------------- 发货通知、打包、交快递

    /** 打包发货的照片进素材库并标注型号；缺营销图只提醒、不影响打包；重新打包去掉照片后移出素材库 */
    /** 发货通知的货代下拉：不含历史迁移的「未登记货代」占位，它只挂历史出运单 */
    @Test
    void forwarders_excludeMigrationPlaceholder() throws Exception {
        long placeholder = forwarder("未登记货代（历史迁移）", 5000);
        jdbc.update("insert into migration_id_map (tenant_id, batch_id, source_table, source_code, source_hash, target_table, target_id, status)"
                + " values (0, 0, 'suppliers', 'MIG-FORWARDER', '', 'supplier', ?, 1)", placeholder);
        try {
            List<Long> ids = new ArrayList<>();
            ok(call(get("/api/v1/logistics/forwarders"), admin)).forEach(f -> ids.add(f.path("id").asLong()));
            assertTrue(ids.contains(forwarder), ids.toString());
            assertFalse(ids.contains(placeholder), "迁移占位不出现在下拉里：" + ids);
        } finally {
            jdbc.update("delete from migration_id_map where tenant_id = 0 and source_code = 'MIG-FORWARDER'");
        }
    }

    @Test
    void pack_photosIntoMediaLibrary_missingMarketingOnlyReminds() throws Exception {
        JsonNode po = orderedPo(supplier("华控自动化", null), 10);
        long soId = soOf(po);
        receive(po, 10);
        JsonNode ob = ok(notice(soId, 4));
        long obId = ob.path("id").asLong();
        assertEquals("A-1", ok(call(get(OB + "/" + obId), keeper)).path("missingMarketing").get(0).asText(), "还没有营销图，打包页提醒");

        long photo = ok(call(multipart("/api/v1/attachments").file(new MockMultipartFile("file", "打包.png", "image/png", PNG))
                .param("ownerType", "PACKING"), keeper)).path("id").asLong();
        assertTrue(jdbc.queryForObject("select file_key from biz_attachment where id = ?", String.class, photo).contains("/packing/"));
        long item = ob.path("items").get(0).path("id").asLong();
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("boxes", List.of(Map.of("length", 40, "width", 30, "height", 30, "grossWeight", "6.00",
                "items", List.of(Map.of("outboundItemId", item, "quantity", 4)))));
        body.put("attachmentIds", List.of(photo));
        JsonNode packed = ok(call(json(put(OB + "/" + obId + "/pack"), write(body)), keeper));
        assertEquals("已打包", packed.path("statusName").asText(), "缺营销图不影响打包");
        assertEquals(1, packed.path("packingAttachments").size());
        assertEquals("A-1", packed.path("packingAttachments").get(0).path("models").get(0).path("model").asText());
        assertEquals("10:1", jdbc.queryForObject("select concat(category, ':', can_send) from media_item "
                + "where source_table = 'biz_attachment' and source_id = ? and deleted_at is null", String.class, photo), "打包发货，可发客户");

        body.put("attachmentIds", List.of());
        ok(call(json(put(OB + "/" + obId + "/pack"), write(body)), keeper));
        assertEquals(0, jdbc.queryForObject("select count(*) from media_item where source_table = 'biz_attachment' and source_id = ? "
                + "and deleted_at is null", Integer.class, photo), "去掉的照片移出素材库");
    }

    @Test
    void notice_pack_handOver_progress_undo() throws Exception {
        JsonNode po = orderedPo(supplier("华控自动化", null), 10);
        long soId = soOf(po);
        receive(po, 10);
        JsonNode form = ok(call(get(OB + "/notice-form").param("soId", String.valueOf(soId)), admin));
        assertEquals(10, form.path("lines").get(0).path("available").asInt());
        assertEquals("A-1 最多可以出库 10 个", fail(notice(soId, 12)).path("message").asText());
        assertEquals(403, perform(get(OB + "/notice-form").param("soId", String.valueOf(soId)), keeper).getStatus(), "仓库不能发通知");

        JsonNode ob1 = ok(notice(soId, 6));
        assertEquals("OB" + today() + "001", ob1.path("obNo").asText());
        assertEquals("待打包", ob1.path("statusName").asText());
        assertEquals("A-1 最多可以出库 4 个", fail(notice(soId, 5)).path("message").asText(), "已出库的占用可出库数量");
        JsonNode ob2 = ok(notice(soId, 4));
        assertEquals(2, ok(call(get(OB + "/counts"), keeper)).path("pending").asInt());

        assertEquals("A-1 还差 1 个没装箱", fail(pack(ob1, new int[] {55, 40, 30, 3000, 5})).path("message").asText());
        JsonNode packed = ok(pack(ob1, new int[] {55, 40, 30, 3000, 4}, new int[] {40, 30, 30, 600, 2}));
        assertEquals("已打包", packed.path("statusName").asText());
        money("37.20", packed.path("chargeableWeight"));
        assertEquals(ob2.path("obNo").asText() + " 还没打包",
                fail(handOver(List.of(ob1.path("id").asLong(), ob2.path("id").asLong()), "80")).path("message").asText());
        ok(pack(ob2, new int[] {20, 20, 20, 1000, 4}));
        ok(handOver(List.of(ob1.path("id").asLong(), ob2.path("id").asLong()), "80"));
        long waybill = jdbc.queryForObject("select courier_waybill_id from outbound_order where id = ?", Long.class, ob1.path("id").asLong());
        assertEquals(new BigDecimal("80.00"), allocated(1, waybill), "国内运费分摊合计等于实际运费");
        JsonNode o = order(soId);
        assertEquals("已交货代", o.path("items").get(0).path("progressName").asText(), "6 + 4 都交货代");
        assertEquals(10, o.path("items").get(0).path("goodsHanded").asInt());

        assertEquals("请填写原因", fail(call(json(post(OB + "/" + ob2.path("id").asLong() + "/undo-hand-over"), "{\"reason\":\"\"}"), keeper))
                .path("message").asText());
        ok(call(json(post(OB + "/" + ob2.path("id").asLong() + "/undo-hand-over"), "{\"reason\":\"快递单号录错\"}"), keeper));
        assertEquals("已入库", order(soId).path("items").get(0).path("progressName").asText(), "撤销后回到按入库算出的进度");
        assertEquals(new BigDecimal("80.00"), allocated(1, waybill), "剩下的销售出库单分到全部运费");

        assertEquals("仓库已经打包，不能撤回", fail(call(json(post(OB + "/" + ob1.path("id").asLong() + "/withdraw"), "{\"reason\":\"x\"}"), admin))
                .path("message").asText());
        assertLinesLinked("sales_order_item", "purchase_requirement", "purchase_order_item", "outbound_order_item");
    }

    // ---------------------------------------------------------------- 修改国内快递（openspec feedback-1229）

    private JsonNode courier(long obId, Object... kv) throws Exception {
        JsonNode c = ok(call(get(OB + "/" + obId), keeper)).path("courier");
        Map<String, Object> b = new LinkedHashMap<>();
        b.put("carrier", c.path("carrier").asText());
        b.put("trackingNo", c.path("trackingNo").asText());
        b.put("sentDate", c.path("sentDate").asText());
        b.put("freight", c.path("freight").decimalValue());
        b.put("payerId", c.path("payerId").asLong());
        for (int i = 0; i < kv.length; i += 2) {
            b.put((String) kv[i], kv[i + 1]);
        }
        return call(json(put(OB + "/" + obId + "/courier"), write(b)), keeper);
    }

    @Test
    void courierEdit_sharedWaybill_reallocates_dateFollowsStock_locks() throws Exception {
        JsonNode po = orderedPo(supplier("华控自动化", null), 10);
        long soId = soOf(po);
        receive(po, 10);
        JsonNode ob1 = ok(notice(soId, 6));
        JsonNode ob2 = ok(notice(soId, 4));
        long id1 = ob1.path("id").asLong();
        long id2 = ob2.path("id").asLong();
        assertEquals("只有已交货代、有国内快递的销售出库单可以修改，请刷新后重试", fail(call(json(put(OB + "/" + id1 + "/courier"),
                write(Map.of("carrier", "顺丰", "sentDate", LocalDate.now().toString(), "freight", "1"))), keeper)).path("message").asText());
        ok(pack(ob1, new int[] {10, 10, 10, 3000, 6}));
        ok(pack(ob2, new int[] {10, 10, 10, 1000, 4}));
        ok(handOver(List.of(id1, id2), "80"));
        long waybill = jdbc.queryForObject("select courier_waybill_id from outbound_order where id = ?", Long.class, id1);

        assertEquals("没有修改内容", fail(courier(id1)).path("message").asText());
        assertEquals(403, perform(json(put(OB + "/" + id1 + "/courier"), "{\"carrier\":\"顺丰\",\"sentDate\":\"2026-12-01\",\"freight\":1}"), lin)
                .getStatus(), "采购没有打包权限");
        // 单号改正：两张单一起更新，都写日志
        ok(courier(id1, "trackingNo", "SF1501"));
        JsonNode d2 = ok(call(get(OB + "/" + id2), keeper));
        assertEquals("SF1501", d2.path("courier").path("trackingNo").asText());
        assertEquals(2, d2.path("courier").path("outboundNos").size());
        assertEquals(1, jdbc.queryForObject("select count(*) from document_log where doc_type = 'OB' and doc_id = ? and action = '修改国内快递'",
                Integer.class, id2));
        // 运费重新分摊 30 : 10；垫付人变化后待报销转到新的人
        ok(courier(id2, "freight", "100", "payerId", ADMIN_USER));
        money("75", ok(call(get(OB + "/" + id1), keeper)).path("courier").path("share"));
        money("25", ok(call(get(OB + "/" + id2), keeper)).path("courier").path("share"));
        assertEquals(ADMIN_USER, jdbc.queryForObject("select payer_id from courier_waybill where id = ?", Long.class, waybill));

        // 寄出日期：库存流水跟着改，数量不变
        LocalDate earlier = LocalDate.now().minusDays(1);
        assertEquals("寄出日期不能晚于今天", fail(courier(id1, "sentDate", LocalDate.now().plusDays(1).toString())).path("message").asText());
        String stock = forwarderStock();
        ok(courier(id1, "sentDate", earlier.toString()));
        assertEquals(stock, forwarderStock());
        assertEquals(0, jdbc.queryForObject("select count(*) from inv_move where tenant_id = 0 and doc_type = 'OB' and doc_id in (?, ?)"
                + " and biz_type = 'HANDOVER' and biz_date <> ?", Integer.class, id1, id2, earlier));

        // 原寄出月份已结账：只有日期不能改
        String month = earlier.toString().substring(0, 7);
        jdbc.update("insert into inv_period (tenant_id, period_month, status) values (0, ?, 1)", month);
        try {
            assertTrue(ok(call(get(OB + "/" + id1), keeper)).path("courier").path("dateLock").asText().contains(month));
            assertEquals(month + " 库存已结账，要改寄出日期请先撤销结账",
                    fail(courier(id1, "sentDate", earlier.minusDays(1).toString())).path("message").asText());
            ok(courier(id1, "carrier", "德邦"));
        } finally {
            jdbc.update("delete from inv_period where tenant_id = 0 and period_month = ?", month);
        }

        // 已报销：运费与垫付人不能改，单号能改
        jdbc.update("insert into fin_reimbursement (tenant_id, reimburse_no, applicant_id, status) values (0, 'BXIT001', ?, 1)", ADMIN_USER);
        long bx = jdbc.queryForObject("select max(id) from fin_reimbursement where tenant_id = 0", Long.class);
        jdbc.update("insert into fin_reimbursement_line (tenant_id, reimbursement_id, source_type, source_id, release_seq) values (0, ?, ?, ?, 0)",
                bx, com.zhul.erp.modules.finance.constants.FinanceConstants.ITEM_COURIER, waybill);
        String locked = "这票快递的运费已在报销单 BXIT001 里，要改请先撤回报销单";
        assertEquals(locked, fail(courier(id1, "freight", "0")).path("message").asText());
        assertEquals(locked, fail(courier(id1, "payerId", KEEPER)).path("message").asText());
        assertEquals(locked, ok(courier(id1, "trackingNo", "SF1502")).path("courier").path("freightLock").asText());
        jdbc.update("delete from fin_reimbursement_line where reimbursement_id = ?", bx);
        jdbc.update("delete from fin_reimbursement where id = ?", bx);
        ok(courier(id1, "freight", "0"));
        assertEquals(0, allocated(1, waybill).signum());
    }

    @Test
    void courierEdit_afterShipped_dateNotAfterShippedDate() throws Exception {
        JsonNode po = orderedPo(supplier("华控自动化", null), 4);
        long soId = soOf(po);
        receive(po, 4);
        JsonNode ob = ok(notice(soId, 4));
        long id = ob.path("id").asLong();
        ok(pack(ob, new int[] {10, 10, 10, 100, 4}));
        ok(handOver(List.of(id), "20"));
        long customerId = ok(call(get(SH + "/pending"), admin)).get(0).path("customerId").asLong();
        long shId = ok(call(json(post(SH), write(Map.of("customerId", customerId, "forwarderId", forwarder,
                "outboundIds", List.of(id)))), admin)).path("id").asLong();
        ok(call(json(post(SH + "/" + shId + "/ship"), write(Map.of("carrier", "DHL", "waybillNo", "DHL" + System.nanoTime(),
                "shippedDate", LocalDate.now().toString(), "freight", "100"))), admin));
        // 已出运也能改单号和寄出日期，出运库存不受影响
        ok(courier(id, "trackingNo", "SF-NEW", "sentDate", LocalDate.now().minusDays(2).toString()));
        // 别的租户的出库单改不到
        jdbc.update("update outbound_order set tenant_id = 1001 where id = ?", id);
        assertEquals("销售出库单不存在", fail(call(json(put(OB + "/" + id + "/courier"), write(Map.of("carrier", "德邦",
                "sentDate", LocalDate.now().toString(), "freight", "1"))), keeper)).path("message").asText());
        jdbc.update("update outbound_order set tenant_id = 0 where id = ?", id);
        jdbc.update("update logistics_shipment set shipped_date = ? where id = ?", LocalDate.now().minusDays(1), shId);
        assertEquals("寄出日期不能晚于出运日期 " + LocalDate.now().minusDays(1),
                fail(courier(id, "sentDate", LocalDate.now().toString())).path("message").asText());
    }

    @Test
    void handOver_differentForwarders_rejected_andWithdrawFreesQuantity() throws Exception {
        JsonNode po = orderedPo(supplier("华控自动化", null), 4);
        long soId = soOf(po);
        receive(po, 4);
        JsonNode ob1 = ok(notice(soId, 2));
        long other = forwarder("广州速达", 6000);
        JsonNode ob2 = ok(call(json(post(OB + "/notice"), write(Map.of("soId", soId, "forwarderId", other,
                "items", List.of(Map.of("soItemId", soItem(soId), "quantity", 2))))), admin));
        ok(pack(ob1, new int[] {10, 10, 10, 100, 2}));
        ok(pack(ob2, new int[] {10, 10, 10, 100, 2}));
        assertEquals("只能把同一家货代的销售出库单合成一票", fail(handOver(List.of(ob1.path("id").asLong(), ob2.path("id").asLong()), "10"))
                .path("message").asText());
        JsonNode ob3 = notice(soId, 1);
        assertEquals("A-1 还没有可以出库的数量", fail(ob3).path("message").asText());
    }

    // ---------------------------------------------------------------- 出运单、CI/PL、对账

    /**
     * openspec feedback-1119：公司货代登记出运必须有运单号；交客户指定货代时只要交货日期，
     * 送货运费照常分摊，出运单不进货代运费账单
     */
    @Test
    void shipment_customerForwarder_onlyDateRequired_notInStatement() throws Exception {
        JsonNode po = orderedPo(supplier("华控自动化", null), 10);
        long soId = soOf(po);
        receive(po, 10);
        JsonNode ob = ok(notice(soId, 10));
        ok(pack(ob, new int[] {55, 40, 30, 3000, 10}));
        ok(handOver(List.of(ob.path("id").asLong()), "50"));
        long customerId = ok(call(get(SH + "/pending"), admin)).get(0).path("customerId").asLong();
        long shId = ok(call(json(post(SH), write(Map.of("customerId", customerId, "forwarderId", forwarder,
                "outboundIds", List.of(ob.path("id").asLong())))), admin)).path("id").asLong();
        assertEquals("请填写运单号", fail(call(json(post(SH + "/" + shId + "/ship"), write(Map.of("carrier", "DHL",
                "shippedDate", LocalDate.now().toString(), "freight", "100"))), admin)).path("message").asText(),
                "公司货代仍要运单号");

        // 货代改为这个客户的指定货代后登记：只填交货日期与送货运费
        jdbc.update("update supplier set customer_id = ? where id = ?", customerId, forwarder);
        JsonNode shipped = ok(call(json(post(SH + "/" + shId + "/ship"), write(Map.of(
                "shippedDate", LocalDate.now().toString(), "freight", "80", "actualWeight", "3.25"))), admin));
        assertEquals("已出运", shipped.path("statusName").asText());
        assertTrue(shipped.path("customerForwarder").asBoolean());
        assertEquals("", shipped.path("waybillNo").asText());
        assertEquals(0, shipped.path("actualWeight").decimalValue().compareTo(new BigDecimal("3.25")), "实际重量只作记录");
        assertEquals(0, shipped.path("grossWeight").decimalValue().compareTo(new BigDecimal("30")), shipped.path("grossWeight").asText());
        assertEquals(new BigDecimal("80.00"), allocated(2, shId), "送货运费照常分摊");
        assertEquals("已出运", order(soId).path("items").get(0).path("progressName").asText());
        // 不填送货运费也能改：为 0
        JsonNode updated = ok(call(json(put(SH + "/" + shId + "/shipping"), write(Map.of(
                "shippedDate", LocalDate.now().toString()))), admin));
        assertEquals(0, updated.path("freight").decimalValue().compareTo(BigDecimal.ZERO));
        assertTrue(updated.path("actualWeight").isNull() || updated.path("actualWeight").isMissingNode(), "可以清空");
        assertEquals("这个月没有要对账的出运单", fail(call(json(post(ST), write(Map.of("forwarderId", forwarder,
                "period", LocalDate.now().toString().substring(0, 7)))), admin)).path("message").asText(),
                "交客户指定货代的出运单不进运费账单");
    }

    /**
     * openspec customer-courier-pickup：上门取件的客户指定货代——出库单带出上门取件，登记出运只能交给客户的货代，
     * 只填取件日期，承运商默认带出，没有运费，不进运费账单
     */
    @Test
    void shipment_courierPickup_onlyPickupDate_noFreight() throws Exception {
        JsonNode po = orderedPo(supplier("华控自动化", null), 10);
        long soId = soOf(po);
        receive(po, 10);
        long customerId = jdbc.queryForObject("select customer_id from sales_order where id = ?", Long.class, soId);
        jdbc.update("update supplier set customer_id = ?, handover_mode = 2, courier_carrier = 'DHL', courier_account = '965432100' "
                + "where id = ?", customerId, forwarder);
        JsonNode ob = ok(notice(soId, 10));
        assertEquals("上门取件 · DHL · 965432100", ok(call(get(OB + "/" + ob.path("id").asLong()), admin)).path("pickupLabel").asText());
        ok(pack(ob, new int[] {55, 40, 30, 3000, 10}));
        ok(handOver(List.of(ob.path("id").asLong()), "50"));
        long shId = ok(call(json(post(SH), write(Map.of("customerId", customerId, "forwarderId", forwarder,
                "outboundIds", List.of(ob.path("id").asLong())))), admin)).path("id").asLong();
        assertEquals("上门取件的货代只能交给客户的货代", fail(call(json(post(SH + "/" + shId + "/ship"), write(Map.of(
                "shippedDate", LocalDate.now().toString(), "customerForwarder", false))), admin)).path("message").asText());
        assertEquals("请填写取件日期", fail(call(json(post(SH + "/" + shId + "/ship"), write(Map.of("freight", "80"))), admin))
                .path("message").asText());

        JsonNode shipped = ok(call(json(post(SH + "/" + shId + "/ship"), write(Map.of(
                "shippedDate", LocalDate.now().toString(), "freight", "80"))), admin));
        assertTrue(shipped.path("customerForwarder").asBoolean());
        assertTrue(shipped.path("pickup").asBoolean());
        assertEquals("DHL", shipped.path("carrier").asText(), "承运商默认取货代上的");
        assertEquals(0, shipped.path("freight").decimalValue().compareTo(BigDecimal.ZERO), "上门取件没有运费");
        assertEquals("这个月没有要对账的出运单", fail(call(json(post(ST), write(Map.of("forwarderId", forwarder,
                "period", LocalDate.now().toString().substring(0, 7)))), admin)).path("message").asText());

        // 之后货代改回送到货代，已出运的出运单仍是上门取件
        jdbc.update("update supplier set handover_mode = 1 where id = ?", forwarder);
        assertTrue(ok(call(get(SH + "/" + shId), admin)).path("pickup").asBoolean());
    }

    /**
     * openspec ship-forwarder-choice：登记出运时由业务员选择交给谁。货代没绑定客户也能选「客户的货代」，
     * 只填交货日期、不进运费账单；修改运单沿用登记时的选择
     */
    @Test
    void shipment_chooseCustomerForwarder_withoutBinding() throws Exception {
        JsonNode po = orderedPo(supplier("华控自动化", null), 10);
        long soId = soOf(po);
        receive(po, 10);
        JsonNode ob = ok(notice(soId, 10));
        ok(pack(ob, new int[] {55, 40, 30, 3000, 10}));
        ok(handOver(List.of(ob.path("id").asLong()), "50"));
        long customerId = ok(call(get(SH + "/pending"), admin)).get(0).path("customerId").asLong();
        long shId = ok(call(json(post(SH), write(Map.of("customerId", customerId, "forwarderId", forwarder,
                "outboundIds", List.of(ob.path("id").asLong())))), admin)).path("id").asLong();
        JsonNode shipped = ok(call(json(post(SH + "/" + shId + "/ship"), write(Map.of(
                "shippedDate", LocalDate.now().toString(), "customerForwarder", true))), admin));
        assertEquals("已出运", shipped.path("statusName").asText());
        assertTrue(shipped.path("customerForwarder").asBoolean());
        // 修改运单时传「我们的货代」也不切换：不填运单号仍可保存
        JsonNode updated = ok(call(json(put(SH + "/" + shId + "/shipping"), write(Map.of(
                "shippedDate", LocalDate.now().toString(), "customerForwarder", false))), admin));
        assertTrue(updated.path("customerForwarder").asBoolean());
        assertEquals("这个月没有要对账的出运单", fail(call(json(post(ST), write(Map.of("forwarderId", forwarder,
                "period", LocalDate.now().toString().substring(0, 7)))), admin)).path("message").asText());
    }

    /** 绑定了客户的货代，登记时选「我们的货代」就按我们的货代要求运单号 */
    @Test
    void shipment_chooseOurForwarder_evenIfBoundToCustomer() throws Exception {
        JsonNode po = orderedPo(supplier("华控自动化", null), 10);
        long soId = soOf(po);
        receive(po, 10);
        JsonNode ob = ok(notice(soId, 10));
        ok(pack(ob, new int[] {55, 40, 30, 3000, 10}));
        ok(handOver(List.of(ob.path("id").asLong()), "50"));
        long customerId = ok(call(get(SH + "/pending"), admin)).get(0).path("customerId").asLong();
        long shId = ok(call(json(post(SH), write(Map.of("customerId", customerId, "forwarderId", forwarder,
                "outboundIds", List.of(ob.path("id").asLong())))), admin)).path("id").asLong();
        jdbc.update("update supplier set customer_id = ? where id = ?", customerId, forwarder);
        assertEquals("请填写运单号", fail(call(json(post(SH + "/" + shId + "/ship"), write(Map.of("carrier", "DHL",
                "shippedDate", LocalDate.now().toString(), "freight", "100", "customerForwarder", false))), admin))
                .path("message").asText());
        JsonNode shipped = ok(call(json(post(SH + "/" + shId + "/ship"), write(Map.of("carrier", "DHL", "waybillNo", "123",
                "shippedDate", LocalDate.now().toString(), "freight", "100", "customerForwarder", false))), admin));
        assertFalse(shipped.path("customerForwarder").asBoolean());
    }

    @Test
    void shipment_ship_freight_docs_statement() throws Exception {
        JsonNode po = orderedPo(supplier("华控自动化", null), 10);
        long soId = soOf(po);
        receive(po, 10);
        JsonNode ob = ok(notice(soId, 10));
        ok(pack(ob, new int[] {55, 40, 30, 3000, 6}, new int[] {40, 30, 30, 600, 4}));
        ok(handOver(List.of(ob.path("id").asLong()), "50"));

        JsonNode pending = ok(call(get(SH + "/pending"), admin));
        assertEquals(1, pending.size());
        assertEquals(1, pending.get(0).path("outbounds").size());
        long customerId = pending.get(0).path("customerId").asLong();
        // audit UI-096：待出运分组按统一客户列带国家 / 地区与新老客户
        assertEquals(jdbc.queryForObject("select country from customer where id = ?", String.class, customerId),
                pending.get(0).path("customerCountry").asText());
        assertTrue(pending.get(0).path("customerType").asInt() > 0, pending.get(0).toString());
        JsonNode sh = ok(call(json(post(SH), write(Map.of("customerId", customerId, "forwarderId", forwarder,
                "outboundIds", List.of(ob.path("id").asLong())))), admin));
        assertEquals("SH" + today() + "001", sh.path("shNo").asText());
        assertEquals("待出运", sh.path("statusName").asText());
        assertEquals(0, ok(call(get(SH + "/pending"), admin)).size(), "放进出运单后不在待出运里");
        long shId = sh.path("id").asLong();
        JsonNode listed = ok(call(json(post(SH + "/page"), "{\"page\":1,\"pageSize\":20}"), admin)).path("records").get(0);
        assertEquals(ob.path("obNo").asText(), listed.path("outboundNos").get(0).asText(), "列表来源单号为所装销售出库单");
        assertEquals("销售出库单已放进出运单，请先从出运单里移出",
                fail(call(json(post(OB + "/" + ob.path("id").asLong() + "/undo-hand-over"), "{\"reason\":\"x\"}"), keeper)).path("message").asText());

        // CI / PL：合成一组，编号共用主体
        JsonNode withDocs = ok(call(json(post(SH + "/" + shId + "/docs"), "{\"mode\":\"MERGED\",\"paymentRef\":\"TT No.1\"}"), admin));
        JsonNode group = withDocs.path("docGroups").get(0);
        assertEquals(group.path("ciNo").asText().replace("CI", "PL"), group.path("plNo").asText());
        JsonNode again = ok(call(json(post(SH + "/" + shId + "/docs"), "{\"mode\":\"MERGED\"}"), admin));
        assertEquals(group.path("ciNo").asText(), again.path("docGroups").get(0).path("ciNo").asText(), "重新生成编号不变");
        // 导出前检查（audit BUS-082、BUS-083）：寄件方没有邮箱电话、收货人只有国家、型号没有 HS 编码时不导出，提示去哪里补
        String blocked = perform(get(SH + "/docs/" + group.path("id").asLong() + "/export").param("kind", "ci"), admin)
                .getContentAsString(StandardCharsets.UTF_8);
        assertTrue(blocked.contains("导出前请先补全"), blocked);
        assertTrue(blocked.contains("寄件方（业务员"), blocked);
        assertTrue(blocked.contains("详细地址"), blocked);
        assertTrue(blocked.contains("型号 A-1 的 H.S Code"), blocked);
        // 补全：业务员邮箱电话；客户注册信息的地址与主联系人（订单快照没有地址，改用客户档案）；商品档案的 HS 编码（订单行没有时带出）
        long owner = jdbc.queryForObject("select owner_id from sales_order where id = ?", Long.class, soId);
        jdbc.update("update user_basic set email = 'rep@example.com', phone = '13800000000' where id = ?", owner);
        jdbc.update("update customer set address = '8 Harbour Road', contact_name = 'Ana Lima', contact_phone = '+55 11 0000',"
                + " contact_email = 'ana@example.com', whatsapp = '+55 11 9999' where id = ?", customerId);
        long product = manualProduct("A-1");
        jdbc.update("update sales_order_item set product_id = ?, hs_code = '' where so_id = ?", product, soId);
        jdbc.update("insert into product_customs (tenant_id, product_id, hs_code, origin_country) values (0, ?, '85371090', 'DE')"
                + " on duplicate key update hs_code = '85371090', origin_country = 'DE', deleted_at = null", product);
        // audit BUS-136：CI 的描述写品类英文名，不写带品牌的订单描述；银行手续费不列、不计入合计，运费照列
        String categoryCode = "CI" + System.nanoTime();
        String category = "Servo Motors " + categoryCode;
        jdbc.update("insert into product_category (tenant_id, category_code, category_name) values (0, ?, ?)", categoryCode, category);
        jdbc.update("update product set category_id = (select id from product_category where category_code = ?) where id = ?", categoryCode, product);
        jdbc.update("update sales_order_item set description_en = 'Siemens A-1 branded text' where so_id = ?", soId);
        jdbc.update("update sales_order_fee set deleted_at = now() where so_id = ?", soId);
        jdbc.update("insert into sales_order_fee (tenant_id, so_id, fee_name, fee_code, fee_type, amount, amount_cny, sort_order) values"
                + " (0, ?, 'Shipping Cost', 'SHIPPING', 1, 45, 0, 1), (0, ?, 'Bank Charge', 'BANK_CHARGE', 1, 31, 0, 2)", soId, soId);
        MockHttpServletResponse ci = perform(get(SH + "/docs/" + group.path("id").asLong() + "/export").param("kind", "ci"), admin);
        assertEquals(200, ci.getStatus());
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(ci.getContentAsByteArray()))) {
            assertEquals("A-1", wb.getSheetAt(0).getRow(9).getCell(1).getStringCellValue(), "CI 明细行");
            assertEquals(10, (int) wb.getSheetAt(0).getRow(9).getCell(4).getNumericCellValue());
            String text = sheetText(wb);
            assertTrue(text.contains("85371090"), "HS 编码取商品档案的报关信息：" + text);
            assertTrue(text.contains("8 Harbour Road"), "收货人地址取客户档案：" + text);
            assertTrue(text.contains("Ana Lima") && text.contains("+55 11 0000"), "收货人联系人与电话：" + text);
            assertTrue(text.contains(category) && !text.contains("branded text"), "描述为品类英文名 " + category + "：" + text);
            assertTrue(text.contains("Shipping Cost") && !text.contains("Bank Charge"), "不列银行手续费：" + text);
        }
        MockHttpServletResponse pl = perform(get(SH + "/docs/" + group.path("id").asLong() + "/export").param("kind", "pl"), admin);
        assertEquals(200, pl.getStatus());
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(pl.getContentAsByteArray()))) {
            assertEquals(30.0, wb.getSheetAt(0).getRow(9).getCell(5).getNumericCellValue(), "第 1 箱毛重");
            assertEquals("40x30x30", wb.getSheetAt(0).getRow(10).getCell(6).getStringCellValue(), "第 2 箱尺寸");
        }

        // 登记出运：国际运费分摊，订单型号已出运
        JsonNode shipped = ok(call(json(post(SH + "/" + shId + "/ship"), write(Map.of("carrier", "DHL", "waybillNo", "1234567890",
                "shippedDate", LocalDate.now().toString(), "freight", "100"))), admin));
        assertEquals("已出运", shipped.path("statusName").asText());
        assertEquals(new BigDecimal("100.00"), allocated(2, shId));
        JsonNode o = order(soId);
        assertEquals("已出运", o.path("items").get(0).path("progressName").asText());
        assertEquals(10, o.path("items").get(0).path("goodsShipped").asInt());
        assertEquals(0, o.path("items").get(0).path("goodsInWarehouse").asInt());
        assertEquals(1, ok(call(json(post(SH + "/page"), write(Map.of("keyword", "1234567890"))), admin)).path("total").asInt());

        // 对账：差额要说明；确认后运费更新、重新分摊，不能再改
        String period = LocalDate.now().toString().substring(0, 7);
        JsonNode st = ok(call(json(post(ST), write(Map.of("forwarderId", forwarder, "period", period))), admin));
        assertEquals(1, st.path("lines").size());
        long line = st.path("lines").get(0).path("id").asLong();
        assertEquals("这个月没有要对账的出运单", fail(call(json(post(ST), write(Map.of("forwarderId", forwarder, "period", period))), admin))
                .path("message").asText(), "已在运费账单上的不再列出");
        assertTrue(fail(call(json(post(ST + "/" + st.path("id").asLong() + "/confirm"),
                write(Map.of("lines", List.of(Map.of("id", line, "statementAmount", "150"))))), admin)).path("message").asText().endsWith("有差额，请填写说明"));
        JsonNode done = ok(call(json(post(ST + "/" + st.path("id").asLong() + "/confirm"),
                write(Map.of("lines", List.of(Map.of("id", line, "statementAmount", "150", "note", "燃油附加费"))))), admin));
        assertEquals("已确认", done.path("statusName").asText());
        money("50.00", done.path("diffTotal"));
        assertEquals(new BigDecimal("150.00"), allocated(2, shId), "对账金额重新分摊");
        assertEquals("已对账的出运单不能改运费", fail(call(json(put(SH + "/" + shId + "/shipping"), write(Map.of("carrier", "DHL", "waybillNo", "1234567890",
                "shippedDate", LocalDate.now().toString(), "freight", "100"))), admin)).path("message").asText());
        assertEquals(200, perform(get(ST + "/" + st.path("id").asLong() + "/export"), admin).getStatus());
    }

    private static final byte[] PDF = {'%', 'P', 'D', 'F', '-', '1', '.', '4', '\n', '%', '%', 'E', 'O', 'F'};

    private long uploadDoc(String ownerType) throws Exception {
        return ok(call(multipart("/api/v1/attachments").file(new MockMultipartFile("file", "mark.pdf", "application/pdf", PDF))
                .param("ownerType", ownerType), admin)).path("id").asLong();
    }

    /** 整张表的文字，用于检查表头字段 */
    private static String sheetText(XSSFWorkbook wb) {
        StringBuilder sb = new StringBuilder();
        wb.getSheetAt(0).forEach(row -> row.forEach(cell -> sb.append(cell.toString()).append(' ')));
        return sb.toString();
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

    /** 单据化：销售出库单与出运单的详情、关联单据、备注、单据附件、操作日志、「全部」页签（change warehouse-logistics-docs） */
    @Test
    void documents_outboundAndLogisticsShipment_detailRemarkAttachmentsLogs() throws Exception {
        JsonNode po = orderedPo(supplier("华控自动化", null), 10);
        long soId = soOf(po);
        receive(po, 10);

        // 撤回的通知：只读，默认列表不显示，「全部」里能查到
        long withdrawn = ok(notice(soId, 4)).path("id").asLong();
        ok(call(json(post(OB + "/" + withdrawn + "/withdraw"), "{\"reason\":\"客户改数量\"}"), admin));
        assertEquals("发货通知已撤回", fail(call(json(post(OB + "/" + withdrawn + "/remark"), "{\"remark\":\"x\"}"), admin))
                .path("message").asText());
        assertEquals(0, ok(call(json(post(OB + "/page"), "{}"), admin)).path("total").asInt());
        assertEquals(1, ok(call(json(post(OB + "/page"), "{\"all\":true}"), admin)).path("total").asInt());
        assertTrue(actions(ok(call(get(OB + "/" + withdrawn), admin))).containsAll(List.of("发货通知", "撤回")));

        JsonNode ob = ok(notice(soId, 10));
        long obId = ob.path("id").asLong();
        JsonNode d = ok(call(get(OB + "/" + obId), admin));
        assertEquals(List.of("SO"), types(d), "销售出库单关联销售订单");
        assertEquals("PLC", d.path("items").get(0).path("category").asText(), "明细带品类");
        d = ok(call(json(post(OB + "/" + obId + "/remark"), "{\"remark\":\"唛头按客户要求\"}"), admin));
        assertEquals("唛头按客户要求", d.path("note").asText());
        d = ok(call(json(post(OB + "/" + obId + "/attachments"), write(Map.of("ids", List.of(uploadDoc("OUTBOUND"))))), admin));
        assertEquals(1, d.path("attachments").size(), "单据附件与打包照片分开");
        assertEquals(0, d.path("packingAttachments").size());
        ok(pack(ob, new int[] {55, 40, 30, 3000, 10}));
        ok(handOver(List.of(obId), "50"));
        d = ok(call(get(OB + "/" + obId), admin));
        assertEquals(10, d.path("items").get(0).path("packedQty").asInt());
        assertTrue(actions(d).containsAll(List.of("发货通知", "修改备注", "上传附件", "打包", "交货代")));

        long customerId = ok(call(get(SH + "/pending"), admin)).get(0).path("customerId").asLong();
        long shId = ok(call(json(post(SH), write(Map.of("customerId", customerId, "forwarderId", forwarder,
                "outboundIds", List.of(obId)))), admin)).path("id").asLong();
        JsonNode sh = ok(call(get(SH + "/" + shId), admin));
        assertEquals(List.of("OB", "SO"), types(sh), "出运单关联销售出库单与销售订单");
        assertEquals("新建", sh.path("logs").get(0).path("action").asText());
        assertTrue(types(ok(call(get(OB + "/" + obId), admin))).contains("SH"), "销售出库单关联出运单");
        sh = ok(call(json(post(SH + "/" + shId + "/remark"), "{\"remark\":\"客户要求周一前出\"}"), admin));
        assertEquals("客户要求周一前出", sh.path("note").asText());
        long file = uploadDoc("LOGISTICS_DOC");
        sh = ok(call(json(post(SH + "/" + shId + "/attachments"), write(Map.of("ids", List.of(file)))), admin));
        assertEquals(1, sh.path("attachments").size());
        assertEquals(0, sh.path("faceSheets").size(), "单据附件与面单分开");
        sh = ok(call(delete(SH + "/" + shId + "/attachments/" + file), admin));
        assertEquals(0, sh.path("attachments").size());

        ok(call(json(post(SH + "/" + shId + "/void"), "{\"reason\":\"客户延期\"}"), admin));
        assertEquals("出运单已作废", fail(call(json(post(SH + "/" + shId + "/remark"), "{\"remark\":\"x\"}"), admin))
                .path("message").asText(), "作废后只读");
        assertTrue(actions(ok(call(get(SH + "/" + shId), admin))).containsAll(List.of("新建", "修改备注", "上传附件", "删除附件", "作废")));
    }

    /** 业务员只有销售订单菜单：只能看、只能备注自己负责订单的销售出库单；仓库人员不受业务员范围限制 */
    @Test
    void documents_outbound_salespersonSeesOnlyOwnOrders() throws Exception {
        JsonNode po = orderedPo(supplier("华控自动化", null), 10);
        long soId = soOf(po);
        receive(po, 10);
        long obId = ok(notice(soId, 10)).path("id").asLong();
        jdbc.update("insert into role_resource (role_code, resource_id, resource_code) values (?, 100079, '')", BUYER_ROLE);

        jdbc.update("update outbound_order set owner_id = ? where id = ?", BUYER_JIANG, obId);
        assertEquals("销售出库单不存在", fail(call(get(OB + "/" + obId), lin)).path("message").asText(), "别人的订单看不到");
        assertEquals("销售出库单不存在", fail(call(json(post(OB + "/" + obId + "/remark"), "{\"remark\":\"x\"}"), lin))
                .path("message").asText(), "别人的订单不能备注");
        ok(call(get(OB + "/" + obId), keeper));

        jdbc.update("update outbound_order set owner_id = ? where id = ?", BUYER_LIN, obId);
        assertEquals(obId, ok(call(get(OB + "/" + obId), lin)).path("id").asLong(), "自己的订单能看");
        assertEquals("业务员备注", ok(call(json(post(OB + "/" + obId + "/remark"), "{\"remark\":\"业务员备注\"}"), lin))
                .path("note").asText());
    }

    /** audit BUS-018：同一直发货并发加入两张出运单，只能一张成功，另一张提示已在别的出运单上，不能静默改归属 */
    @Test
    void directShipment_concurrentAttach_onlyOneWins() throws Exception {
        JsonNode po = orderedPo(supplier("直发竞态电子", null), 2);
        long poItem = po.path("items").get(0).path("id").asLong();
        Map<String, Object> body = new HashMap<>();
        body.put("poId", po.path("id").asLong());
        body.put("directForwarderId", forwarder);
        body.put("shipDate", LocalDate.now().toString());
        body.put("items", List.of(Map.of("poItemId", poItem, "quantity", 2)));
        long sid = ok(call(json(post(SHIP), write(body)), lin)).path("shipment").path("id").asLong();
        long customerId = ok(call(get(SH + "/pending"), admin)).get(0).path("customerId").asLong();
        String create = write(Map.of("customerId", customerId, "forwarderId", forwarder, "directShipmentIds", List.of(sid)));

        java.util.concurrent.CountDownLatch read = new java.util.concurrent.CountDownLatch(1);
        java.util.concurrent.CountDownLatch resume = new java.util.concurrent.CountDownLatch(1);
        java.util.concurrent.atomic.AtomicReference<Thread> first = new java.util.concurrent.atomic.AtomicReference<>();
        doAnswer(inv -> {
            if (Thread.currentThread() == first.get()) {
                read.countDown();
                resume.await(10, java.util.concurrent.TimeUnit.SECONDS);
            }
            return inv.callRealMethod();
        }).when(shipments).directCustomers(anyList());

        java.util.concurrent.CompletableFuture<JsonNode> a = java.util.concurrent.CompletableFuture.supplyAsync(() -> {
            first.set(Thread.currentThread());
            try {
                return call(json(post(SH), create), admin);
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        });
        assertTrue(read.await(10, java.util.concurrent.TimeUnit.SECONDS), "第一张已读到直发货");
        java.util.concurrent.CompletableFuture<JsonNode> b = java.util.concurrent.CompletableFuture.supplyAsync(() -> {
            try {
                return call(json(post(SH), create), admin);
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        });
        try {
            b.get(1500, java.util.concurrent.TimeUnit.MILLISECONDS);
        } catch (java.util.concurrent.TimeoutException waiting) {
            // 修复后第二张在等直发货行锁
        }
        resume.countDown();
        long shA = ok(a.get(15, java.util.concurrent.TimeUnit.SECONDS)).path("id").asLong();
        JsonNode rb = b.get(15, java.util.concurrent.TimeUnit.SECONDS);
        assertTrue(rb.path("code").asInt() != 0, "第二张应被拒绝：" + rb);
        assertTrue(rb.path("message").asText().contains("已在别的出运单上"), rb.toString());
        assertEquals(shA, jdbc.queryForObject("select logistics_id from supplier_shipment where id = ?", Long.class, sid),
                "直发货归属第一张出运单");
    }

    // ---------------------------------------------------------------- 直发货代

    /** audit BUS-084：直发货代不能用其他客户的指定货代，可以用本客户的；发货表单按行带出型号所属客户 */
    @Test
    void directToForwarder_rejectsOtherCustomersForwarder() throws Exception {
        JsonNode po = orderedPo(supplier("直发归属电子", null), 2);
        long customerId = jdbc.queryForObject("select customer_id from sales_order where id = ?", Long.class, soOf(po));
        long poId = po.path("id").asLong();
        Map<String, Object> body = new HashMap<>();
        body.put("poId", poId);
        body.put("directForwarderId", forwarder);
        body.put("shipDate", LocalDate.now().toString());
        body.put("items", List.of(Map.of("poItemId", po.path("items").get(0).path("id").asLong(), "quantity", 2)));
        jdbc.update("update supplier set customer_id = ? where id = ?", customerId + 1000000, forwarder);
        JsonNode rejected = call(json(post(SHIP), write(body)), lin);
        assertTrue(rejected.path("message").asText().contains("其他客户指定的货代"), rejected.toString());

        JsonNode form = ok(call(get(SHIP + "/form").param("poId", String.valueOf(poId)), lin));
        assertEquals(customerId, form.path("lines").get(0).path("customerId").asLong(), "表单按行带出客户");
        jdbc.update("update supplier set customer_id = ? where id = ?", customerId, forwarder);
        ok(call(json(post(SHIP), write(body)), lin));
    }

    @Test
    void directToForwarder_confirmCreatesReceiptAndOutbound() throws Exception {
        JsonNode po = orderedPo(supplier("华强电子", null), 5);
        long soId = soOf(po);
        long poItem = po.path("items").get(0).path("id").asLong();
        Map<String, Object> body = new HashMap<>();
        body.put("poId", po.path("id").asLong());
        body.put("directForwarderId", forwarder);
        body.put("shipDate", LocalDate.now().toString());
        body.put("items", List.of(Map.of("poItemId", poItem, "quantity", 5)));
        long sid = ok(call(json(post(SHIP), write(body)), lin)).path("shipment").path("id").asLong();
        assertEquals(0, ok(call(json(post(GR + "/pending"), "{}"), keeper)).path("total").asInt(), "直发货不进仓库待收货");

        JsonNode pending = ok(call(get(SH + "/pending"), admin));
        assertEquals(1, pending.get(0).path("directs").size());
        long customerId = pending.get(0).path("customerId").asLong();
        long shId = ok(call(json(post(SH), write(Map.of("customerId", customerId, "forwarderId", forwarder,
                "directShipmentIds", List.of(sid)))), admin)).path("id").asLong();
        assertEquals("还有 1 批直发货没确认实收", fail(call(json(post(SH + "/" + shId + "/ship"), write(Map.of("carrier", "DHL", "waybillNo", "1",
                "shippedDate", LocalDate.now().toString(), "freight", "10"))), admin)).path("message").asText());

        long shipItem = ok(call(get(SH + "/" + shId), admin)).path("directs").get(0).path("items").get(0).path("shipmentItemId").asLong();
        JsonNode confirmed = ok(call(json(post(SH + "/" + shId + "/directs/" + sid + "/confirm"), write(Map.of(
                "lines", List.of(Map.of("shipmentItemId", shipItem, "quantity", 4)),
                "boxes", List.of(Map.of("length", 35, "width", 30, "height", 25, "grossWeight", "4.20",
                        "items", List.of(Map.of("shipmentItemId", shipItem, "quantity", 4))))))), admin));
        assertTrue(confirmed.path("directs").get(0).path("confirmed").asBoolean());
        assertEquals(1, confirmed.path("outbounds").size());
        assertEquals("直发货代", confirmed.path("outbounds").get(0).path("sourceName").asText());
        assertEquals(1, jdbc.queryForObject("select count(*) from receiving_discrepancy where po_id = ? and type = 1 and quantity = 1 and deleted_at is null",
                Integer.class, po.path("id").asLong()), "货代少收 1 个，生成少发差异");
        assertEquals(0, jdbc.queryForObject("select count(*) from shoot_task where deleted_at is null and receipt_id in "
                + "(select id from purchase_receipt where po_id = ?)", Integer.class, po.path("id").asLong()), "直发货不拍摄");
        JsonNode it = order(soId).path("items").get(0);
        assertEquals(4, it.path("goodsHanded").asInt());
        assertEquals("已下单", it.path("progressName").asText(), "5 个只交了 4 个");
        // 库存（openspec inventory-foundation）：直发确认入该货代的货代仓，预占给订单型号行
        assertEquals("4/4", forwarderStock(), "货代仓结存 4、预占 4");

        ok(call(json(post(SH + "/" + shId + "/ship"), write(Map.of("carrier", "DHL", "waybillNo", "1",
                "shippedDate", LocalDate.now().toString(), "freight", "10"))), admin));
        assertEquals(4, order(soId).path("items").get(0).path("goodsShipped").asInt());
        assertEquals("0/0", forwarderStock(), "登记出运：从货代仓销售出库");
        assertFalse(order(soId).path("items").get(0).path("progressName").asText().equals("已出运"));
    }

    /** audit BUS-006：编辑发货通知只按一次本单旧数量放行，不能超过合格可用量 */
    @Test
    void editNotice_cannotExceedQualifiedQuantity() throws Exception {
        JsonNode po = orderedPo(supplier("通知改量工控", null), 10);
        long soId = soOf(po);
        receive(po, 10);
        long ob = ok(notice(soId, 10)).path("id").asLong();
        String url = OB + "/notice/" + ob;
        java.util.function.Function<Integer, Map<String, Object>> body = qty -> Map.of("forwarderId", forwarder,
                "items", List.of(Map.of("soItemId", soItem(soId), "quantity", qty)));
        assertEquals("A-1 最多可以出库 10 个", fail(call(json(put(url), write(body.apply(20))), admin)).path("message").asText());
        ok(call(json(put(url), write(body.apply(10))), admin));
        ok(call(json(put(url), write(body.apply(6))), admin));
        assertEquals("A-1 最多可以出库 10 个", fail(call(json(put(url), write(body.apply(11))), admin)).path("message").asText(),
                "减量后再增量，上限仍是 10");
        assertEquals(6, jdbc.queryForObject("select coalesce(sum(quantity), 0) from outbound_order_item where outbound_id = ? "
                + "and deleted_at is null", Integer.class, ob));
    }

    /** audit BUS-010：入库的货已被出库占用时不能冲销入库；其他入库仍够占用时可以冲销 */
    @Test
    void reverseReceipt_blockedWhileOutboundUsesTheGoods() throws Exception {
        JsonNode po = orderedPo(supplier("冲销占用工控", null), 10);
        long soId = soOf(po);
        long gr = jdbc.queryForObject("select id from purchase_receipt where shipment_id = ?", Long.class, receive(po, 10));
        JsonNode ob = ok(notice(soId, 10));
        ok(pack(ob, new int[] {40, 30, 20, 500, 10}));
        String msg = fail(call(json(post(GR + "/" + gr + "/reverse"), "{\"reason\":\"录错\"}"), admin)).path("message").asText();
        assertEquals("货物已被销售出库单 " + ob.path("obNo").asText() + " 占用，不能冲销；请先撤回或撤销这些出库", msg);
        assertEquals(1, jdbc.queryForObject("select status from purchase_receipt where id = ?", Integer.class, gr), "入库仍有效");

        // 两次入库 6 + 4，出库只占 4：冲销 6 件那张后仍够占用，可以冲销
        JsonNode po2 = orderedPo(supplier("分批入库工控", null), 10);
        long so2 = soOf(po2);
        long gr6 = jdbc.queryForObject("select id from purchase_receipt where shipment_id = ?", Long.class, receive(po2, 6));
        receive(po2, 4);
        ok(notice(so2, 4));
        ok(call(json(post(GR + "/" + gr6 + "/reverse"), "{\"reason\":\"录错\"}"), admin));
    }

    /** 取消订单后用同一 PI 重新转订单；newQty 不为空时先把 PI 改成这个数量。返回新订单的响应 */
    private JsonNode reconvert(long soId, Integer newQty) throws Exception {
        long pi = jdbc.queryForObject("select pi_id from sales_order where id = ?", Long.class, soId);
        ok(call(json(post(SO + "/" + soId + "/cancel"), write(Map.of("reason", "客户改单"))), admin));
        if (newQty != null) {
            JsonNode rev = ok(call(post(PI + "/" + pi + "/revise"), admin));
            Map<String, Object> b = saveBody(rev);
            item(b, 0).put("quantity", newQty);
            ok(savePi(pi, b));
            ok(send(pi));
        }
        return call(json(post(PI + "/" + pi + "/convert"), "{}"), admin);
    }

    /** audit BUS-005：订单取消重转后，原采购行上已入库的货跟着到新订单，新订单可以按实收出库 */
    @Test
    void reconvertedOrder_takesReceivedGoods() throws Exception {
        // 全部入库后重转：新订单可以出库 10 个
        JsonNode po = orderedPo(supplier("重转全入库工控", null), 10);
        receive(po, 10);
        long soB = ok(reconvert(soOf(po), null)).path("id").asLong();
        ok(notice(soB, 10));
        assertEquals(10, jdbc.queryForObject("select sum(qualified_qty) from purchase_receipt_item where so_item_id = ? and deleted_at is null",
                Integer.class, soItem(soB)), "入库行跟着到新订单");

        // 已入库 4 个，新订单只要 6 个：带货的采购行给新订单，剩余 4 个留在原需求
        JsonNode po2 = orderedPo(supplier("重转减量工控", null), 10);
        receive(po2, 4);
        long so2 = ok(reconvert(soOf(po2), 6)).path("id").asLong();
        assertEquals("A-1 最多可以出库 4 个", fail(notice(so2, 5)).path("message").asText());
        ok(notice(so2, 4));
        assertEquals(6, jdbc.queryForObject("select quantity from purchase_order_item where so_item_id = ? and deleted_at is null",
                Integer.class, soItem(so2)));

        // 已入库 8 个，新订单只要 6 个：多出的货无法自动分配，提示先处理
        JsonNode po3 = orderedPo(supplier("重转超量工控", null), 10);
        receive(po3, 8);
        String msg = fail(reconvert(soOf(po3), 6)).path("message").asText();
        assertTrue(msg.contains("已发货 8 个，新订单只要 6 个"), msg);
    }

    /** audit BUS-027：订单还有在仓库的销售出库单（待打包、已打包）时不能取消；撤回后可以取消 */
    @Test
    void cancelOrder_blockedWhileOutboundActive() throws Exception {
        JsonNode po = orderedPo(supplier("取消有出库工控", null), 3);
        long soId = soOf(po);
        receive(po, 3);
        JsonNode ob = ok(notice(soId, 3));
        assertEquals("订单还有未交货代的销售出库单 " + ob.path("obNo").asText() + "，请先撤回后再取消",
                fail(call(json(post(SO + "/" + soId + "/cancel"), write(Map.of("reason", "客户改单"))), admin)).path("message").asText());
        ok(call(json(post(OB + "/" + ob.path("id").asLong() + "/withdraw"), write(Map.of("reason", "改单"))), admin));
        ok(call(json(post(SO + "/" + soId + "/cancel"), write(Map.of("reason", "客户改单"))), admin));
    }

    /** audit BUS-027：已交货代的出库不拦取消；重转时随货改挂到新订单，新订单不会把已发出的货再算成可出库 */
    @Test
    void reconvertAfterHandOver_handedGoodsNotOutboundAgain() throws Exception {
        JsonNode po = orderedPo(supplier("交货代后重转工控", null), 10);
        long soA = soOf(po);
        receive(po, 10);
        JsonNode ob = ok(notice(soA, 4));
        ok(pack(ob, new int[] {40, 30, 20, 500, 4}));
        ok(handOver(List.of(ob.path("id").asLong()), "20"));
        long soB = ok(reconvert(soA, null)).path("id").asLong();
        assertEquals("A-1 最多可以出库 6 个", fail(notice(soB, 7)).path("message").asText());
        ok(notice(soB, 6));
        assertEquals(4, order(soB).path("items").get(0).path("goodsHanded").asInt(), "已交货代的 4 个算在新订单上");
    }

    // ---------------------------------------------------------------- 改货代（openspec feedback-1211）

    private JsonNode changeForwarder(long obId, long fwd, String reason) throws Exception {
        return call(json(put(OB + "/" + obId + "/forwarder"), write(Map.of("forwarderId", fwd, "reason", reason))), admin);
    }

    /** 某货代的货代仓 结存/预占 */
    private String stockOf(long fwd) {
        return jdbc.queryForObject("select concat(coalesce(sum(b.on_hand), 0), '/', coalesce(sum(b.reserved), 0)) from inv_balance b"
                + " join inv_warehouse w on w.id = b.warehouse_id where w.tenant_id = 0 and w.forwarder_id = ?", String.class, fwd);
    }

    private long forwarderOf(long obId) {
        return jdbc.queryForObject("select forwarder_id from outbound_order where id = ?", Long.class, obId);
    }

    /** 待打包、已打包、已交货代都能改；已交货代时快递单、货代仓库存跟着改；放进出运单后不能改 */
    @Test
    void changeForwarder_pendingPackedHanded_stockFollows_shipmentLocks() throws Exception {
        long other = forwarder("深圳中锦成", 5000);
        JsonNode po = orderedPo(supplier("华控自动化", null), 10);
        long soId = soOf(po);
        receive(po, 10);
        JsonNode ob = ok(notice(soId, 4));
        long obId = ob.path("id").asLong();

        assertEquals(other, ok(changeForwarder(obId, other, "选错了")).path("forwarderId").asLong(), "待打包可以改");
        assertEquals("新货代和当前货代相同", fail(changeForwarder(obId, other, "再改一次")).path("message").asText());
        assertEquals("请填写原因", fail(changeForwarder(obId, forwarder, " ")).path("message").asText());

        ok(pack(ob, new int[]{50, 40, 30, 1000, 4}));
        JsonNode packed = ok(changeForwarder(obId, forwarder, "客户改回捷运"));
        assertEquals(forwarder, packed.path("forwarderId").asLong(), "已打包可以改");
        assertEquals(2, packed.path("status").asInt());

        ok(handOver(List.of(obId), "30"));
        assertEquals("4/4", stockOf(forwarder));
        JsonNode handed = ok(changeForwarder(obId, other, "客户改用中锦成"));
        assertEquals(other, handed.path("forwarderId").asLong(), "已交货代可以改");
        assertEquals(3, handed.path("status").asInt());
        assertEquals("4/4", stockOf(other), "货调到新货代仓，仍预占给订单");
        assertEquals("0/0", stockOf(forwarder), "原货代仓清空");
        assertEquals(other, jdbc.queryForObject("select w.forwarder_id from courier_waybill w join outbound_order o on o.courier_waybill_id = w.id"
                + " where o.id = ?", Long.class, obId), "快递单寄往货代跟着改");
        boolean logged = false;
        for (JsonNode l : handed.path("logs")) {
            logged |= "改货代".equals(l.path("action").asText()) && l.path("content").asText().endsWith("客户改用中锦成");
        }
        assertTrue(logged, "单据日志记下改货代与原因：" + handed.path("logs"));
        assertTrue(obDetail(obId).path("forwarderLock").isMissingNode() || obDetail(obId).path("forwarderLock").isNull());

        long customerId = jdbc.queryForObject("select customer_id from outbound_order where id = ?", Long.class, obId);
        String shNo = ok(call(json(post(SH), write(Map.of("customerId", customerId, "forwarderId", other,
                "outboundIds", List.of(obId)))), admin)).path("shNo").asText();
        String lock = obDetail(obId).path("forwarderLock").asText();
        assertEquals("已放进出运单 " + shNo + "，先从出运单里移出再改货代", lock);
        assertEquals(lock, fail(changeForwarder(obId, forwarder, "又想改")).path("message").asText());
    }

    /** 合并打包组整组改；其他客户的指定货代不能用；快递上还有别的单、交货代月份已结账时不能改 */
    @Test
    void changeForwarder_groupTogether_otherCustomersForwarder_sharedWaybillAndClosedMonth() throws Exception {
        long c = customer("Hoorain HTF", "Bangladesh");
        long other = forwarder("深圳中锦成", 5000);
        long ob1 = newPending(c, "改货代一电子", 4);
        long ob2 = newPending(c, "改货代二电子", 2);
        ok(mergePack(List.of(ob1, ob2), List.of(box(50, 40, 30, "10.00", itemOf(ob1), 4, itemOf(ob2), 2))));
        ok(changeForwarder(ob1, other, "整组改"));
        assertEquals(other, forwarderOf(ob2), "合并打包组一起改");
        assertEquals(other, jdbc.queryForObject("select p.forwarder_id from outbound_pack p join outbound_order o on o.pack_id = p.id where o.id = ?",
                Long.class, ob1));

        long theirs = forwarder("别人的货代", 5000);
        jdbc.update("update supplier set customer_id = ? where id = ?", customer("ACROBOT", "Germany"), theirs);
        assertTrue(fail(changeForwarder(ob1, theirs, "选别人的")).path("message").asText().contains("是其他客户指定的货代"));

        long ob3 = newPending(c, "改货代三电子", 1);
        long ob4 = newPending(c, "改货代四电子", 1);
        ok(pack(obDetail(ob3), new int[]{10, 10, 10, 100, 1}));
        ok(pack(obDetail(ob4), new int[]{10, 10, 10, 100, 1}));
        ok(handOver(List.of(ob3, ob4), "20"));
        String shared = obDetail(ob3).path("forwarderLock").asText();
        assertEquals("快递 顺丰 SF1500 上还有 " + obNo(ob4) + "，请仓库先撤销交货代再改", shared);
        assertEquals(shared, fail(changeForwarder(ob3, other, "只改一张")).path("message").asText());
        assertEquals(forwarder, forwarderOf(ob3), "拦截时什么都不改");

        long ob5 = newPending(c, "改货代五电子", 1);
        ok(pack(obDetail(ob5), new int[]{10, 10, 10, 100, 1}));
        ok(handOver(List.of(ob5), "10"));
        String month = LocalDate.now().toString().substring(0, 7);
        jdbc.update("insert into inv_period (tenant_id, period_month, status) values (0, ?, 1)", month);
        try {
            String closed = obDetail(ob5).path("forwarderLock").asText();
            assertEquals("交货代在 " + month + "，库存已结账，先撤销结账再改", closed);
            assertEquals(closed, fail(changeForwarder(ob5, other, "月份已结账")).path("message").asText());
        } finally {
            jdbc.update("delete from inv_period where tenant_id = 0 and period_month = ?", month);
        }
    }

    // ---------------------------------------------------------------- 合并打包（openspec outbound-merge-pack）

    /** 客户 c 的一张待打包销售出库单（数量 qty，已入库） */
    private long newPending(long c, String supplierName, int qty) throws Exception {
        JsonNode po = orderedPo(c, supplier(supplierName, null), qty);
        receive(po, qty);
        return ok(notice(soOf(po), qty)).path("id").asLong();
    }

    private long itemOf(long obId) {
        return jdbc.queryForObject("select id from outbound_order_item where outbound_id = ? and deleted_at is null order by id limit 1",
                Long.class, obId);
    }

    private String obNo(long obId) {
        return jdbc.queryForObject("select ob_no from outbound_order where id = ?", String.class, obId);
    }

    /** 一箱：尺寸、毛重，以及「出库单行 ID, 数量」成对 */
    private static Map<String, Object> box(int l, int w, int h, String gross, long... itemQty) {
        List<Map<String, Object>> items = new ArrayList<>();
        for (int i = 0; i < itemQty.length; i += 2) {
            items.add(Map.of("outboundItemId", itemQty[i], "quantity", itemQty[i + 1]));
        }
        return Map.of("length", l, "width", w, "height", h, "grossWeight", gross, "items", items);
    }

    private JsonNode mergePack(List<Long> ids, List<Map<String, Object>> boxes) throws Exception {
        return call(json(post(OB + "/merge-pack"), write(Map.of("outboundIds", ids, "boxes", boxes))), keeper);
    }

    private JsonNode obDetail(long id) throws Exception {
        return ok(call(get(OB + "/" + id), keeper));
    }

    private JsonNode reason(String path, String reason, String token) throws Exception {
        return call(json(post(path), write(Map.of("reason", reason))), token);
    }

    /** 合并打包：混装、整组交快递与撤销、运费按箱按货值分到两张单、已交货代不能拆、拆开后单独打包 */
    @Test
    void mergePack_mixedBoxes_wholeGroupHandOver_freightSplit_split() throws Exception {
        long c = customer("Hoorain HTF", "Bangladesh");
        long ob1 = newPending(c, "合并一电子", 10);
        long ob2 = newPending(c, "合并二电子", 6);
        long ob3 = newPending(customer("ACROBOT", "Germany"), "合并三电子", 4);
        long i1 = itemOf(ob1);
        long i2 = itemOf(ob2);
        long i3 = itemOf(ob3);

        assertEquals("只能合并同一客户、同一货代的销售出库单",
                fail(mergePack(List.of(ob1, ob3), List.of(box(10, 10, 10, "1.00", i1, 10, i3, 4)))).path("message").asText());
        assertEquals(obNo(ob2) + " 的 A-1 还差 1 个没装箱", fail(mergePack(List.of(ob1, ob2),
                List.of(box(55, 40, 30, "30.00", i1, 10, i2, 2), box(40, 30, 30, "6.00", i2, 3)))).path("message").asText());

        JsonNode merged = ok(mergePack(List.of(ob1, ob2), List.of(box(55, 40, 30, "30.00", i1, 10, i2, 2), box(40, 30, 30, "6.00", i2, 4))));
        assertEquals(2, merged.size());
        JsonNode d1 = obDetail(ob1);
        assertEquals("已打包", d1.path("statusName").asText());
        assertEquals(2, d1.path("boxCount").asInt());
        assertEquals(obNo(ob2), d1.path("packMates").get(0).path("obNo").asText());
        assertEquals(2, d1.path("boxes").get(0).path("items").size(), "第 1 箱混装两张单的型号");
        assertEquals(obNo(ob2), d1.path("boxes").get(0).path("items").get(1).path("obNo").asText());
        JsonNode d2 = obDetail(ob2);
        assertEquals(2, d2.path("boxCount").asInt(), "同组的单显示整组的箱子");
        money("37.20", d2.path("chargeableWeight"));
        assertEquals(6, d2.path("items").get(0).path("packedQty").asInt(), "两箱里 ob2 的型号合计 6 个");
        assertEquals("仓库已经打包，不能撤回", fail(reason(OB + "/" + ob2 + "/withdraw", "x", admin)).path("message").asText());

        assertTrue(fail(handOver(List.of(ob1), "40")).path("message").asText().contains("合并打包了，要一起交货代"));
        ok(handOver(List.of(ob1, ob2), "40"));
        long waybill = jdbc.queryForObject("select courier_waybill_id from outbound_order where id = ?", Long.class, ob1);
        assertEquals(new BigDecimal("40.00"), allocated(1, waybill), "国内运费分摊合计等于实际运费");
        long box1 = jdbc.queryForObject("select min(id) from outbound_box where pack_id is not null and outbound_id = ? and deleted_at is null",
                Long.class, ob1);
        assertEquals(2, jdbc.queryForObject("select count(distinct outbound_id) from freight_allocation where source_type = 1 and source_id = ? "
                + "and box_id = ? and deleted_at is null", Integer.class, waybill, box1), "混装的箱子按货值分到两张单");
        assertEquals("已交货代，先撤销交货代才能拆开", fail(reason(OB + "/" + ob1 + "/split", "x", keeper)).path("message").asText());

        ok(reason(OB + "/" + ob2 + "/undo-hand-over", "快递单号录错", keeper));
        assertEquals(2, jdbc.queryForObject("select count(*) from outbound_order where id in (?, ?) and status = 2", Integer.class, ob1, ob2),
                "整组撤销交货代");
        assertEquals(BigDecimal.ZERO, allocated(1, waybill), "整票撤销后分摊作废");

        long packId = jdbc.queryForObject("select pack_id from outbound_order where id = ?", Long.class, ob1);
        JsonNode split = ok(reason(OB + "/" + ob1 + "/split", "客户要求分开发", keeper));
        assertEquals("待打包", split.path("statusName").asText());
        assertTrue(split.path("packId").isNull() || split.path("packId").isMissingNode(), split.toString());
        assertEquals("待打包", obDetail(ob2).path("statusName").asText(), "同组的单一起回到待打包");
        assertEquals(0, jdbc.queryForObject("select count(*) from outbound_box where pack_id = ? and deleted_at is null", Integer.class, packId),
                "原来的箱子作废");
        assertEquals(2, jdbc.queryForObject("select status from outbound_pack where id = ?", Integer.class, packId));
        assertEquals("已打包", ok(pack(obDetail(ob2), new int[] {20, 20, 20, 500, 6})).path("statusName").asText(), "拆开后可以单独打包");
    }

    /** 合并打包的单整组放进出运单；「每张订单各一组」时同组订单合成一组；箱子只算一次 */
    @Test
    void mergePack_shipmentWholeGroup_docsPerOrderMerged() throws Exception {
        long c = customer("Hoorain HTF", "Bangladesh");
        long ob1 = newPending(c, "出运一电子", 2);
        long ob2 = newPending(c, "出运二电子", 3);
        long ob3 = newPending(c, "出运三电子", 1);
        ok(mergePack(List.of(ob1, ob2), List.of(box(30, 30, 30, "5.00", itemOf(ob1), 2, itemOf(ob2), 3))));
        ok(pack(obDetail(ob3), new int[] {10, 10, 10, 100, 1}));
        ok(handOver(List.of(ob1, ob2, ob3), "30"));

        JsonNode partial = call(json(post(SH), write(Map.of("customerId", c, "forwarderId", forwarder, "outboundIds", List.of(ob1, ob3)))), admin);
        assertTrue(partial.path("message").asText().contains("要放在同一张出运单"), partial.toString());
        long shId = ok(call(json(post(SH), write(Map.of("customerId", c, "forwarderId", forwarder,
                "outboundIds", List.of(ob1, ob2, ob3)))), admin)).path("id").asLong();
        assertEquals(2, ok(call(get(SH + "/" + shId), admin)).path("boxCount").asInt(), "合并打包的箱子只算一次");

        ok(call(json(post(SH + "/" + shId + "/docs"), write(Map.of("mode", "PER_ORDER"))), admin));
        List<String> groups = jdbc.queryForList("select so_ids from shipment_doc_group where logistics_id = ? and status = 1 order by id",
                String.class, shId);
        assertEquals(2, groups.size(), "三张订单：合并打包的两张合成一组，另一张一组：" + groups);
        assertTrue(groups.stream().anyMatch(g -> g.contains(",")), groups.toString());
    }

    /** 两个请求同时合并同一批单：按 ID 顺序加锁，后到的读到已打包而被拒绝，只组成一个合并打包组 */
    @Test
    void mergePack_concurrent_onlyOneWins() throws Exception {
        long c = customer("Hoorain HTF", "Bangladesh");
        long ob1 = newPending(c, "并发一电子", 2);
        long ob2 = newPending(c, "并发二电子", 2);
        List<Map<String, Object>> boxes = List.of(box(20, 20, 20, "2.00", itemOf(ob1), 2, itemOf(ob2), 2));
        java.util.concurrent.Callable<JsonNode> merge = () -> mergePack(List.of(ob1, ob2), boxes);
        java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(2);
        try {
            List<java.util.concurrent.Future<JsonNode>> fs = pool.invokeAll(List.of(merge, merge));
            int okCount = 0;
            for (java.util.concurrent.Future<JsonNode> f : fs) {
                JsonNode r = f.get(30, java.util.concurrent.TimeUnit.SECONDS);
                if (r.path("code").asInt() == 0) {
                    okCount++;
                } else {
                    assertTrue(r.path("message").asText().contains("不是待打包"), r.toString());
                }
            }
            assertEquals(1, okCount, "只有一个请求合并成功");
        } finally {
            pool.shutdown();
        }
        assertEquals(1, jdbc.queryForObject("select count(distinct pack_id) from outbound_order where id in (?, ?)", Integer.class, ob1, ob2));
        assertEquals(1, jdbc.queryForObject("select count(*) from outbound_box where pack_id is not null and outbound_id = ? and deleted_at is null",
                Integer.class, ob1), "只有一组箱子");
    }
}
