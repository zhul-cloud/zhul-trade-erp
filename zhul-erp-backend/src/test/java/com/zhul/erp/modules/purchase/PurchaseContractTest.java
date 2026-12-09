package com.zhul.erp.modules.purchase;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.modules.sales.SalesContractSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import org.springframework.mock.web.MockMultipartFile;

import java.time.LocalDate;
import java.util.ArrayList;
import java.math.BigDecimal;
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

/** spec purchase/purchase-requirement、purchase/purchase-order 与 sales/sales-order 的采购联动 */
class PurchaseContractTest extends SalesContractSupport {

    private static final int MENU_REQ = 100087;
    private static final int MENU_PO = 100088;
    private static final int[] BUTTONS = {110187, 110188, 110189, 110190};

    private String lin;

    @BeforeEach
    void buyers() {
        for (int id : new int[] {MENU_REQ, MENU_PO, BUTTONS[0], BUTTONS[2], BUTTONS[3]}) {
            jdbc.update("insert into role_resource (role_code, resource_id, resource_code) values (?, ?, '')", BUYER_ROLE, id);
        }
        lin = token("it_lin");
    }

    /** 报价行的采购成本价取自某位采购的回价：供应商或电商店铺 */
    private void costFrom(long quotationItemId, long purchaser, Long supplierId, Integer channel, String shopName) {
        long inquiryItem = jdbc.queryForObject("select inquiry_item_id from quotation_item where id = ?", Long.class, quotationItemId);
        jdbc.update("insert into sourcing_quote (tenant_id, inquiry_item_id, quoted_by, supplier_id, channel, shop_name) values (0, ?, ?, ?, ?, ?)",
                inquiryItem, purchaser, supplierId, channel == null ? 4 : channel, shopName == null ? "" : shopName);
        long quote = jdbc.queryForObject("select max(id) from sourcing_quote where inquiry_item_id = ?", Long.class, inquiryItem);
        jdbc.update("update quotation_item set cost_quote_id = ? where id = ?", quote, quotationItemId);
    }

    /** 一张 PI 转成订单：每行的成本价回价来自 supplier，询价人为林熙 */
    private JsonNode orderFrom(Long supplierId, L... lines) throws Exception {
        long c = customer("ACROBOT", "India");
        List<Long> items = quotationItemIds(quotation(c, 2, "USD", null, lines));
        for (Long i : items) {
            costFrom(i, BUYER_LIN, supplierId, null, null);
        }
        long pi = sentPi(items, null);
        ok(uploadSlip(pi, "1.00", "2026-10-07", admin));
        return ok(call(json(post(PI + "/" + pi + "/convert"), "{}"), admin));
    }

    private static boolean absent(JsonNode n) {
        return n.isMissingNode() || n.isNull();
    }

    private long piOf(JsonNode so) {
        return so.path("piId").asLong();
    }

    private List<Long> drafts(long supplierId) {
        return jdbc.queryForList("select id from purchase_order where tenant_id = 0 and supplier_id = ? and status = 1 and deleted_at is null order by id",
                Long.class, supplierId);
    }

    private JsonNode order(long id) throws Exception {
        return ok(call(get(SO + "/" + id), admin));
    }

    // ---------------------------------------------------------------- 自动生成草稿

    @Test
    void autoDraft_mergesAcrossOrders_numberOnConfirm_newDraftAfterConfirm() throws Exception {
        long sup = supplier("华控自动化", "[{\"percent\":100,\"trigger\":1,\"days\":0}]");
        JsonNode so1 = orderFrom(sup, l("A-1", 2, "1000", "200"));
        JsonNode so2 = orderFrom(sup, l("C-1", 1, "500", "100"));
        List<Long> d = drafts(sup);
        assertEquals(1, d.size(), "同一采购员对同一供应商的草稿跨订单合并");
        JsonNode po = po(d.get(0), admin);
        assertEquals(2, po.path("items").size());
        assertTrue(absent(po.path("poNo")), "草稿没有编号");
        money("1000.00", po.path("items").get(0).path("unitPrice"));
        money("0.00", po.path("items").get(0).path("bargainAmount"));
        money("1000.00", po.path("items").get(0).path("targetPrice"));
        assertEquals("全额预付", po.path("paymentTermsText").asText(), "付款条件取供应商默认");
        assertEquals("林熙", po.path("purchaserName").asText());
        assertEquals("待采购", order(so1.path("id").asLong()).path("progressName").asText(), "草稿不推进订单进度");

        // 删掉的草稿不占号；确认时才分配编号
        long other = supplier("驰拓电气", null);
        long tmp = moveFirstLine(other, so2);
        ok(call(delete(PO + "/" + tmp), admin));
        // C-1 被改走的草稿删掉后回到需求池，原草稿只剩 A-1；没有目标价的行仍须填单价
        jdbc.update("update purchase_order_item set unit_price = null where po_id = ?", d.get(0));
        assertEquals("还有 1 行没填单价", fail(confirmPo(d.get(0), admin)).path("message").asText());
        JsonNode confirmed = priceAndConfirm(d.get(0), "800", admin);
        assertEquals("FWPO" + today() + "001", confirmed.path("poNo").asText());
        assertEquals("已下单", order(so1.path("id").asLong()).path("progressName").asText());
        assertEquals("待采购", order(so2.path("id").asLong()).path("progressName").asText(), "C-1 还在需求池");

        orderFrom(sup, l("E-1", 1, "300", "60"));
        assertEquals(1, drafts(sup).size(), "已下单的不再追加，另起一张草稿");
        assertFalse(drafts(sup).contains(d.get(0)));
    }

    /** 把订单第一条需求所在的草稿行改到另一家供应商，得到一张新草稿 */
    private long moveFirstLine(long supplierId, JsonNode so) throws Exception {
        long reqId = requirementIds(so.path("id").asLong()).get(0);
        long draft = jdbc.queryForObject("select po_id from purchase_order_item where requirement_id = ? and deleted_at is null", Long.class, reqId);
        JsonNode moved = ok(call(json(post(PO + "/" + draft + "/move"), write(Map.of("itemIds", List.of(itemOf(draft, reqId)), "supplierId", supplierId))), admin));
        return moved.asLong();
    }

    private long itemOf(long poId, long reqId) {
        return jdbc.queryForObject("select id from purchase_order_item where po_id = ? and requirement_id = ? and deleted_at is null", Long.class, poId, reqId);
    }

