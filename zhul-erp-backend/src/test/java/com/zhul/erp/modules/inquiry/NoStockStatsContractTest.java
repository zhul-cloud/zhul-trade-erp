package com.zhul.erp.modules.inquiry;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.inquiry.support.PriceKeys;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.math.BigDecimal;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** 询价统计 → 无货分析（spec inquiry/sourcing-stats「无货分析」） */
class NoStockStatsContractTest extends InquiryContractSupport {

    private static final String API = "/api/v1/inquiry/sourcing-stats/no-stock";

    @Autowired private PriceKeys priceKeys;

    private void quote(String brand, String model, boolean noStock, Integer reason, String quotedAt) {
        TenantContext.setTenantId(0);
        jdbc.update("insert into sourcing_quote (tenant_id, brand, brand_key, model, model_key, channel, currency_code, unit_price, "
                        + "unit_price_cny, no_stock, no_stock_reason, quoted_by, quoted_at, status) values (0, ?, ?, ?, ?, 2, 'CNY', ?, ?, ?, ?, ?, ?, 2)",
                brand, priceKeys.brand(brand).brandKey(), model, PriceKeys.model(model), noStock ? null : "100", noStock ? null : "100",
                noStock ? 1 : 0, reason, BUYER_LIN, quotedAt);
    }

    private static void eq(String expected, JsonNode n) {
        assertEquals(0, new BigDecimal(expected).compareTo(n.decimalValue()), "期望 " + expected + "，实际 " + n);
    }

    /** 回价记录的品牌键为空或是建档前的写法时，按品牌名重新识别后归并（audit BUS-098） */
    @Test
    void brandKeyEmptyOrStale_mergedByResolvedBrand() throws Exception {
        TenantContext.setTenantId(0);
        jdbc.update("insert into sourcing_quote (tenant_id, brand, brand_key, model, model_key, channel, currency_code, no_stock, quoted_by, quoted_at, status) "
                + "values (0, 'Itbrand Gamma', '', 'G-1', ?, 2, 'CNY', 1, ?, '2026-10-13 09:00:00', 2)", PriceKeys.model("G-1"), BUYER_LIN);
        jdbc.update("insert into sourcing_quote (tenant_id, brand, brand_key, model, model_key, channel, currency_code, no_stock, quoted_by, quoted_at, status) "
                + "values (0, 'ITBRAND GAMMA', 'itbrand gamma', 'G-2', ?, 2, 'CNY', 1, ?, '2026-10-13 10:00:00', 2)", PriceKeys.model("G-2"), BUYER_LIN);
        jdbc.update("insert into sourcing_quote (tenant_id, brand, brand_key, model, model_key, channel, currency_code, no_stock, quoted_by, quoted_at, status) "
                + "values (0, 'Itbrand Delta', '', 'D-1', ?, 2, 'CNY', 1, ?, '2026-10-13 11:00:00', 2)", PriceKeys.model("D-1"), BUYER_LIN);
        loginAsAdmin("it_ns_admin2");
        JsonNode r = ok(call(get(API).param("period", "WEEK").param("date", "2026-10-14"), token("it_ns_admin2")));
        assertEquals(2, r.path("brands").size(), r.path("brands").toString());
        assertEquals(2, r.path("brands").get(0).path("noStock").asInt());
        assertEquals(2, r.path("totals").path("brandCount").asInt());
    }

