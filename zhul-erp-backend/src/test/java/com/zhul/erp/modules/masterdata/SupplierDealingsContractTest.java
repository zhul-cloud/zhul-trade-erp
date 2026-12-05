package com.zhul.erp.modules.masterdata;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.support.TenantContractSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.HashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * 供应商详情的往来单据（UI-139 第 4 批，原型 R46 方案 B）：汇总接口按各列表菜单权限统计、数量与列表一致、不放宽数据权限；
 * 发货、入库、付款、应付列表按 supplierId 筛选。
 */
class SupplierDealingsContractTest extends TenantContractSupport {

    /** IntegrationTestBase.loginWithResources 建的测试用户 ID（默认只看自己的数据） */
    private static final long ME = 99000002L;
    private static final long SOMEONE_ELSE = 99000097L;
    private static final int MENU_SUPPLIER = 100062;
    private static final int MENU_PO = 100088;
    private static final int MENU_SHIP = 100089;
    private static final int MENU_RECEIPTS = 100091;
    private static final int MENU_PAYABLES = 100103;
    private static final int MENU_PAYMENTS = 100104;
    private static final int MENU_RETURNS = 110232;

    private long supplier;
    private long other;

    @BeforeEach
    @AfterEach
    void cleanup() {
        jdbc.update("delete from fin_payment where payment_no like 'ITDEAL%'");
        jdbc.update("delete from fin_payable where payable_no like 'ITDEAL%'");
        jdbc.update("delete from purchase_return where return_no like 'ITDEAL%'");
        jdbc.update("delete from purchase_receipt where gr_no like 'ITDEAL%'");
        jdbc.update("delete from supplier_shipment where sd_no like 'ITDEAL%'");
        jdbc.update("delete from purchase_order_item where po_id in (select id from purchase_order where po_no like 'ITDEAL%')");
        jdbc.update("delete from purchase_order where po_no like 'ITDEAL%'");
        jdbc.update("delete from supplier where supplier_code like 'ITDEAL%'");
    }

    private long id(String sql, Object... args) {
        return jdbc.queryForObject(sql, Long.class, args);
    }

    private long supplier(String code) {
        jdbc.update("insert into supplier (tenant_id, supplier_code, name) values (0, ?, ?)", code, code + " 供应商");
        return id("select id from supplier where supplier_code = ?", code);
    }

    /** 采购订单：status 2-已下单、3-已取消；已下单的带一行 10 件，还没发货 */
    private long po(String no, long supplierId, long purchaser, int status) {
        jdbc.update("insert into purchase_order (tenant_id, po_no, supplier_id, purchaser_id, status) values (0, ?, ?, ?, ?)",
                no, supplierId, purchaser, status);
        long id = id("select id from purchase_order where po_no = ?", no);
        if (status == 2) {
            jdbc.update("insert into purchase_order_item (tenant_id, po_id, quantity) values (0, ?, 10)", id);
        }
        return id;
    }

    private void shipment(String no, long poId, int status) {
        jdbc.update("insert into supplier_shipment (tenant_id, sd_no, po_id, status, ship_date) values (0, ?, ?, ?, curdate())",
                no, poId, status);
    }

    private void receipt(String no, long poId) {
        jdbc.update("insert into purchase_receipt (tenant_id, gr_no, po_id, received_date, status) values (0, ?, ?, curdate(), 1)",
                no, poId);
    }

    private void payment(String no, long supplierId, boolean voided) {
        jdbc.update("insert into fin_payment (tenant_id, payment_no, supplier_id, payee_name, pay_date, idempotency_key, void_at) "
                + "values (0, ?, ?, '供应商', curdate(), ?, " + (voided ? "now()" : "null") + ")", no, supplierId, no);
    }

    /** 采购订单的应付：status 1-未付、2-部分付款、4-已关闭 */
    private void payable(String no, long supplierId, long poId, String currency, String amount, String paid, int status) {
        jdbc.update("insert into fin_payable (tenant_id, payable_no, supplier_id, payee_name, source_type, source_id, currency_code, "
                        + "amount, paid_amount, status) values (0, ?, ?, '供应商', 1, ?, ?, ?, ?, ?)",
                no, supplierId, poId, currency, new BigDecimal(amount), new BigDecimal(paid), status);
    }

    /**
     * 这家供应商：我的已下单 PO1（发货 SD1 在途、入库 GR1、应付 CNY 100 已付 30）、我的已取消 PO2（应付已关闭）、
     * 别人的已下单 PO4（发货 SD3、应付 USD 50 未付）、有效与作废付款各一、我负责的采购退货；
     * 另一家供应商：我的 PO3（发货 SD2、入库 GR2、付款）
     */
    private void seed() {
        supplier = supplier("ITDEAL1");
        other = supplier("ITDEAL2");
        long po1 = po("ITDEAL-PO1", supplier, ME, 2);
        long po2 = po("ITDEAL-PO2", supplier, ME, 3);
        long po3 = po("ITDEAL-PO3", other, ME, 2);
        long po4 = po("ITDEAL-PO4", supplier, SOMEONE_ELSE, 2);
        shipment("ITDEAL-SD1", po1, 1);
        shipment("ITDEAL-SD2", po3, 1);
        shipment("ITDEAL-SD3", po4, 1);
        receipt("ITDEAL-GR1", po1);
        receipt("ITDEAL-GR2", po3);
        payable("ITDEAL-AP1", supplier, po1, "CNY", "100.00", "30.00", 2);
        payable("ITDEAL-AP2", supplier, po4, "USD", "50.00", "0.00", 1);
        payable("ITDEAL-AP3", supplier, po2, "CNY", "999.00", "0.00", 4);
        payment("ITDEAL-P1", supplier, false);
        payment("ITDEAL-P2", supplier, true);
        payment("ITDEAL-P3", other, false);
        jdbc.update("insert into purchase_return (tenant_id, return_no, supplier_id, source_type, owner_id) values (0, 'ITDEAL-R1', ?, 1, ?)",
                supplier, ME);
    }