    /** 一张 PI 转成订单：第一行回价来自淘宝店铺（询价人林熙），第二行没有回价 */
    private JsonNode shopOrder(String shop) throws Exception {
        long c = customer("Nordic", "Sweden");
        List<Long> items = quotationItemIds(quotation(c, 2, "USD", null, l("F-1", 2, "100", "30"), l("G-1", 1, "50", "20")));
        costFrom(items.get(0), BUYER_LIN, null, 1, shop);
        long pi = sentPi(items, null);
        ok(uploadSlip(pi, "1.00", "2026-10-07", admin));
        return ok(call(json(post(PI + "/" + pi + "/convert"), "{}"), admin));
    }

    private List<Long> shopDrafts(String shop) {
        return jdbc.queryForList("select id from purchase_order where tenant_id = 0 and channel = 1 and shop_name = ? and status = 1 "
                + "and deleted_at is null order by id", Long.class, shop);
    }

    @Test
    void defaultPrice_equalsTargetEvenWithInvoice_categoryShown() throws Exception {
        long sup = supplier("华控自动化", null);
        orderFrom(sup, l("A-1", 2, "1000", "200"));
        long id = drafts(sup).get(0);
        Map<String, Object> body = poBody(po(id, admin), null);
        body.put("invoiceRequired", true);
        body.put("taxPoint", 3);
        assertEquals("请填写预计开票日期", fail(savePo(id, body, admin)).path("message").asText());
        body.put("expectedInvoiceDate", LocalDate.now().plusDays(7).toString());
        ok(savePo(id, body, admin));
        orderFrom(sup, l("C-1", 1, "500", "100"));
        JsonNode po = po(id, admin);
        money("500.00", po.path("items").get(1).path("unitPrice"));
        money("500.00", po.path("items").get(1).path("netPriceCny"));
        money("0.00", po.path("items").get(1).path("bargainAmount"));
        long reqId = po.path("items").get(0).path("requirementId").asLong();
        jdbc.update("update purchase_requirement set category = 'PLC' where id = ?", reqId);
        assertEquals("PLC", po(id, admin).path("items").get(0).path("category").asText(), "详情行显示品类");
    }

    @Test
    void shopSourceAutoDraft_unplannedStaysInPool_generateByShop_noContract() throws Exception {
        JsonNode so = shopOrder("工控优选店");
        List<Long> reqs = requirementIds(so.path("id").asLong());
        List<Long> d = shopDrafts("工控优选店");
        assertEquals(1, d.size(), "店铺来源的需求也自动出草稿，不用先建供应商");
        JsonNode po = po(d.get(0), admin);
        assertTrue(po.path("shop").asBoolean());
        assertEquals("淘宝 · 工控优选店", po.path("supplierName").asText());
        assertEquals("全额预付", po.path("paymentTermsText").asText(), "线上店铺默认全额预付");
        assertEquals("线上店铺的采购订单不需要上传合同", fail(call(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                .multipart(PO + "/" + d.get(0) + "/attachments").file(new org.springframework.mock.web.MockMultipartFile("file", "a.pdf",
                        "application/pdf", "%PDF-1.4".getBytes(java.nio.charset.StandardCharsets.US_ASCII))), admin)).path("message").asText());

        // 渠道还没定的 G-1 留在需求池；同一订单再来一张，同一采购员同一店铺的草稿合并
        JsonNode need = ok(call(json(post(REQ + "/page"), write(Map.of("view", "need"))), admin));
        assertEquals(1, need.path("total").asInt());
        assertEquals("G-1", need.path("records").get(0).path("model").asText());
        assertEquals(1, ok(call(get(REQ + "/stats"), admin)).path("unplanned").asInt());
        shopOrder("  工控优选店 ");
        assertEquals(1, shopDrafts("工控优选店").size(), "店铺名去掉首尾空格后相同即同一家");
        assertEquals(2, po(d.get(0), admin).path("items").size());

        // 需求池按店铺生成：不需要供应商
        long draft = ok(call(json(post(REQ + "/generate"), write(Map.of("groups", List.of(Map.of("channel", 2, "shopName", "华强电子",
                "requirementIds", List.of(reqs.get(1))))))), admin)).get(0).asLong();
        JsonNode g = po(draft, admin);
        assertEquals("1688 · 华强电子", g.path("supplierName").asText());
        assertEquals(po(draft, admin).path("purchaserId").asLong(), jdbc.queryForObject("select purchaser_id from purchase_requirement where id = ?",
                Long.class, reqs.get(1)), "没有采购员的需求归到生成的人");
        // 已全部排入草稿的 F-1 也能再生成：从原草稿挪到新选的店铺
        long moved = ok(call(json(post(REQ + "/generate"),
                write(Map.of("groups", List.of(Map.of("channel", 1, "shopName", "x", "requirementIds", List.of(reqs.get(0))))))), lin)).get(0).asLong();
        assertEquals(moved, jdbc.queryForObject("select po_id from purchase_order_item where requirement_id = ? and deleted_at is null",
                Long.class, reqs.get(0)), "F-1 只在新草稿里");
        assertEquals(1, po(d.get(0), admin).path("items").size(), "原草稿少了 F-1");
    }

    @Test
    void source_unplannedToShop_thenDraftLineMovesKeepingPrice() throws Exception {
        JsonNode so = shopOrder("工控优选店");
        List<Long> reqs = requirementIds(so.path("id").asLong());
        long g = reqs.get(1);
        ok(call(json(post(REQ + "/source"), write(Map.of("ids", List.of(g), "channel", 1, "shopName", "工控优选店"))), admin));
        // 没有采购员的归到选渠道的人（管理员），排入管理员对这家店的草稿（与林熙的草稿分开）
        List<Long> d = jdbc.queryForList("select id from purchase_order where tenant_id = 0 and shop_name = '工控优选店' and status = 1 "
                + "and deleted_at is null and purchaser_id <> ? order by id", Long.class, BUYER_LIN);
        assertEquals(1, d.size());
        assertEquals("G-1", po(d.get(0), admin).path("items").get(0).path("model").asText());
        assertEquals("工控优选店", jdbc.queryForObject("select suggested_shop_name from purchase_requirement where id = ?", String.class, g));

        // 填了价再换成老供应商：单价保留，原草稿空了自动删除
        Map<String, Object> b = poBody(po(d.get(0), admin), "90");
        ok(savePo(d.get(0), b, admin));
        long sup = supplier("华控自动化", null);
        ok(call(json(post(REQ + "/source"), write(Map.of("ids", List.of(g), "supplierId", sup))), admin));
        assertTrue(jdbc.queryForObject("select deleted_at is not null from purchase_order where id = ?", Boolean.class, d.get(0)),
                "原草稿没有型号时自动删除");
        JsonNode moved = po(drafts(sup).get(0), admin);
        assertEquals("G-1", moved.path("items").get(0).path("model").asText());
        money("90.00", moved.path("items").get(0).path("unitPrice"));
        assertEquals("请填写店铺名称", fail(call(json(post(REQ + "/source"), write(Map.of("ids", List.of(g), "channel", 1, "shopName", " "))), admin))
                .path("message").asText());
    }