    @Test
    void weekly_latestQuotePerModel_byBrandWithReasons_trendAndPrevious() throws Exception {
        quote("Siemens", "6ES7 214-1AG40", true, 1, "2026-10-13 09:00:00");
        quote("Siemens", "6ES7214-1AG40", false, null, "2026-10-15 09:00:00");
        quote("Siemens", "6ES7 315-2AH14", true, 2, "2026-10-14 10:00:00");
        quote("Omron", "E3Z-D61", true, 1, "2026-10-16 10:00:00");
        quote("Omron", "E3Z-D62", false, null, "2026-10-16 11:00:00");
        quote("Siemens", "6ES7 412-2XJ05", true, 1, "2026-10-07 11:00:00");
        loginAsAdmin("it_ns_admin");
        String admin = token("it_ns_admin");

        JsonNode r = ok(call(get(API).param("period", "WEEK").param("date", "2026-10-14"), admin));
        assertEquals("2026-10-12", r.path("dateFrom").asText());
        assertEquals("2026-10-18", r.path("dateTo").asText());
        assertEquals(4, r.path("totals").path("models").asInt(), "同一型号写法不同算一个：" + r);
        assertEquals(2, r.path("totals").path("noStock").asInt(), "按最后一次回价，后来有价的不算无货");
        eq("50.0", r.path("totals").path("rate"));
        assertEquals(2, r.path("totals").path("brandCount").asInt());
        assertEquals(1, r.path("previous").path("noStock").asInt());
        eq("100.0", r.path("previous").path("rate"));
        assertEquals(2, r.path("brands").size());
        JsonNode siemens = r.path("brands").get(0).path("name").asText().equals("Siemens") ? r.path("brands").get(0) : r.path("brands").get(1);
        assertEquals(2, siemens.path("models").asInt());
        assertEquals(1, siemens.path("noStock").asInt());
        assertEquals(1, siemens.path("reasons").size());
        assertEquals(1, r.path("categories").size(), "没关联品类的归未分类");
        assertEquals("未分类", r.path("categories").get(0).path("name").asText());
        assertEquals(8, r.path("trend").size());
        assertEquals("10-12", r.path("trend").get(7).path("label").asText());
        assertEquals("10-05", r.path("trend").get(6).path("label").asText());

        JsonNode m = ok(call(get(API).param("period", "MONTH").param("date", "2026-10-31"), admin));
        assertEquals(5, m.path("totals").path("models").asInt());
        assertEquals(3, m.path("totals").path("noStock").asInt());
        assertEquals("2026-10", m.path("trend").get(7).path("label").asText());
        assertTrue(call(get(API).param("period", "YEAR"), admin).path("message").asText().contains("按周或按月"));

        // 点品类跳到询价记录：按一级品类筛选（关联不到时为空）
        JsonNode h = ok(call(json(post(HISTORY + "/page"), "{\"noStock\":true,\"categoryId\":-1}"), admin));
        assertEquals(0, h.path("total").asInt());
    }

    /** 一条客户询盘带一个型号的回价 */
    private void quoteFor(long customer, long owner, String model, boolean noStock, String quotedAt) {
        TenantContext.setTenantId(0);
        String code = "ITNS" + System.nanoTime() % 1_000_000_000L;
        jdbc.update("insert into customer_inquiry (tenant_id, inquiry_code, customer_id, inquiry_date, quote_deadline, status, owner_id, "
                + "total_item_count, priced_item_count, customer_type) values (0, ?, ?, '2026-10-13', '2026-10-13', 2, ?, 1, 0, 1)", code, customer, owner);
        long inquiry = jdbc.queryForObject("select id from customer_inquiry where inquiry_code = ?", Long.class, code);
        jdbc.update("insert into inquiry_item (tenant_id, customer_inquiry_id, line_no, brand, brand_key, original_model, confirmed_model, "
                + "model_key, quantity, quote_status, price_source) values (0, ?, 1, 'Siemens', 'siemens', ?, ?, ?, 1, 1, 2)",
                inquiry, model, model, PriceKeys.model(model));
        long item = jdbc.queryForObject("select max(id) from inquiry_item where customer_inquiry_id = ?", Long.class, inquiry);
        jdbc.update("insert into sourcing_quote (tenant_id, inquiry_item_id, customer_inquiry_id, brand, brand_key, model, model_key, channel, "
                        + "currency_code, no_stock, quoted_by, quoted_at, status) values (0, ?, ?, 'Siemens', ?, ?, ?, 2, 'CNY', ?, ?, ?, 2)",
                item, inquiry, priceKeys.brand("Siemens").brandKey(), model, PriceKeys.model(model), noStock ? 1 : 0, BUYER_LIN, quotedAt);
    }

