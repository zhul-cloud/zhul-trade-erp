package com.zhul.erp.modules.inquiry;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** 询盘「再下一单」（openspec feedback-1211，spec inquiry/inquiry-intake）：来源校验、确认页预填、不能 AI 解析、来源单号 */
class InquiryReorderContractTest extends InquiryContractSupport {

    private static Map<String, Object> row(String brand, String category, String model, int qty) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("brand", brand);
        m.put("category", category);
        m.put("confirmedModel", model);
        m.put("quantity", qty);
        return m;
    }

    private long submit(String token, long customerId) throws Exception {
        return ok(call(json(post(INQ), "{\"customerId\":" + customerId + ",\"source\":1,\"rawContent\":\"please quote\"}"), token))
                .path("id").asLong();
    }

    private JsonNode reorder(String token, long customerId, long sourceId) throws Exception {
        return call(json(post(INQ), "{\"customerId\":" + customerId + ",\"source\":1,\"sourceInquiryId\":" + sourceId + "}"), token);
    }

    /** 已确认两个型号的询盘（询价中） */
    private long confirmed(String token, long customerId) throws Exception {
        long id = submit(token, customerId);
        ok(call(json(post(INQ + "/" + id + "/confirm"), write(Map.of("rows", List.of(
                row("Omron", "传感器", "E3Z D61", 2), row("Siemens", "PLC", "6ES7214-1AG40-0XB0", 3))))), token));
        return id;
    }

    @Test
    void reorder_prefillsSourceModels_confirmsAsManual_andShowsSourceNo() throws Exception {
        loginAsAdmin("it_inq_admin");
        String admin = token("it_inq_admin");
        long c = customer("Acrobot Technologies", "United Kingdom");
        long src = confirmed(admin, c);
        String srcCode = ok(call(get(INQ + "/" + src), admin)).path("inquiry").path("inquiryCode").asText();
        jdbc.update("update inquiry_item set actual_model = 'E3Z-D61' where customer_inquiry_id = ? and confirmed_model = 'E3Z D61'", src);

        JsonNode created = ok(reorder(admin, c, src));
        long id = created.path("id").asLong();
        assertEquals(1, created.path("status").asInt(), "生成的询盘为待解析");
        assertEquals(src, created.path("sourceInquiryId").asLong());
        assertEquals(srcCode, created.path("sourceInquiryCode").asText());

        JsonNode rows = ok(call(get(INQ + "/" + id + "/draft"), admin)).path("rows");
        assertEquals(2, rows.size(), "预填来源询盘的全部型号");
        assertEquals("E3Z-D61", rows.get(0).path("confirmedModel").asText(), "真实型号优先");
        assertEquals(2, rows.get(0).path("quantity").asInt());
        assertEquals(jdbc.queryForObject("select brand from inquiry_item where customer_inquiry_id = ? and line_no = 1", String.class, src),
                rows.get(0).path("brand").asText(), "品牌照来源型号行");
        assertEquals("6ES7214-1AG40-0XB0", rows.get(1).path("confirmedModel").asText());
        assertEquals(3, rows.get(1).path("quantity").asInt());

        assertEquals("再下一单的询盘没有原文可解析，请直接确认型号",
                call(post(INQ + "/" + id + "/start-parse"), admin).path("message").asText());

        JsonNode detail = ok(call(get(INQ + "/" + id), admin)).path("inquiry");
        assertEquals(srcCode, detail.path("sourceInquiryCode").asText());
        JsonNode page = ok(call(json(post(INQ + "/page"), "{\"keyword\":\"" + created.path("inquiryCode").asText() + "\"}"), admin));
        assertEquals(srcCode, page.path("records").get(0).path("sourceInquiryCode").asText(), "列表也带来源单号");

        ok(call(json(post(INQ + "/" + id + "/confirm"), write(Map.of("rows", List.of(
                row("Siemens", "PLC", "6ES7214-1AG40-0XB0", 5))))), admin));
        assertEquals(2, jdbc.queryForObject("select parse_mode from customer_inquiry where id = ?", Integer.class, id), "确认后记为手动录入");
        assertEquals(5, jdbc.queryForObject("select quantity from inquiry_item where customer_inquiry_id = ? and deleted_at is null",
                Integer.class, id));

        jdbc.update("update customer_inquiry set deleted_at = now() where id = ?", src);
        JsonNode afterDelete = ok(call(get(INQ + "/" + id), admin)).path("inquiry");
        assertEquals(srcCode, afterDelete.path("sourceInquiryCode").asText(), "来源删除后仍显示单号");
        assertEquals(0L, afterDelete.path("sourceInquiryId").asLong(0), "来源删除后不能点开");
    }

    @Test
    void reorder_rejectsUnconfirmedOtherCustomerAndEmptySources() throws Exception {
        loginAsAdmin("it_inq_admin");
        String admin = token("it_inq_admin");
        long c = customer("Acrobot Technologies", "United Kingdom");
        long other = customer("Kansai Robotics", "Japan");

        long pending = submit(admin, c);
        assertTrue(reorder(admin, c, pending).path("message").asText().contains("还没有确认型号"), "待解析的不能再下一单");

        long src = confirmed(admin, c);
        assertEquals("再下一单只能给来源询盘的客户", reorder(admin, other, src).path("message").asText());

        jdbc.update("insert into customer_inquiry (tenant_id, inquiry_code, customer_id, inquiry_date, quote_deadline, status) "
                + "values (0, 'ITNOITEM', ?, curdate(), curdate(), 5)", c);
        long empty = jdbc.queryForObject("select id from customer_inquiry where inquiry_code = 'ITNOITEM'", Long.class);
        assertEquals("询盘 ITNOITEM 没有型号，不能再下一单", reorder(admin, c, empty).path("message").asText());

        jdbc.update("update customer_inquiry set status = 8 where id = ?", src);
        assertEquals(1, ok(reorder(admin, c, src)).path("status").asInt(), "已成交的可以再下一单");
    }
}