    @Test
    void convertShop_repointsOrdersAndRequirements() throws Exception {
        JsonNode so = shopOrder("华强电子");
        long draft = shopDrafts("华强电子").get(0);
        priceAndConfirm(draft, "25", admin);
        shopOrder("华强电子");
        long draft2 = shopDrafts("华强电子").get(0);
        JsonNode after = ok(call(post(PO + "/" + draft2 + "/convert-shop"), admin));
        assertFalse(after.path("shop").asBoolean());
        assertEquals("华强电子", after.path("supplierName").asText());
        long sup = after.path("supplierId").asLong();
        assertEquals(sup, po(draft, admin).path("supplierId").asLong(), "已下单的采购订单也改为指向新供应商");
        assertEquals(0, jdbc.queryForObject("select count(*) from purchase_requirement where tenant_id = 0 and status = 1 "
                + "and suggested_shop_name = '华强电子'", Integer.class), "建议这家店的需求改为建议供应商");
        jdbc.update("delete from supplier where id = ?", sup);
        assertTrue(so.path("id").asLong() > 0);
    }

    @Test
    void ordersView_groupsByOrder_latestUpdateFirst_mineFilter() throws Exception {
        long sup = supplier("华控自动化", null);
        long other = supplier("驰拓电气", null);
        JsonNode so1 = orderFrom(sup, l("A-1", 1, "100", "20"), l("B-1", 1, "50", "10"));
        JsonNode so2 = orderFrom(other, l("C-1", 1, "100", "20"));
        jdbc.update("update purchase_requirement set update_time = date_sub(now(), interval 1 day) where so_id = ?", so1.path("id").asLong());
        jdbc.update("update purchase_requirement set update_time = date_sub(now(), interval 1 hour) where so_id = ?", so2.path("id").asLong());
        JsonNode page = ok(call(json(post(REQ + "/orders/page"), "{}"), admin));
        assertEquals(2, page.path("total").asInt());
        assertEquals(so2.path("soNo").asText(), page.path("records").get(0).path("soNo").asText(), "最近有变动的订单在前");
        JsonNode first = page.path("records").get(1);
        assertEquals(2, first.path("lines").size());
        assertEquals(2, first.path("draftCount").asInt());
        assertTrue(first.path("lines").get(0).has("createBy") && first.path("lines").get(0).has("updateTime"), "型号行带审计字段");

        // SO1 的草稿确认下单 → 需求更新时间刷新，SO1 排到最前
        long draft = drafts(sup).get(0);
        priceAndConfirm(draft, "80", admin);
        page = ok(call(json(post(REQ + "/orders/page"), write(Map.of("view", "all"))), admin));
        assertEquals(so1.path("soNo").asText(), page.path("records").get(0).path("soNo").asText(), "下单刷新需求的更新时间");
        assertEquals(2, page.path("records").get(0).path("orderedCount").asInt());

        assertEquals(0, ok(call(json(post(REQ + "/orders/page"), write(Map.of("mine", true))), admin)).path("total").asInt(),
                "管理员不是这些需求的采购员");
        assertEquals(1, ok(call(json(post(REQ + "/orders/page"), write(Map.of("mine", true))), lin)).path("total").asInt(),
                "SO2 还没下单");
        assertEquals(2, ok(call(json(post(REQ + "/orders/page"), write(Map.of("mine", true, "view", "all"))), lin)).path("total").asInt());
    }

    /** spec purchase/purchase-requirement「采购需求列表」、purchase/purchase-order「采购订单列表与详情」：销售备注实时显示给采购（feedback-1109） */
    @Test
    void salesRemark_shownOnRequirementsAndPoDetail_followsEdits() throws Exception {
        long sup = supplier("华控自动化", null);
        JsonNode so1 = orderFrom(sup, l("A-1", 1, "100", "20"));
        JsonNode so2 = orderFrom(sup, l("C-1", 1, "100", "20"));
        long id1 = so1.path("id").asLong();
        ok(call(json(post(SO + "/" + id1 + "/remark"), write(Map.of("remark", "客户要原装新品，采购时确认生产日期"))), admin));
        ok(call(json(post(SO + "/" + so2.path("id").asLong() + "/remark"), write(Map.of("remark", ""))), admin));

        Map<String, String> remarks = new java.util.HashMap<>();
        ok(call(json(post(REQ + "/orders/page"), "{}"), admin)).path("records")
                .forEach(r -> remarks.put(r.path("soNo").asText(), r.path("salesRemark").asText()));
        assertEquals("客户要原装新品，采购时确认生产日期", remarks.get(so1.path("soNo").asText()));
        assertEquals("", remarks.get(so2.path("soNo").asText()), "没有备注的订单为空");

        long draft = drafts(sup).get(0);
        JsonNode list = po(draft, admin).path("salesRemarks");
        assertEquals(1, list.size(), "只列有备注的来源订单");
        assertEquals(so1.path("soNo").asText(), list.get(0).path("soNo").asText());
        assertEquals("客户要原装新品，采购时确认生产日期", list.get(0).path("remark").asText());

        ok(call(json(post(SO + "/" + id1 + "/remark"), write(Map.of("remark", "客户改为接受翻新件"))), admin));
        assertEquals("客户改为接受翻新件", po(draft, admin).path("salesRemarks").get(0).path("remark").asText(), "业务员改了备注采购同步看到");
    }

    @Test
    void poList_defaultsToUpdateTimeDesc_withAuditFields() throws Exception {
        long a = supplier("甲", null);
        long b = supplier("乙", null);
        orderFrom(a, l("A-1", 1, "100", "20"));
        orderFrom(b, l("B-1", 1, "100", "20"));
        long first = drafts(a).get(0);
        jdbc.update("update purchase_order set update_time = date_sub(now(), interval 1 day) where tenant_id = 0");
        ok(savePo(first, poBody(po(first, admin), "70"), admin));
        JsonNode list = ok(call(json(post(PO + "/page"), "{}"), admin));
        assertEquals(first, list.path("records").get(0).path("id").asLong(), "刚改过的排在最前");
        assertTrue(list.path("records").get(0).has("updateBy"));
        // audit UI-098：列表按单据页统一规范带型号、品牌、品类
        JsonNode row = list.path("records").get(0);
        assertEquals("A-1", row.path("firstModel").asText());
        assertTrue(row.path("brands").size() > 0 && row.path("categories").size() > 0, row.toString());
    }

