package com.zhul.erp.modules.sales;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.modules.document.support.Placeholders;
import com.zhul.erp.modules.quotation.support.QuotationPricing;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * openspec feedback-1202-insights「报价单行备注」「PI 行备注带自报价单」：行备注给客户看，默认为空；
 * 采购回价备注、询盘型号备注只作参考，点「带入」才填；报价单 → PI → 订单一路带下去，CI 用订单行的客户备注。
 */
class LineCustomerNoteContractTest extends SalesContractSupport {

    private static final String QT = "/api/v1/quotations";
    private static final String NOTE = "2021 年产，原包装";

    @Test
    void note_isEmptyByDefault_referencesOnly_carriedToPiOrderAndCi() throws Exception {
        long c = customer("PRIME CONTROLS", "United States");
        long q = quotation(c, 1, "USD", null, l("6ES7214-1AG40-0XB0", 2, "1500", "1780"), l("LC2D18B7", 20, "18", "24.50"));
        // 第 1 行：成本取自的采购回价写了内部备注，询盘型号也有备注
        jdbc.update("insert into sourcing_quote (tenant_id, note) values (0, '2021 年产，原包装，闲鱼店')");
        long quote = jdbc.queryForObject("select max(id) from sourcing_quote where tenant_id = 0", Long.class);
        jdbc.update("update quotation_item set cost_quote_id = ? where quotation_id = ? and line_no = 1", quote, q);
        jdbc.update("update inquiry_item set remark = '客户要 2020 年以后的' where id = "
                + "(select inquiry_item_id from quotation_item where quotation_id = ? and line_no = 1)", q);

        // 默认为空，两种内部备注只作参考返回
        JsonNode line = detail(q).path("items").get(0);
        assertEquals("", line.path("customerNote").asText());
        assertEquals("2021 年产，原包装，闲鱼店", line.path("purchaseNote").asText());
        assertEquals("客户要 2020 年以后的", line.path("itemRemark").asText());

        // 业务员带入后改掉内部说法再保存；没传的行不变
        Map<String, Object> body = quoteBody(detail(q));
        items(body).get(0).put("customerNote", "  " + NOTE + " ");
        JsonNode saved = ok(call(json(put(QT + "/" + q), write(body)), admin));
        assertEquals(NOTE, saved.path("items").get(0).path("customerNote").asText());
        assertEquals("", saved.path("items").get(1).path("customerNote").asText());
        items(body).get(0).put("customerNote", "长".repeat(201));
        fail(call(json(put(QT + "/" + q), write(body)), admin));
        // 文字报价：${item.remark} 只输出行备注，两种内部备注都不出现
        long tpl = jdbc.queryForObject("select default_version_id from document_template where tenant_id = 0 and doc_type = 5",
                Long.class);
        String original = jdbc.queryForObject("select content from document_template_version where id = ?", String.class, tpl);
        try {
            jdbc.update("update document_template_version set content = ? where id = ?",
                    "{{#items}}\n${item.model} ${item.remark}\n{{/items}}", tpl);
            String text = ok(call(get(QT + "/" + q + "/text"), admin)).path("text").asText();
            assertTrue(text.contains("6ES7214-1AG40-0XB0 " + NOTE), text);
            assertFalse(text.contains("闲鱼店") || text.contains("客户要"), text);
        } finally {
            jdbc.update("update document_template_version set content = ? where id = ?", original, tpl);
        }

        // 发出后开 PI：PI 行备注取报价单行的；转订单后记为订单行的客户备注，型号备注仍只在系统内
        jdbc.update("update quotation set status = 2 where id = ?", q);
        long pi = sentPi(quotationItemIds(q), null);
        JsonNode piItems = ok(call(get(PI + "/" + pi), admin)).path("version").path("items");
        assertEquals(NOTE, piItems.get(0).path("remark").asText());
        assertEquals("", piItems.get(1).path("remark").asText());
        ok(uploadSlip(pi, "4050.00", "2026-12-02", admin));
        long soId = ok(call(post(PI + "/" + pi + "/convert"), admin)).path("id").asLong();
        Map<String, Object> so = jdbc.queryForMap("select customer_note, remark from sales_order_item where so_id = ? and line_no = 1",
                soId);
        assertEquals(NOTE, so.get("customer_note"));
        assertEquals("", so.get("remark"), "订单行的型号备注不放客户备注");
        JsonNode order = ok(call(get(SO + "/" + soId), admin)).path("items").get(0);
        assertEquals(NOTE, order.path("customerNote").asText());
        assertEquals("客户要 2020 年以后的", order.path("itemRemark").asText(), "型号备注照常在系统内显示");

        // 导出：报价单、PI、CI 都能用 ${item.remark}
        assertTrue(Placeholders.ITEM.contains("item.remark"));
        assertTrue(Placeholders.PI_ITEM.contains("item.remark"));
        assertTrue(Placeholders.CI_ITEM.contains("item.remark"));
    }

    private JsonNode detail(long q) throws Exception {
        return ok(call(get(QT + "/" + q), admin));
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> items(Map<String, Object> body) {
        return (List<Map<String, Object>>) body.get("items");
    }

    /** 由详情生成保存请求（同报价单契约测试） */
    private static Map<String, Object> quoteBody(JsonNode detail) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("currencyCode", detail.path("currencyCode").asText());
        body.put("incoterm", detail.path("incoterm").asText(""));
        body.put("incotermPlace", detail.path("incotermPlace").asText(""));
        body.put("validUntil", detail.path("validUntil").asText(null));
        body.put("remark", detail.path("remark").asText(""));
        List<Map<String, Object>> items = new ArrayList<>();
        for (JsonNode i : detail.path("items")) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", i.path("id").asLong());
            m.put("description", i.path("description").asText(""));
            m.put("leadTime", i.path("leadTime").asInt());
            m.put("warranty", i.path("warranty").asText());
            m.put("quantity", i.path("quantity").asInt());
            // 测试数据直接插库，没有毛利率：按「直接填单价」保存
            m.put("pricingMode", QuotationPricing.MODE_PRICE);
            m.put("marginRate", dec(i.path("marginRate")));
            m.put("markupAmount", dec(i.path("markupAmount")));
            m.put("unitPrice", i.path("unitPrice").decimalValue());
            m.put("replacementModel", i.path("replacementModel").asText(""));
            m.put("noStockReason", i.path("noStockReason").asInt());
            m.put("noStockNote", i.path("noStockNote").asText(""));
            items.add(m);
        }
        body.put("items", items);
        body.put("fees", List.of());
        return body;
    }

    private static java.math.BigDecimal dec(JsonNode n) {
        return n.isMissingNode() || n.isNull() ? null : n.decimalValue();
    }
}