    /** 12-15 反馈第 4 条（feedback-1215）：无货按客户、按业务员排；客户带本期成交额与占比；点数字能筛询价记录 */
    @Test
    void byCustomerAndSales_withSalesShare_andHistoryFilters() throws Exception {
        long acme = customer("Acme GmbH", "germany");
        long beta = customer("Beta Ltd", "india");
        quoteFor(acme, BUYER_LIN, "6ES7 214-1AG40", true, "2026-10-13 09:00:00");
        quoteFor(acme, BUYER_LIN, "6ES7 315-2AH14", true, "2026-10-14 09:00:00");
        quoteFor(acme, BUYER_LIN, "6ES7 412-2XJ05", false, "2026-10-14 10:00:00");
        quoteFor(beta, BUYER_JIANG, "6ES7 214-1AG40", false, "2026-10-15 09:00:00");
        quoteFor(beta, BUYER_JIANG, "6ES7 516-3AN01", true, "2026-10-15 10:00:00");
        jdbc.update("insert into sales_order (tenant_id, so_no, sales_date, customer_id, currency_code, exchange_rate, total_amount,"
                + " total_amount_cny, status) values (0, 'IT-NS-1', '2026-10-14', ?, 'CNY', 1, 3000, 3000, 1)", acme);
        jdbc.update("insert into sales_order (tenant_id, so_no, sales_date, customer_id, currency_code, exchange_rate, total_amount,"
                + " total_amount_cny, status) values (0, 'IT-NS-2', '2026-10-15', ?, 'CNY', 1, 1000, 1000, 1)", beta);
        jdbc.update("insert into sales_order (tenant_id, so_no, sales_date, customer_id, currency_code, exchange_rate, total_amount,"
                + " total_amount_cny, status) values (0, 'IT-NS-3', '2026-10-15', ?, 'CNY', 1, 9000, 9000, 2)", beta);
        try {
            loginAsAdmin("it_ns_admin3");
            String admin = token("it_ns_admin3");
            JsonNode r = ok(call(get(API).param("period", "WEEK").param("date", "2026-10-14"), admin));
            assertTrue(r.path("amountVisible").asBoolean());
            JsonNode customers = r.path("customers");
            assertEquals(2, customers.size(), customers.toString());
            assertEquals("Acme GmbH", customers.get(0).path("name").asText(), "无货多的在前");
            assertEquals(3, customers.get(0).path("models").asInt());
            assertEquals(2, customers.get(0).path("noStock").asInt());
            eq("66.7", customers.get(0).path("rate"));
            eq("3000", customers.get(0).path("salesAmount"));
            eq("75.0", customers.get(0).path("salesShare"));
            eq("25.0", customers.get(1).path("salesShare"));
            assertEquals(2, customers.get(1).path("models").asInt(), "同一型号两个客户各算一次");

            JsonNode sales = r.path("sales");
            assertEquals(2, sales.size(), sales.toString());
            assertEquals(BUYER_LIN, sales.get(0).path("ownerId").asLong());
            assertEquals(2, sales.get(0).path("noStock").asInt());
            assertEquals(1, sales.get(0).path("customers").asInt());

            // 能看销售订单菜单、但数据范围不是全部的人：有排行，没有成交额
            for (String path : new String[] {"/inquiry/sourcing-stats", "/sales/orders"}) {
                jdbc.update("insert into role_resource (role_code, resource_id, resource_code) select ?, id, '' from resource "
                        + "where path = ? and type = 2 limit 1", BUYER_ROLE, path);
            }
            JsonNode scoped = ok(call(get(API).param("period", "WEEK").param("date", "2026-10-14"), token("it_lin")));
            assertEquals(2, scoped.path("customers").size());
            assertFalse(scoped.path("amountVisible").asBoolean(), "数据范围不是全部：不给成交额");
            assertTrue(scoped.path("customers").get(0).path("salesAmount").isMissingNode()
                    || scoped.path("customers").get(0).path("salesAmount").isNull());

            JsonNode h = ok(call(json(post(HISTORY + "/page"), "{\"noStock\":true,\"customerId\":" + acme + "}"), admin));
            assertEquals(2, h.path("total").asInt(), h.toString());
            h = ok(call(json(post(HISTORY + "/page"), "{\"noStock\":true,\"ownerId\":" + BUYER_JIANG + "}"), admin));
            assertEquals(1, h.path("total").asInt(), h.toString());
        } finally {
            jdbc.update("delete from sales_order where tenant_id = 0 and so_no like 'IT-NS-%'");
        }
    }
}