    @Test
    void spotAndFutures_splitIntoSeparateDrafts_previewGroups_listFilter() throws Exception {
        long sup = supplier("汇川代理", null);
        JsonNode so = orderFrom(null, l("S-1", 1, "100", "20"), l("F-1", 2, "100", "20"), l("S-2", 1, "100", "20"));
        long soId = so.path("id").asLong();
        jdbc.update("update sales_order_item set stock_type = 2 where so_id = ? and model = 'F-1'", soId);
        List<Long> reqs = requirementIds(soId);
        jdbc.update("update purchase_requirement set suggested_supplier_id = ? where so_id = ?", sup, soId);

        JsonNode groups = ok(call(get(REQ + "/generate-preview").param("ids", reqs.stream().map(String::valueOf).toArray(String[]::new)), admin)).path("groups");
        assertEquals(2, groups.size(), "同一供应商的现货和期货分两组");
        assertEquals(1, groups.get(0).path("stockType").asInt());
        assertEquals(2, groups.get(0).path("lines").size());
        assertEquals(2, groups.get(1).path("stockType").asInt());

        // 前端把同一供应商合成一组提交，后端仍按现货 / 期货拆成两张草稿
        JsonNode ids = ok(call(json(post(REQ + "/generate"),
                write(Map.of("groups", List.of(Map.of("supplierId", sup, "requirementIds", reqs))))), admin));
        assertEquals(2, ids.size());
        assertEquals(List.of(1, 2), jdbc.queryForList("select stock_type from purchase_order where supplier_id = ? and deleted_at is null order by stock_type",
                Integer.class, sup));

        JsonNode futures = ok(call(json(post(PO + "/page"), write(Map.of("stockType", 2, "supplierId", sup))), admin));
        assertEquals(1, futures.path("total").asInt());
        assertEquals(2, futures.path("records").get(0).path("stockType").asInt());
        assertEquals(1, futures.path("records").get(0).path("itemCount").asInt());

        // 同一采购员再从需求池生成同供应商的现货型号：追加到现货草稿，不进期货草稿
        long spot = jdbc.queryForObject("select id from purchase_order where supplier_id = ? and stock_type = 1 and deleted_at is null", Long.class, sup);
        long so2 = orderFrom(null, l("S-3", 1, "100", "20")).path("id").asLong();
        assertEquals(spot, generate(sup, requirementIds(so2), admin));
        assertEquals(3, po(spot, admin).path("items").size());
    }

    /** 生产反馈 SO20261111003：全选已在多张草稿里的型号一起生成，挪进同一张草稿，原草稿作废；采购订单列表默认日期范围能看到草稿 */
    @Test
    void generate_movesDraftLinesIntoOneDraft_keepsPrice_listShowsDrafts() throws Exception {
        long old1 = supplier("旧渠道甲", null);
        long target = supplier("新渠道乙", null);
        long soId = orderFrom(old1, l("M-1", 2, "100", "20"), l("M-2", 3, "100", "20")).path("id").asLong();
        List<Long> reqs = requirementIds(soId);
        long draft1 = drafts(old1).get(0);
        jdbc.update("update purchase_order_item set unit_price = 18.50 where po_id = ? and model = 'M-1'", draft1);

        JsonNode lines = ok(call(get(REQ + "/generate-preview").param("ids", reqs.stream().map(String::valueOf).toArray(String[]::new)), admin))
                .path("groups").get(0).path("lines");
        assertEquals(5, lines.get(0).path("availableQty").asInt() + lines.get(1).path("availableQty").asInt(), "可生成数量含草稿里的");
        assertEquals(5, lines.get(0).path("draftQty").asInt() + lines.get(1).path("draftQty").asInt());

        long draft = generate(target, reqs, admin);
        JsonNode po = po(draft, admin);
        assertEquals(2, po.path("items").size(), "两个型号进同一张草稿");
        assertEquals(0, new BigDecimal("18.50").compareTo(jdbc.queryForObject(
                "select unit_price from purchase_order_item where po_id = ? and model = 'M-1' and deleted_at is null", BigDecimal.class, draft)),
                "已填的单价跟着挪过来");
        assertTrue(jdbc.queryForObject("select deleted_at is not null from purchase_order where id = ?", Boolean.class, draft1), "原草稿空了作废");

        JsonNode page = ok(call(json(post(PO + "/page"), write(Map.of("orderFrom", LocalDate.now().minusMonths(3).toString(),
                "orderTo", LocalDate.now().toString(), "supplierId", target))), admin));
        assertEquals(1, page.path("total").asInt(), "草稿没有下单日期，也按创建时间出现在默认的最近 3 个月里");
    }

    // ---------------------------------------------------------------- 价格、税、费用、付款条件、合同

