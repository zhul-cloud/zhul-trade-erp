package com.zhul.erp.modules.delivery;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.modules.delivery.service.CustomerDocJobs;
import com.zhul.erp.modules.sales.SalesContractSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockMultipartFile;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** spec sales/delivery-followup（openspec sales-shipping-workbench）：交付跟进的到货、发货、箱照与导出 */
class DeliveryContractTest extends SalesContractSupport {

    private static final String API = "/api/v1/sales/delivery";
    private static final String SHIP = "/api/v1/purchase/shipments";
    private static final String GR = "/api/v1/warehouse/receipts";
    private static final String OB = "/api/v1/logistics/outbounds";
    private static final long KEEPER = 99000041L;

    @Autowired private CustomerDocJobs jobs;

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
        long f = supplier("深圳捷运", null);
        jdbc.update("update supplier set supplier_type = 3, volume_divisor = 5000 where id = ?", f);
        forwarder = f;
    }

    @AfterEach
    void cleanup() {
        jdbc.update("delete from notification where tenant_id = 0 and node_code like 'CUSTOMER_DOC%'");
        jdbc.update("delete from account where id = ?", KEEPER);
        jdbc.update("delete from user_basic where id = ?", KEEPER);
        jdbc.update("delete from delivery_doc_photo where tenant_id = 0");
        jdbc.update("delete from media_item where tenant_id = 0 and note = 'it-doc-photo'");
    }

    // ---------------------------------------------------------------- 到货

    @Test
    void arrival_newGoods_exportSavesBuffer_thenTold_thenNewAgain() throws Exception {
        JsonNode po = orderedPo(supplier("华控自动化", null), 10);
        long soId = soOf(po);
        LocalDate ship = LocalDate.now().plusDays(5);
        jdbc.update("update purchase_order set expected_ship_date = ? where id = ?", ship, po.path("id").asLong());
        receive(po, 6);

        JsonNode page = ok(call(json(post(API + "/arrivals/page"), "{\"status\":1}"), admin));
        JsonNode row = find(page.path("records"), "soId", soId);
        assertEquals(10, row.path("totalQty").asInt());
        assertEquals(6, row.path("arrivedQty").asInt());
        assertEquals(6, row.path("newQty").asInt(), "从没导出过：已到的都算新到");
        assertEquals(1, row.path("partialCount").asInt());
        assertTrue(page.path("statusCounts").path("1").asLong() >= 1);

        JsonNode d = ok(call(get(API + "/arrivals/" + soId), admin));
        JsonNode line = d.path("lines").get(0);
        assertEquals(4, line.path("pending").asInt());
        int transit = jdbc.queryForObject("select coalesce(max(config_value), '3') from sys_config where config_key = 'purchase.transit.default-days'"
                + " and tenant_id = 0", Integer.class);
        assertEquals(ship.plusDays(transit).toString(), line.path("baseDate").asText(), "已下单未发：预计发货日期 + 默认运输天数");
        assertTrue(line.path("basis").asText().startsWith("已下单"), line.path("basis").asText());

        String body = write(Map.of("lines", List.of(Map.of("soItemId", line.path("soItemId").asLong(), "bufferDays", 3))));
        JsonNode rec = export("/arrivals/" + soId, body);
        assertNotNull(rec.path("xlsxAttachmentId").asText(null), "Excel 一定有");
        if (!rec.path("hasPdf").asBoolean()) {
            assertFalse(rec.path("error").asText("").isEmpty(), "PDF 没生成时说明原因");
        }
        assertEquals("已到 0/1 个型号 · 6 件", rec.path("summary").asText());
        String snapshot = jdbc.queryForObject("select snapshot from customer_doc_export where id = ?", String.class, rec.path("id").asLong());
        assertFalse(snapshot.toLowerCase().contains("price") || snapshot.contains("amount"), "清单不含价格：" + snapshot);
        assertTrue(snapshot.contains(ship.plusDays(transit + 3L).toString()), "给客户的日期 = 推算日期 + 风险天数：" + snapshot);
        // 文件可以按订单数据范围下载
        ok(call(get("/api/v1/attachments/" + rec.path("xlsxAttachmentId").asLong() + "/url"), admin));
        assertEquals(1L, jdbc.queryForObject("select count(*) from document_log where doc_type = 'SO' and doc_id = ? and action = '导出到货清单'",
                Long.class, soId));

        JsonNode again = ok(call(get(API + "/arrivals/" + soId), admin));
        assertEquals(3, again.path("lines").get(0).path("bufferDays").asInt(), "风险天数在导出时保存，下次带出");
        assertEquals(1, again.path("exports").size());
        assertEquals(2, find(ok(call(json(post(API + "/arrivals/page"), "{}"), admin)).path("records"), "soId", soId)
                .path("status").asInt(), "导出后没有新到：已告知");

        receive(po, 2);
        JsonNode after = find(ok(call(json(post(API + "/arrivals/page"), "{}"), admin)).path("records"), "soId", soId);
        assertEquals(1, after.path("status").asInt(), "又到了货：回到有新到货");
        assertEquals(2, after.path("newQty").asInt());
    }

    @Test
    void arrival_bufferOutOfRange_rejected() throws Exception {
        JsonNode po = orderedPo(supplier("华控自动化", null), 5);
        long soId = soOf(po);
        String body = write(Map.of("lines", List.of(Map.of("soItemId", soItem(soId), "bufferDays", 91))));
        assertFalse(call(json(post(API + "/arrivals/" + soId + "/export"), body), admin).path("code").asText().equals("0"));
        assertEquals(0L, jdbc.queryForObject("select count(*) from customer_doc_export where so_id = ?", Long.class, soId));
    }

    // ---------------------------------------------------------------- 后台导出（openspec feedback-1215）

    @Test
    void export_background_notifiesExporter_seenMarksRead() throws Exception {
        JsonNode po = orderedPo(supplier("华控自动化", null), 5);
        long soId = soOf(po);
        receive(po, 5);
        long id = export("/arrivals/" + soId, "{}").path("id").asLong();
        String notice = "select count(*) from notification where merge_key = ? and node_code = 'CUSTOMER_DOC_READY' and read_at is null";
        // 通知在记录标为完成之后发出
        for (int i = 0; i < 50 && jdbc.queryForObject(notice, Long.class, String.valueOf(id)) == 0; i++) {
            Thread.sleep(100);
        }
        Map<String, Object> n = jdbc.queryForMap("select * from notification where merge_key = ? and node_code like 'CUSTOMER_DOC%'", String.valueOf(id));
        assertEquals("/sales/delivery?tab=arrival&open=" + soId, n.get("link"));
        Object operator = jdbc.queryForObject("select operator_id from customer_doc_export where id = ?", Long.class, id);
        assertEquals(operator, ((Number) n.get("recipient_id")).longValue(), "发给导出人自己");
        assertEquals(operator, jdbc.queryForObject("select operator_id from document_log where doc_type = 'SO' and doc_id = ?"
                + " and action = '导出到货清单'", Long.class, soId), "后台线程里操作人仍是导出人");
        ok(call(json(post(API + "/exports/" + id + "/seen"), "{}"), admin));
        assertEquals(0L, jdbc.queryForObject(notice, Long.class, String.valueOf(id)));
    }

    @Test
    void export_interruptedByRestart_failed_notCountedAsTold() throws Exception {
        JsonNode po = orderedPo(supplier("华控自动化", null), 5);
        long soId = soOf(po);
        receive(po, 5);
        jdbc.update("insert into customer_doc_export (tenant_id, doc_kind, so_id, outbound_id, summary, arrived_qty, has_pdf, status, operator_id)"
                + " values (0, 1, ?, 0, '已到 1/1 个型号 · 5 件', 5, 0, 1, ?)", soId, KEEPER);
        long id = jdbc.queryForObject("select max(id) from customer_doc_export where so_id = ?", Long.class, soId);
        assertEquals(1, find(ok(call(json(post(API + "/arrivals/page"), "{}"), admin)).path("records"), "soId", soId)
                .path("status").asInt(), "还在生成：客户没收到，仍是有新到货");

        com.zhul.erp.framework.tenant.TenantContext.clear();
        jobs.failInterrupted();

        JsonNode rec = ok(call(get(API + "/exports/" + id), admin));
        assertEquals(3, rec.path("status").asInt());
        assertTrue(rec.path("error").asText().contains("重启"), rec.toString());
        assertEquals(1, find(ok(call(json(post(API + "/arrivals/page"), "{}"), admin)).path("records"), "soId", soId)
                .path("status").asInt());
        String soNo = jdbc.queryForObject("select so_no from sales_order where id = ?", String.class, soId);
        assertEquals("到货清单 " + soNo, jdbc.queryForObject("select biz_no from notification where merge_key = ? and node_code = 'CUSTOMER_DOC_FAILED'",
                String.class, String.valueOf(id)));
    }

    // ---------------------------------------------------------------- 发货

    @Test
    void shipping_remaining_photosKeptWhenBoxUnchanged_droppedWhenChanged() throws Exception {
        JsonNode po = orderedPo(supplier("华控自动化", null), 10);
        long soId = soOf(po);
        receive(po, 10);
        JsonNode ob = ok(notice(soId, 6));
        long obId = ob.path("id").asLong();
        ok(pack(ob, new int[] {40, 30, 30, 600, 3}, new int[] {40, 30, 20, 500, 3}));

        JsonNode row = find(ok(call(json(post(API + "/shipments/page"), "{\"status\":1}"), admin)).path("records"), "outboundId", obId);
        assertEquals(2, row.path("boxCount").asInt());
        assertEquals(0, row.path("photoBoxCount").asInt());
        assertFalse(row.path("groupPhoto").asBoolean());

        long photo = upload();
        JsonNode d = ok(call(json(post(API + "/shipments/" + obId + "/photos"),
                write(Map.of("attachmentIds", List.of(photo), "slot", 1, "boxNo", 2))), admin));
        assertEquals(photo, d.path("boxes").get(1).path("photos").get(0).path("attachmentId").asLong());
        assertEquals(0, d.path("unassigned").size());
        JsonNode item = d.path("items").get(0);
        assertEquals(10, item.path("ordered").asInt());
        assertEquals(6, item.path("thisQty").asInt());
        assertEquals(6, item.path("shippedToDate").asInt());
        assertEquals(4, item.path("remaining").asInt());
        assertEquals(0, new BigDecimal("0.060").compareTo(d.path("volume").decimalValue()), "40×30×30 + 40×30×20 = 0.060 m³");

        export("/shipments/" + obId, "{}");
        assertEquals(2, find(ok(call(json(post(API + "/shipments/page"), "{}"), admin)).path("records"), "outboundId", obId)
                .path("status").asInt(), "导出后为已发清单");

        // 仓库重新打包、箱子没变：箱照保留（仓库提交时带上已有照片）
        Thread.sleep(1100);
        ok(packWithPhotos(ob, List.of(photo), new int[] {40, 30, 30, 600, 3}, new int[] {40, 30, 20, 500, 3}));
        JsonNode same = ok(call(get(API + "/shipments/" + obId), admin));
        assertEquals(1, same.path("boxes").get(1).path("photos").size(), "第 2 箱没变，箱照保留");
        JsonNode repacked = find(ok(call(json(post(API + "/shipments/page"), "{}"), admin)).path("records"), "outboundId", obId);
        assertTrue(repacked.path("repackedAfterExport").asBoolean());
        assertEquals(1, repacked.path("status").asInt(), "导出后又重新打包：回到待发清单");

        // 第 2 箱改了重量：箱照回到未归箱
        ok(packWithPhotos(ob, List.of(photo), new int[] {40, 30, 30, 600, 3}, new int[] {40, 30, 20, 550, 3}));
        JsonNode changed = ok(call(get(API + "/shipments/" + obId), admin));
        assertEquals(0, changed.path("boxes").get(1).path("photos").size());
        assertEquals(photo, changed.path("unassigned").get(0).path("attachmentId").asLong());

        // 业务员又传了一张合照；仓库还开着旧的打包页（只看到第一张）保存：业务员新传的保留
        long photo2 = upload();
        ok(call(json(post(API + "/shipments/" + obId + "/photos"),
                write(Map.of("attachmentIds", List.of(photo2), "slot", 2))), admin));
        ok(packWithPhotos(ob, List.of(photo), List.of(photo), new int[] {40, 30, 30, 600, 3}, new int[] {40, 30, 20, 550, 3}));
        assertEquals(photo2, ok(call(get(API + "/shipments/" + obId), admin)).path("groupPhotos").get(0).path("attachmentId").asLong(),
                "仓库打开打包页时没看到的照片不删");
        // 仓库看到了这张又删掉：照删
        ok(packWithPhotos(ob, List.of(photo), List.of(photo, photo2), new int[] {40, 30, 30, 600, 3}, new int[] {40, 30, 20, 550, 3}));
        assertEquals(0, ok(call(get(API + "/shipments/" + obId), admin)).path("groupPhotos").size());

        // 第二批：累计已发 10，剩余 0
        JsonNode ob2 = ok(notice(soId, 4));
        ok(pack(ob2, new int[] {30, 30, 30, 400, 4}));
        JsonNode second = ok(call(get(API + "/shipments/" + ob2.path("id").asLong()), admin)).path("items").get(0);
        assertEquals(4, second.path("thisQty").asInt());
        assertEquals(10, second.path("shippedToDate").asInt());
        assertEquals(0, second.path("remaining").asInt());
    }

    @Test
    void shipping_pendingOutbound_notListed() throws Exception {
        JsonNode po = orderedPo(supplier("华控自动化", null), 4);
        long soId = soOf(po);
        receive(po, 4);
        long obId = ok(notice(soId, 4)).path("id").asLong();
        JsonNode page = ok(call(json(post(API + "/shipments/page"), "{}"), admin));
        for (JsonNode r : page.path("records")) {
            assertFalse(r.path("outboundId").asLong() == obId, "还没打包的不列出");
        }
        assertFalse(call(get(API + "/shipments/" + obId), admin).path("code").asText().equals("0"));
    }

    // ---------------------------------------------------------------- 清单照片可选（openspec feedback-1215）

    @Test
    void docPhotos_autoThenPicked_unavailableSkipped_restoreAuto_shippingProductPhotos() throws Exception {
        JsonNode po = orderedPo(supplier("华控自动化", null), 10);
        long soId = soOf(po);
        long soItemId = soItem(soId);
        receive(po, 10);
        long m1 = marketing(soItemId);
        long m2 = marketing(soItemId);
        long m3 = marketing(soItemId);
        String base = API + "/arrivals/" + soId + "/items/" + soItemId;

        JsonNode line = ok(call(get(API + "/arrivals/" + soId), admin)).path("lines").get(0);
        assertEquals("AUTO", line.path("photoMode").asText());
        assertEquals("营销实拍", line.path("photoSource").asText());
        assertEquals(3, line.path("photos").size(), "没有验货图：取营销实拍（最多 4 张）");
        JsonNode cand = ok(call(get(base + "/photo-candidates"), admin));
        JsonNode group = cand.path("groups").get(0);
        assertEquals("营销实拍", group.path("name").asText());
        assertEquals(3, group.path("photos").size());
        assertTrue(group.path("photos").get(0).path("auto").asBoolean(), "自动带的标出来");

        // 换图：只要第 3 张和第 1 张，按这个顺序
        JsonNode d = ok(call(json(put(base + "/photos"), write(Map.of("refs", List.of("m" + m3, "m" + m1)))), admin));
        line = d.path("lines").get(0);
        assertEquals("MANUAL", line.path("photoMode").asText());
        assertEquals("m" + m3, line.path("photos").get(0).path("ref").asText());
        assertEquals("m" + m1, line.path("photos").get(1).path("ref").asText());

        // 第 1 张改为仅内部：跳过并提示
        jdbc.update("update media_item set can_send = 0 where id = ?", m1);
        line = ok(call(get(API + "/arrivals/" + soId), admin)).path("lines").get(0);
        assertEquals(1, line.path("photos").size());
        assertEquals(1, line.path("photoUnavailable").asInt());
        JsonNode rec = export("/arrivals/" + soId, "{}");
        String snapshot = jdbc.queryForObject("select snapshot from customer_doc_export where id = ?", String.class, rec.path("id").asLong());
        assertTrue(snapshot.contains("\"m" + m3 + "\""), snapshot);
        assertFalse(snapshot.contains("\"m" + m1 + "\""), "不可用的不进清单：" + snapshot);

        // 不属于这个型号的图、超过 4 张都不行
        assertFalse(call(json(put(base + "/photos"), write(Map.of("refs", List.of("m999999999")))), admin).path("code").asText().equals("0"));
        assertEquals(400, perform(json(put(base + "/photos"), write(Map.of("refs", List.of("m1", "m2", "m3", "m4", "m5")))), admin)
                .getStatus());

        // 恢复自动
        line = ok(call(json(put(base + "/photos"), "{\"auto\":true}"), admin)).path("lines").get(0);
        assertEquals("AUTO", line.path("photoMode").asText());
        assertEquals(2, line.path("photos").size(), "自动带可发客户的两张");

        // 发货清单：型号汇总附商品图，导出在 Item Summary 后
        JsonNode ob = ok(notice(soId, 6));
        long obId = ob.path("id").asLong();
        ok(pack(ob, new int[] {40, 30, 30, 600, 6}));
        String sb = API + "/shipments/" + obId + "/items/" + soItemId;
        assertEquals(0, ok(call(get(API + "/shipments/" + obId), admin)).path("items").get(0).path("photos").size(), "没选过不附商品图");
        assertEquals("AUTO", ok(call(get(sb + "/photo-candidates"), admin)).path("mode").asText());
        JsonNode sd = ok(call(json(put(sb + "/photos"), write(Map.of("refs", List.of("m" + m2)))), admin));
        assertEquals("m" + m2, sd.path("items").get(0).path("photos").get(0).path("ref").asText());
        JsonNode srec = export("/shipments/" + obId, "{}");
        String ss = jdbc.queryForObject("select snapshot from customer_doc_export where id = ?", String.class, srec.path("id").asLong());
        assertTrue(ss.contains("productPhotos") && ss.contains("\"m" + m2 + "\""), ss);
    }

    /** 这个型号一张可发客户的营销实拍（素材库登记），返回素材 ID */
    private long marketing(long soItemId) throws Exception {
        long a = upload();
        Map<String, Object> i = jdbc.queryForMap("select brand, model from sales_order_item where id = ?", soItemId);
        String brand = String.valueOf(i.get("brand"));
        String model = String.valueOf(i.get("model"));
        jdbc.update("insert into media_item (tenant_id, asset_key, brand, model, category, kind, source_table, source_id, can_send, note) "
                        + "values (0, ?, ?, ?, 9, 1, 'biz_attachment', ?, 1, 'it-doc-photo')",
                com.zhul.erp.modules.media.service.MediaIndexer.key(brand, model), brand, model, a);
        return jdbc.queryForObject("select max(id) from media_item where tenant_id = 0 and note = 'it-doc-photo'", Long.class);
    }

    // ---------------------------------------------------------------- 造数

    /** 提交导出并等后台生成完，返回完成后的记录 */
    private JsonNode export(String doc, String body) throws Exception {
        JsonNode rec = ok(call(json(post(API + doc + "/export"), body), admin));
        assertEquals(1, rec.path("status").asInt(), "马上返回，状态为生成中");
        for (int i = 0; i < 600; i++) {
            JsonNode now = ok(call(get(API + "/exports/" + rec.path("id").asLong()), admin));
            if (now.path("status").asInt() != 1) {
                assertEquals(2, now.path("status").asInt(), now.toString());
                return now;
            }
            Thread.sleep(200);
        }
        throw new AssertionError("清单两分钟还没生成完：" + rec);
    }

    private JsonNode orderedPo(long supplierId, int qty) throws Exception {
        long c = customer("Hoorain HTF", "Bangladesh");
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

    private void receive(JsonNode po, int qty) throws Exception {
        long poItem = po.path("items").get(0).path("id").asLong();
        long sid = ok(call(json(post(SHIP), write(Map.of("poId", po.path("id").asLong(), "shipDate", LocalDate.now().toString(),
                "items", List.of(Map.of("poItemId", poItem, "quantity", qty))))), lin)).path("shipment").path("id").asLong();
        long item = ok(call(get(GR + "/shipments/" + sid), keeper)).path("shipment").path("items").get(0).path("id").asLong();
        ok(call(json(post(GR), write(Map.of("shipmentId", sid, "receivedDate", LocalDate.now().toString(),
                "items", List.of(Map.of("shipmentItemId", item, "receivedQty", qty, "qualifiedQty", qty))))), keeper));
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

    private JsonNode pack(JsonNode ob, int[]... boxes) throws Exception {
        return packWithPhotos(ob, List.of(), boxes);
    }

    /** 每箱 {长, 宽, 高, 毛重×100, 数量} */
    private JsonNode packWithPhotos(JsonNode ob, List<Long> photos, int[]... boxes) throws Exception {
        return packWithPhotos(ob, photos, null, boxes);
    }

    /** known：仓库打开打包页时看到的照片 */
    private JsonNode packWithPhotos(JsonNode ob, List<Long> photos, List<Long> known, int[]... boxes) throws Exception {
        long item = ob.path("items").get(0).path("id").asLong();
        List<Map<String, Object>> list = new ArrayList<>();
        for (int[] b : boxes) {
            list.add(Map.of("length", b[0], "width", b[1], "height", b[2], "grossWeight", BigDecimal.valueOf(b[3], 2),
                    "items", List.of(Map.of("outboundItemId", item, "quantity", b[4]))));
        }
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("boxes", list);
        body.put("attachmentIds", photos);
        if (known != null) {
            body.put("knownAttachmentIds", known);
        }
        return call(json(put(OB + "/" + ob.path("id").asLong() + "/pack"), write(body)), keeper);
    }

    private long upload() throws Exception {
        return ok(call(multipart("/api/v1/attachments").file(new MockMultipartFile("file", "箱照.png", "image/png", PNG))
                .param("ownerType", "PACKING"), admin)).path("id").asLong();
    }

    private static JsonNode find(JsonNode rows, String key, long id) {
        for (JsonNode r : rows) {
            if (r.path(key).asLong() == id) {
                return r;
            }
        }
        throw new AssertionError("没找到 " + key + "=" + id + "：" + rows);
    }
}