    private JsonNode summary(long supplierId, String token) throws Exception {
        return ok(call(get("/api/v1/masterdata/suppliers/" + supplierId + "/dealings-summary"), token));
    }

    /** 没有权限的类别显式返回 null（VO 上 @JsonInclude(ALWAYS)，不随全局配置省略），前端据此去掉页签和页头项 */
    private static boolean absent(JsonNode s, String field) {
        return s.has(field) && s.get(field).isNull();
    }

    private static Map<String, BigDecimal> unpaid(JsonNode s) {
        Map<String, BigDecimal> out = new HashMap<>();
        s.path("unpaid").forEach(m -> out.put(m.path("currencyCode").asText(), m.path("amount").decimalValue().setScale(2, RoundingMode.UNNECESSARY)));
        return out;
    }

    @Test
    void buyer_countsOnlyPermittedCategories_withinOwnDataScope() throws Exception {
        seed();
        loginWithResources("it_deal_buyer", MENU_SUPPLIER, MENU_PO, MENU_SHIP);
        JsonNode s = summary(supplier, token("it_deal_buyer", 0));

        assertEquals(2, s.path("purchaseOrders").asLong(), "我的 PO1、PO2；别人的 PO4 不算");
        assertEquals(1, s.path("openOrders").asLong(), "在途订单：已下单、还没全部入库的 PO1");
        assertEquals(0, s.path("creditOrders").asLong());
        assertEquals(1, s.path("shipments").asLong(), "只算这家供应商、我的采购订单的发货单");
        assertEquals(1, s.path("inTransitShipments").asLong());
        assertTrue(absent(s, "receipts"), "没有入库验收菜单不统计");
        assertTrue(absent(s, "payments"), "没有付款管理菜单不统计");
        assertTrue(absent(s, "purchaseReturns"), "没有采购退货菜单不统计");
        assertEquals(Map.of("CNY", new BigDecimal("70.00")), unpaid(s),
                "只有采购订单菜单：只算自己采购订单的应付，别人的 USD 应付、已关闭的不算");
    }

    @Test
    void finance_seesPaymentsReceiptsReturnsAndAllPayables() throws Exception {
        seed();
        loginWithResources("it_deal_fin", MENU_SUPPLIER, MENU_RECEIPTS, MENU_PAYMENTS, MENU_PAYABLES, MENU_RETURNS);
        JsonNode s = summary(supplier, token("it_deal_fin", 0));

        assertTrue(absent(s, "purchaseOrders"), "没有采购订单菜单不统计");
        assertTrue(absent(s, "shipments"));
        assertEquals(1, s.path("receipts").asLong());
        assertEquals(1, s.path("payments").asLong(), "默认不含作废");
        assertEquals(1, s.path("voidPayments").asLong());
        assertEquals(1, s.path("purchaseReturns").asLong());
        assertEquals(Map.of("CNY", new BigDecimal("70.00"), "USD", new BigDecimal("50.00")), unpaid(s),
                "应付管理看这家供应商的全部未付，按币种");
    }

    @Test
    void warehouse_withoutPoOrPayables_getsExplicitNullHeaderFigures() throws Exception {
        seed();
        loginWithResources("it_deal_wh", MENU_SUPPLIER, MENU_RECEIPTS);
        JsonNode s = summary(supplier, token("it_deal_wh", 0));

        assertEquals(1, s.path("receipts").asLong());
        assertTrue(absent(s, "unpaid"), "没有应付管理、也没有采购订单菜单：页头不显示未付");
        assertTrue(absent(s, "openOrders"), "没有采购订单菜单：页头不显示在途订单");
        assertTrue(absent(s, "purchaseOrders"));
    }

    @Test
    void summary_needsSupplierMenu_andExistingSupplier() throws Exception {
        seed();
        loginWithResources("it_deal_nomenu", MENU_PO);
        assertEquals(403, perform(get("/api/v1/masterdata/suppliers/" + supplier + "/dealings-summary"),
                token("it_deal_nomenu", 0)).getStatus());

        loginWithResources("it_deal_buyer", MENU_SUPPLIER, MENU_PO);
        fail(call(get("/api/v1/masterdata/suppliers/99999999/dealings-summary"), token("it_deal_buyer", 0)));
    }

    @Test
    void lists_filterBySupplier() throws Exception {
        seed();
        loginWithResources("it_deal_all", MENU_PO, MENU_SHIP, MENU_RECEIPTS, MENU_PAYMENTS, MENU_PAYABLES);
        String token = token("it_deal_all", 0);
        String body = "{\"supplierId\":" + supplier + ",\"page\":1,\"pageSize\":20}";

        assertEquals(1, ok(call(json(post("/api/v1/purchase/shipments/page"), body), token)).path("total").asLong());
        assertEquals(1, ok(call(json(post("/api/v1/warehouse/receipts/page"), body), token)).path("total").asLong());
        assertEquals(2, ok(call(json(post("/api/v1/warehouse/receipts/pending"), body), token)).path("total").asLong(),
                "待收货同样按供应商筛：仓库看全部，SD1、SD3；另一家的 SD2 不算");
        assertEquals(1, ok(call(get("/api/v1/finance/payments").param("supplierId", String.valueOf(supplier)), token))
                .path("total").asLong());
        assertEquals(2, ok(call(get("/api/v1/finance/payables").param("supplierId", String.valueOf(supplier)), token))
                .path("total").asLong(), "未关闭的两张应付");
    }
}