    @Test
    void invoiceBargain_feesTotal_termsValidation_contractDiff_editLogged() throws Exception {
        long sup = supplier("华控自动化", null);
        orderFrom(sup, l("A-1", 60, "1000", "200"), l("C-1", 10, "500", "100"));
        long id = drafts(sup).get(0);
        JsonNode po = po(id, admin);
        Map<String, Object> b = poBody(po, null);
        b.put("invoiceRequired", true);
        b.put("taxPoint", 3);
        b.put("expectedInvoiceDate", LocalDate.now().plusDays(7).toString());
        item(b, 0).put("unitPrice", "800.00");
        item(b, 1).put("unitPrice", "520.00");
        b.put("fees", List.of(Map.of("feeName", "运费", "amount", "30")));
        b.put("paymentTerms", List.of(Map.of("percent", 30, "trigger", 1), Map.of("percent", 60, "trigger", 3)));
        assertEquals("各期比例合计须为 100%", fail(savePo(id, b, admin)).path("message").asText());
        b.put("paymentTerms", List.of(Map.of("percent", 30, "trigger", 1), Map.of("percent", 70, "trigger", 3)));
        b.put("contractAmount", "54796.00");
        po = ok(savePo(id, b, admin));
        money("800.00", po.path("items").get(0).path("netPriceCny"));
        money("12000.00", po.path("items").get(0).path("bargainAmount"));
        money("20.00", po.path("items").get(0).path("bargainRate"));
        money("-200.00", po.path("items").get(1).path("bargainAmount"));
        money("-4.00", po.path("items").get(1).path("bargainRate"));
        money("11800.00", po.path("bargainAmount"));
        money("18.15", po.path("bargainRate"));
        // 货款 53,200 + 运费 30 + 开票成本 53,200 × 3% = 1,596，开票成本不计入砍价
        money("1596.00", po.path("invoiceCost"));
        money("54826.00", po.path("totalAmount"));
        money("-30.00", po.path("contractDiff"));
        assertEquals("30% 下单后 · 70% 入库后", po.path("paymentTermsText").asText());

        ok(confirmPo(id, admin));
        b = poBody(po(id, admin), null);
        item(b, 0).put("unitPrice", "780.00");
        po = ok(savePo(id, b, admin));
        assertTrue(po.path("logs").get(0).path("content").asText().contains("A-1 单价 CNY 800.00 → CNY 780.00"), "下单后改价留痕");
        money("13200.00", po.path("items").get(0).path("bargainAmount"));
        money("1560.00", po.path("invoiceCost")); // 开票金额没填，跟着货款变

        JsonNode list = ok(call(json(post(PO + "/page"), write(Map.of("supplierId", sup))), admin));
        assertEquals(1, list.path("total").asInt());
        assertEquals(2, list.path("records").get(0).path("itemCount").asInt());
        assertEquals(70, list.path("records").get(0).path("totalQuantity").asInt());
    }

    @Test
    void invoice_costInTotalAndPayable_register_adjust_revoke_overdueFilter() throws Exception {
        long sup = supplier("智能工业产品服务", null);
        orderFrom(sup, l("A-1", 16, "1000", "200"));
        long id = drafts(sup).get(0);
        Map<String, Object> b = poBody(po(id, admin), "1000");
        b.put("invoiceRequired", true);
        b.put("taxPoint", 3);
        b.put("expectedInvoiceDate", LocalDate.now().minusDays(3).toString());
        JsonNode po = ok(savePo(id, b, admin));
        money("16000.00", po.path("invoiceAmountEffective"));
        money("480.00", po.path("invoiceCost"));
        money("16480.00", po.path("totalAmount"));
        money("0.00", po.path("bargainAmount"));
        assertEquals(1, po.path("invoiceStatus").asInt());
        assertEquals(3, po.path("invoiceOverdueDays").asInt());
        ok(confirmPo(id, admin));
        money("16480.00", ok(call(get("/api/v1/finance/payables/by-source").param("sourceType", "1").param("sourceId", String.valueOf(id)), admin))
                .path("amount"));
        assertEquals(1, ok(call(json(post(PO + "/page"), write(Map.of("invoiceStatus", "OVERDUE"))), admin)).path("total").asInt());

        Map<String, Object> inv = new java.util.HashMap<>();
        inv.put("invoicedDate", LocalDate.now().toString());
        inv.put("invoiceAmount", 15000);
        inv.put("taxPoint", 3);
        inv.put("attachmentIds", List.of());
        assertEquals("请上传电子发票", fail(call(json(post(PO + "/" + id + "/invoice"), write(inv)), admin)).path("message").asText());
        long file = ok(call(multipart("/api/v1/attachments").file(new MockMultipartFile("file", "dzfp.png", "image/png", PNG))
                .param("ownerType", "PO_INVOICE"), admin)).path("id").asLong();
        inv.put("attachmentIds", List.of(file));
        inv.put("invoicedDate", LocalDate.now().plusDays(1).toString());
        assertEquals("实际开票日期不能晚于今天", fail(call(json(post(PO + "/" + id + "/invoice"), write(inv)), admin)).path("message").asText());
        inv.put("invoicedDate", LocalDate.now().toString());
        po = ok(call(json(post(PO + "/" + id + "/invoice"), write(inv)), admin));
        assertEquals(2, po.path("invoiceStatus").asInt());
        money("450.00", po.path("invoiceCost"));
        money("16450.00", po.path("totalAmount"));
        assertEquals(1, po.path("invoiceFiles").size());
        assertTrue(po.path("invoiceOverdueDays").isMissingNode() || po.path("invoiceOverdueDays").isNull());
        money("16450.00", ok(call(get("/api/v1/finance/payables/by-source").param("sourceType", "1").param("sourceId", String.valueOf(id)), admin))
                .path("amount"));
        assertEquals("已登记过开票", fail(call(json(post(PO + "/" + id + "/invoice"), write(inv)), admin)).path("message").asText());
        Map<String, Object> off = poBody(po(id, admin), null);
        off.put("invoiceRequired", false);
        assertEquals("已开票，请先撤销已开票", fail(savePo(id, off, admin)).path("message").asText());
        assertEquals(1, ok(call(json(post(PO + "/page"), write(Map.of("invoiceStatus", "DONE"))), admin)).path("total").asInt());

        po = ok(call(json(post(PO + "/" + id + "/invoice/revoke"), write(Map.of("reason", "发票抬头错"))), admin));
        assertEquals(1, po.path("invoiceStatus").asInt());
        assertTrue(po.path("logs").get(0).path("content").asText().contains("发票抬头错"));
        assertEquals(1, ok(call(json(post(PO + "/page"), write(Map.of("invoiceStatus", "OVERDUE"))), admin)).path("total").asInt());
        ok(call(json(post(PO + "/" + id + "/cancel"), "{\"reason\":\"缺货\"}"), admin));
        assertEquals(0, ok(call(json(post(PO + "/page"), write(Map.of("invoiceStatus", "OVERDUE"))), admin)).path("total").asInt(),
                "已取消的不再提醒开票");
    }

    // ---------------------------------------------------------------- 拆分、指派、换供应商

    @Test
    void split_takesFromDraft_assignMovesDraftLines_moveToOtherSupplier() throws Exception {
        long jia = supplier("供应商甲", null);
        long yi = supplier("供应商乙", null);
        JsonNode so = orderFrom(jia, l("A-1", 100, "1000", "200"), l("C-1", 10, "500", "100"));
        List<Long> reqs = requirementIds(so.path("id").asLong());
        long draftJia = drafts(jia).get(0);

        assertEquals("最多能拆出 99 个", fail(call(json(post(REQ + "/" + reqs.get(0) + "/split"),
                write(Map.of("quantity", 100, "supplierId", yi))), admin)).path("message").asText());
        ok(call(json(post(REQ + "/" + reqs.get(0) + "/split"), write(Map.of("quantity", 40, "supplierId", yi))), admin));
        JsonNode po = po(draftJia, admin);
        assertEquals(60, po.path("items").get(0).path("quantity").asInt(), "拆出的数量从草稿行扣");
        long draftYi = drafts(yi).get(0);
        assertEquals(40, po(draftYi, admin).path("items").get(0).path("quantity").asInt(), "新需求自动排入乙的草稿");

        // 改采购员：草稿行移到新采购员对同一供应商的草稿
        ok(call(json(post(REQ + "/assign"), write(Map.of("ids", List.of(reqs.get(1)), "purchaserId", BUYER_JIANG))), admin));
        assertEquals(1, po(draftJia, admin).path("items").size());
        long jiangDraft = jdbc.queryForObject("select id from purchase_order where tenant_id = 0 and purchaser_id = ? and status = 1 and deleted_at is null",
                Long.class, BUYER_JIANG);
        assertEquals("C-1", po(jiangDraft, admin).path("items").get(0).path("model").asText());
        JsonNode detail = order(so.path("id").asLong());
        assertEquals(List.of("林熙"), names(detail.path("items").get(0).path("purchaserNames")));
        assertEquals(List.of("江晓晞"), names(detail.path("items").get(1).path("purchaserNames")));

        // 改到其他供应商：原草稿空了自动删除
        long moved = ok(call(json(post(PO + "/" + draftJia + "/move"),
                write(Map.of("itemIds", List.of(po(draftJia, admin).path("items").get(0).path("id").asLong()), "supplierId", yi))), admin)).asLong();
        assertEquals(draftYi, moved, "追加到林熙对乙已有的草稿");
        assertEquals(yi, jdbc.queryForObject("select suggested_supplier_id from purchase_requirement where id = ?", Long.class, reqs.get(0)),
                "改到其他供应商后，需求的「向谁买」随之改为乙");
        assertEquals(2, po(draftYi, admin).path("items").size());
        assertTrue(jdbc.queryForObject("select deleted_at is not null from purchase_order where id = ?", Boolean.class, draftJia),
                "原草稿没有行时删除");
    }

    private static List<String> names(JsonNode arr) {
        List<String> out = new ArrayList<>();
        arr.forEach(x -> out.add(x.asText()));
        return out;
    }

    // ---------------------------------------------------------------- 取消采购订单、取消订单与重转

    @Test
    void cancelPo_returnsToPool_cancelOrder_flagsAndReconvertReattaches() throws Exception {
        long sup = supplier("华控自动化", null);
        JsonNode so = orderFrom(sup, l("A-1", 2, "1000", "200"), l("B-1", 1, "300", "60"));
        long soId = so.path("id").asLong();
        long draft = drafts(sup).get(0);
        // 只下 A-1：B-1 移出草稿回到需求池
        long bItem = po(draft, admin).path("items").get(1).path("id").asLong();
        ok(call(delete(PO + "/" + draft + "/items").param("ids", String.valueOf(bItem)), admin));
        priceAndConfirm(draft, "800", admin);
        assertEquals("已下单", order(soId).path("items").get(0).path("progressName").asText());

        assertEquals("请填写取消原因", fail(call(json(post(PO + "/" + draft + "/cancel"), "{\"reason\":\" \"}"), admin)).path("message").asText());
        JsonNode cancelled = ok(call(json(post(PO + "/" + draft + "/cancel"), "{\"reason\":\"供应商缺货\"}"), admin));
        assertEquals("已取消", cancelled.path("statusName").asText());
        assertEquals("待采购", order(soId).path("items").get(0).path("progressName").asText(), "取消后进度回到待采购");

        // 重新下单 A-1，然后取消订单：没下单的 B-1 关闭，已下单的 A-1 标记
        long again = generate(sup, List.of(requirementIds(soId).get(0)), admin);
        priceAndConfirm(again, "800", admin);
        ok(call(json(post(SO + "/" + soId + "/cancel"), "{\"reason\":\"客户追加型号\"}"), admin));
        assertEquals(List.of(3, 2), jdbc.queryForList("select status from purchase_requirement where so_id = ? order by id", Integer.class, soId));
        JsonNode p = po(again, admin);
        assertTrue(p.path("items").get(0).path("orderCancelled").asBoolean(), "采购订单行标「来源订单已取消」");
        assertEquals(1, ok(call(get(PO + "/stats"), admin)).path("orderCancelled").asInt());

        // 同一张 PI 重新转订单：接回已下单的 2 个
        JsonNode so2 = ok(call(json(post(PI + "/" + piOf(so) + "/convert"), "{}"), admin));
        JsonNode d2 = order(so2.path("id").asLong());
        assertEquals(2, d2.path("items").get(0).path("purchaseOrderedQty").asInt());
        assertEquals("已下单", d2.path("items").get(0).path("progressName").asText());
        assertFalse(po(again, admin).path("items").get(0).path("orderCancelled").asBoolean(), "接回后去掉标记");
        assertEquals(so2.path("soNo").asText(), po(again, admin).path("items").get(0).path("soNo").asText());
    }

    // ---------------------------------------------------------------- 合同附件

    @Test
    void contract_upload_download_delete_scoped() throws Exception {
        long sup = supplier("华控自动化", null);
        orderFrom(sup, l("A-1", 1, "100", "20"));
        long id = drafts(sup).get(0);
        org.springframework.mock.web.MockMultipartFile pdf = new org.springframework.mock.web.MockMultipartFile("file", "合同.pdf",
                "application/pdf", "%PDF-1.4 test".getBytes(java.nio.charset.StandardCharsets.US_ASCII));
        JsonNode po = ok(call(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart(PO + "/" + id + "/attachments").file(pdf), admin));
        assertEquals("合同.pdf", po.path("attachments").get(0).path("fileName").asText());
        long att = po.path("attachments").get(0).path("id").asLong();
        String link = ok(call(get(PO + "/" + id + "/attachments/" + att + "/url"), admin)).path("url").asText();
        org.springframework.mock.web.MockHttpServletResponse res = mvc.perform(get(java.net.URI.create(link))).andReturn().getResponse();
        assertEquals(200, res.getStatus());
        assertTrue(res.getHeader("Content-Disposition").startsWith("inline"));
        org.springframework.mock.web.MockMultipartFile txt = new org.springframework.mock.web.MockMultipartFile("file", "a.txt", "text/plain",
                "hello".getBytes(java.nio.charset.StandardCharsets.US_ASCII));
        assertEquals("只支持 PDF、JPG、PNG", fail(call(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                .multipart(PO + "/" + id + "/attachments").file(txt), admin)).path("message").asText());
        po = ok(call(delete(PO + "/" + id + "/attachments/" + att), admin));
        assertEquals(0, po.path("attachments").size());
        assertEquals("合同文件不存在", fail(call(get(PO + "/" + id + "/attachments/" + att + "/url"), admin)).path("message").asText());
    }

    @Test
    void headerRemark_savedAndLogged() throws Exception {
        // BUS-120：采购订单表头备注，改动记进操作记录
        long sup = supplier("华控自动化", null);
        orderFrom(sup, l("A-1", 1, "100", "20"));
        long id = drafts(sup).get(0);
        JsonNode po = ok(call(json(put(PO + "/" + id + "/remark"), "{\"remark\":\"供应商同意补偿 400\"}"), admin));
        assertEquals("供应商同意补偿 400", po.path("remark").asText());
        assertEquals(1, jdbc.queryForObject("select count(*) from purchase_order_log where po_id = ? and action = '修改备注' "
                + "and content = '无 → 供应商同意补偿 400'", Integer.class, id));
        assertEquals("备注最多 500 字", fail(call(json(put(PO + "/" + id + "/remark"), write(java.util.Map.of("remark", "长".repeat(501)))), admin))
                .path("message").asText());
    }

    // ---------------------------------------------------------------- 采购员候选

    @Test
    void purchasers_listedForBuyers_withoutUserMenu() throws Exception {
        JsonNode list = ok(call(get("/api/v1/purchase/purchasers"), lin));
        List<String> names = new ArrayList<>();
        list.forEach(u -> names.add(u.path("name").asText()));
        assertTrue(names.contains("林熙") && names.contains("江晓晞"), "不需要「用户」菜单也能取到采购员候选");
        assertTrue(list.get(0).has("id") && !list.get(0).has("phone"), "只返回 ID 与姓名");
        jdbc.update("delete from role_resource where role_code = ? and resource_id in (?, ?)", BUYER_ROLE, MENU_REQ, MENU_PO);
        assertEquals(403, perform(get("/api/v1/purchase/purchasers"), token("it_lin")).getStatus(), "没有采购或销售订单菜单的不能取");
    }

    // ---------------------------------------------------------------- 数据权限

    @Test
    void buyerSeesOnlyOwnRequirementsAndOrders() throws Exception {
        long sup = supplier("华控自动化", null);
        orderFrom(sup, l("A-1", 1, "100", "20"));
        long c = customer("Siam", "Thailand");
        List<Long> items = quotationItemIds(quotation(c, 2, "USD", null, l("Z-9", 1, "100", "20")));
        costFrom(items.get(0), BUYER_JIANG, sup, null, null);
        long pi = sentPi(items, null);
        ok(uploadSlip(pi, "1.00", "2026-10-07", admin));
        ok(call(json(post(PI + "/" + pi + "/convert"), "{}"), admin));

        JsonNode mine = ok(call(json(post(REQ + "/page"), "{}"), lin));
        assertEquals(1, mine.path("total").asInt());
        assertEquals("A-1", mine.path("records").get(0).path("model").asText());
        assertEquals(1, ok(call(json(post(PO + "/page"), "{}"), lin)).path("total").asInt());
        long jiangDraft = jdbc.queryForObject("select id from purchase_order where tenant_id = 0 and purchaser_id = ? and deleted_at is null",
                Long.class, BUYER_JIANG);
        assertEquals("采购订单不存在", fail(call(get(PO + "/" + jiangDraft), lin)).path("message").asText());
        assertEquals(2, ok(call(json(post(REQ + "/page"), "{}"), admin)).path("total").asInt(), "数据权限为全部可见全部");
    }

    /** audit BUS-029：采购员未指定的需求，有「指派采购员」权限的人（不是全部数据权限）也能看到并分配 */
    @Test
    void unassignedRequirements_visibleToAssigners() throws Exception {
        long sup = supplier("未指定工控", null);
        orderFrom(sup, l("A-1", 1, "100", "20"), l("U-1", 1, "100", "20"));
        jdbc.update("update purchase_requirement set purchaser_id = null where tenant_id = 0 and model = 'U-1'");
        // 未指定采购员的需求不会自动进草稿：把它从自动生成的草稿里移出，回到待分配
        jdbc.update("update purchase_order_item set deleted_at = now() where requirement_id = "
                + "(select id from purchase_requirement where tenant_id = 0 and model = 'U-1')");

        JsonNode before = ok(call(json(post(REQ + "/page"), "{}"), lin));
        assertEquals(1, before.path("total").asInt(), "没有指派权限只看到自己的");
        assertEquals(0, ok(call(get(REQ + "/stats"), lin)).path("unassigned").asInt());

        jdbc.update("insert into role_resource (role_code, resource_id, resource_code) values (?, ?, '')", BUYER_ROLE, BUTTONS[1]);
        String assigner = token("it_lin");
        assertEquals(2, ok(call(json(post(REQ + "/page"), "{}"), assigner)).path("total").asInt(), "有指派权限还能看到未指定的");
        assertEquals(1, ok(call(get(REQ + "/stats"), assigner)).path("unassigned").asInt());
        long u = jdbc.queryForObject("select id from purchase_requirement where tenant_id = 0 and model = 'U-1'", Long.class);
        ok(call(json(post(REQ + "/assign"), write(Map.of("ids", List.of(u), "purchaserId", BUYER_LIN))), assigner));
        assertEquals(BUYER_LIN, jdbc.queryForObject("select purchaser_id from purchase_requirement where id = ?", Long.class, u));
    }

    /** audit BUS-016：同一需求在采购单上有两行时，两行合计不能超过需求可下单数量 */
    @Test
    void twoLinesOfSameRequirement_shareRemainingQuantity() throws Exception {
        long sup = supplier("同需求两行工控", null);
        orderFrom(sup, l("DUP-1", 10, "100", "20"));
        long id = drafts(sup).get(0);
        Map<String, Object> body = poBody(po(id, admin), "20");
        setQty(body, 3);
        ok(savePo(id, body, admin));
        // 需求池再生成剩余数量时会在同一草稿追加一行：直接复制一行模拟（需求 10，两行各 3，余 4）
        String cols = String.join(", ", jdbc.queryForList("select column_name from information_schema.columns where table_schema = database() "
                + "and table_name = 'purchase_order_item' and column_name <> 'id' order by ordinal_position", String.class));
        jdbc.update("insert into purchase_order_item (" + cols + ") select " + cols + " from purchase_order_item "
                + "where po_id = ? and deleted_at is null", id);

        Map<String, Object> both = poBody(po(id, admin), "20");
        setQty(both, 7);
        assertEquals("DUP-1 同一需求的几行合计最多还能增加 4 个", fail(savePo(id, both, admin)).path("message").asText());
        setQty(both, 5);
        ok(savePo(id, both, admin));
        assertEquals(10, jdbc.queryForObject("select sum(quantity) from purchase_order_item where po_id = ? and deleted_at is null",
                Integer.class, id));
    }

    // ---------------------------------------------------------------- 删除采购需求（openspec purchase-requirement-delete）

    private static final int BTN_DELETE = 110247;

    private JsonNode remove(long reqId, String reason, String note, String token) throws Exception {
        Map<String, Object> b = new java.util.HashMap<>();
        b.put("reason", reason);
        b.put("note", note);
        return call(json(post(REQ + "/" + reqId + "/remove"), write(b)), token);
    }

    private JsonNode reqRow(long soId) throws Exception {
        JsonNode recs = ok(call(json(post(REQ + "/page"), "{\"view\":\"all\"}"), admin)).path("records");
        for (JsonNode r : recs) {
            if (r.path("soId").asLong() == soId) {
                return r;
            }
        }
        return com.fasterxml.jackson.databind.node.MissingNode.getInstance();
    }

    private void receiveAll(long poId) throws Exception {
        JsonNode p = po(poId, admin);
        List<Map<String, Object>> items = new ArrayList<>();
        p.path("items").forEach(i -> items.add(Map.of("poItemId", i.path("id").asLong(), "quantity", i.path("quantity").asInt())));
        JsonNode s = ok(call(json(post("/api/v1/purchase/shipments"), write(Map.of("poId", poId, "carrier", "顺丰",
                "trackingNo", "SF" + System.nanoTime(), "shipDate", LocalDate.now().toString(), "items", items))), admin));
        long sid = s.path("shipment").path("id").asLong();
        JsonNode form = ok(call(get("/api/v1/warehouse/receipts/shipments/" + sid), admin));
        List<Map<String, Object>> lines = new ArrayList<>();
        form.path("shipment").path("items").forEach(i -> lines.add(Map.of("shipmentItemId", i.path("id").asLong(),
                "receivedQty", i.path("quantity").asInt(), "qualifiedQty", i.path("quantity").asInt(), "defectiveQty", 0)));
        ok(call(json(post("/api/v1/warehouse/receipts"), write(Map.of("shipmentId", sid, "receivedDate", LocalDate.now().toString(),
                "items", lines))), admin));
    }

    @Test
    void removeRequirement_draftWhole_deletesDraftAndCountsAsNotNeeded() throws Exception {
        long sup = supplier("删需求工控", null);
        JsonNode so = orderFrom(sup, l("RM-1", 100, "100", "20"));
        long soId = so.path("id").asLong();
        long req = requirementIds(soId).get(0);
        long draft = drafts(sup).get(0);
        assertEquals("草稿中", reqRow(soId).path("statusName").asText());

        assertEquals("请填写删除说明", fail(remove(req, "other", " ", admin)).path("message").asText());
        assertEquals(403, perform(json(post(REQ + "/" + req + "/remove"), "{\"reason\":\"stock\"}"), lin).getStatus(),
                "没有删除权限不能删");
        ok(remove(req, "stock", "仓库有 100 个现货", admin));

        assertTrue(absent(reqRow(soId)), "整条删除的需求不再出现在列表");
        assertTrue(jdbc.queryForObject("select deleted_at is not null from purchase_order where id = ?", Boolean.class, draft),
                "草稿没有型号时自动删除");
        assertEquals(100, jdbc.queryForObject("select removed_qty from purchase_requirement where id = ?", Integer.class, req));
        JsonNode item = order(soId).path("items").get(0);
        assertEquals(100, item.path("notNeededQty").asInt());
        assertEquals("仓库有库存：仓库有 100 个现货", item.path("notNeededReasons").get(0).asText());
        assertTrue(absent(item.path("goodsPendingPurchase")), "全部删除按系统外采购，不计货物状态");
        assertEquals("需求不存在", fail(remove(req, "stock", "", admin)).path("message").asText(), "已删除的需求不能再删");
    }

    @Test
    void removeRequirement_partial_onlyUnordered_progressByNeededQty() throws Exception {
        long sup = supplier("部分删需求工控", null);
        JsonNode so = orderFrom(sup, l("RM-2", 100, "100", "20"));
        long soId = so.path("id").asLong();
        long req = requirementIds(soId).get(0);
        long draft = drafts(sup).get(0);
        Map<String, Object> body = poBody(po(draft, admin), "100");
        setQty(body, 60);
        ok(savePo(draft, body, admin));
        ok(confirmPo(draft, admin));
        assertEquals("部分下单", reqRow(soId).path("statusName").asText());
        assertEquals("待采购", order(soId).path("items").get(0).path("progressName").asText());

        ok(remove(req, "outside", "", admin));
        JsonNode row = reqRow(soId);
        assertEquals(60, row.path("quantity").asInt());
        assertEquals("已下单", row.path("statusName").asText());
        assertEquals(40, row.path("removedQty").asInt());
        assertEquals("在系统外采购", row.path("removeReason").asText());
        assertEquals(60, po(draft, admin).path("items").get(0).path("quantity").asInt(), "已下单的采购订单不变");
        JsonNode item = order(soId).path("items").get(0);
        assertEquals("已下单", item.path("progressName").asText(), "其余数量全部下单即为已下单");
        assertEquals(0, item.path("goodsPendingPurchase").asInt(), "不需采购的数量不计入待采购");
        assertEquals(40, item.path("notNeededQty").asInt());
        assertEquals("这条需求已经全部下单，不能删除", fail(remove(req, "stock", "", admin)).path("message").asText());

        receiveAll(draft);
        assertEquals("已入库", order(soId).path("items").get(0).path("progressName").asText(), "其余数量入库即为已入库");
    }

    @SuppressWarnings("unchecked")
    private static void setQty(Map<String, Object> body, int qty) {
        for (Map<String, Object> item : (List<Map<String, Object>>) body.get("items")) {
            item.put("quantity", qty);
        }
    }
}
