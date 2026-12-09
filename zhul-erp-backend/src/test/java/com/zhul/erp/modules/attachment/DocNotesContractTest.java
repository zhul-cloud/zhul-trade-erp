package com.zhul.erp.modules.attachment;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.support.TenantContractSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * 报价单、PI、询盘单的「备注与附件」（openspec quote-pi-inquiry-docs）：
 * 改备注、挂附件、删附件只动这一块，不改状态；看不到的单据改不了；已作废（报价、PI）、历史迁移（询盘）只读；
 * 询盘的补充附件与原始附件分开，不进解析。
 */
class DocNotesContractTest extends TenantContractSupport {

    /** IntegrationTestBase.loginWithResources 建的测试用户 ID */
    private static final long ME = 99000002L;
    private static final long SOMEONE_ELSE = 99000097L;

    @BeforeEach
    void data() {
        cleanup();
        jdbc.update("insert into quotation (tenant_id, quotation_no, owner_id, currency_code, status, current_version_no, remark) "
                + "values (0, 'ITNT-QM', ?, 'CNY', 2, 1, 'Lead time subject to stock.'), (0, 'ITNT-QO', ?, 'CNY', 2, 1, '')",
                ME, SOMEONE_ELSE);
        jdbc.update("insert into proforma_invoice (tenant_id, pi_no, owner_id, status) values (0, 'ITNT-PM', ?, 2), (0, 'ITNT-PO', ?, 2)",
                ME, SOMEONE_ELSE);
        jdbc.update("insert into customer_inquiry (tenant_id, inquiry_code, owner_id, status, inquiry_date, quote_deadline, remark) "
                + "values (0, 'ITNT-IM', ?, 6, CURDATE(), CURDATE(), ''), (0, 'ITNT-IO', ?, 6, CURDATE(), CURDATE(), '')",
                ME, SOMEONE_ELSE);
    }

    @AfterEach
    void cleanup() {
        jdbc.update("delete from biz_attachment where file_key like 'it-note/%'");
        jdbc.update("delete from quotation where quotation_no like 'ITNT-%'");
        jdbc.update("delete from proforma_invoice where pi_no like 'ITNT-%'");
        jdbc.update("delete from customer_inquiry where inquiry_code like 'ITNT-%'");
    }

    private long id(String table, String column, String no) {
        return jdbc.queryForObject("select id from " + table + " where " + column + " = ?", Long.class, no);
    }

    /** 刚上传、还没挂到单据上的附件（owner_id = 0，上传人是当前测试用户） */
    private long uploaded(String ownerType) {
        String key = "it-note/" + System.nanoTime() + ".pdf";
        jdbc.update("insert into biz_attachment (tenant_id, owner_type, owner_id, storage, file_key, file_name, content_type, uploaded_by) "
                + "values (0, ?, 0, 'LOCAL', ?, 'signed.pdf', 'application/pdf', ?)", ownerType, key, ME);
        return jdbc.queryForObject("select id from biz_attachment where file_key = ?", Long.class, key);
    }

    private String login(String user, String... menus) {
        int[] ids = new int[menus.length];
        for (int k = 0; k < menus.length; k++) {
            ids[k] = jdbc.queryForObject("select id from resource where path = ? and type = 2 limit 1", Integer.class, menus[k]);
        }
        loginWithResources(user, ids);
        return token(user, 0);
    }

    private String remarkBody(String text) throws Exception {
        return write(Map.of("remark", text));
    }

    private String attachBody(long attachmentId) throws Exception {
        return write(Map.of("ids", java.util.List.of(attachmentId)));
    }

    @Test
    void quotationInternalRemarkAndFiles() throws Exception {
        String token = login("it_note_qt", "/quotation/quotations");
        long mine = id("quotation", "quotation_no", "ITNT-QM");
        String base = "/api/v1/quotations/" + mine;

        JsonNode saved = ok(call(json(put(base + "/internal-remark"), remarkBody("  底价 USD 420  ")), token));
        assertEquals("底价 USD 420", saved.path("remark").asText());
        assertTrue(saved.path("editable").asBoolean());
        JsonNode files = ok(call(json(post(base + "/attachments"), attachBody(uploaded("QUOTATION"))), token)).path("files");
        assertEquals(1, files.size());

        JsonNode detail = ok(call(get(base), token));
        assertEquals("底价 USD 420", detail.path("internalRemark").asText());
        assertEquals("Lead time subject to stock.", detail.path("remark").asText(), "印在报价单上的备注不受影响");
        assertEquals(1, detail.path("files").size());
        assertTrue(detail.path("docEditable").asBoolean());
        assertEquals(2, jdbc.queryForObject("select status from quotation where id = ?", Integer.class, mine), "状态不变");

        long fileId = files.get(0).path("id").asLong();
        assertEquals(0, ok(call(delete(base + "/attachments/" + fileId), token)).path("files").size());

        // 看不到的报价单改不了
        long others = id("quotation", "quotation_no", "ITNT-QO");
        fail(call(json(put("/api/v1/quotations/" + others + "/internal-remark"), remarkBody("x")), token));

        // 已作废只读
        jdbc.update("update quotation set status = 5 where id = ?", mine);
        fail(call(json(put(base + "/internal-remark"), remarkBody("改不了")), token));
        fail(call(json(post(base + "/attachments"), attachBody(uploaded("QUOTATION"))), token));
        assertFalse(ok(call(get(base), token)).path("docEditable").asBoolean());
        assertEquals("底价 USD 420", jdbc.queryForObject("select internal_remark from quotation where id = ?", String.class, mine));
    }

    @Test
    void piInternalRemarkAndFiles() throws Exception {
        String token = login("it_note_pi", "/sales/pi");
        long mine = id("proforma_invoice", "pi_no", "ITNT-PM");
        String base = "/api/v1/sales/pis/" + mine;

        assertEquals("客户分两批付款", ok(call(json(put(base + "/internal-remark"), remarkBody("客户分两批付款")), token))
                .path("remark").asText());
        JsonNode files = ok(call(json(post(base + "/attachments"), attachBody(uploaded("PI"))), token)).path("files");
        assertEquals(1, files.size());
        assertEquals(2, jdbc.queryForObject("select status from proforma_invoice where id = ?", Integer.class, mine), "状态不变");

        long others = id("proforma_invoice", "pi_no", "ITNT-PO");
        fail(call(json(put("/api/v1/sales/pis/" + others + "/internal-remark"), remarkBody("x")), token));

        jdbc.update("update proforma_invoice set status = 4 where id = ?", mine);
        fail(call(json(put(base + "/internal-remark"), remarkBody("改不了")), token));
        fail(call(delete(base + "/attachments/" + files.get(0).path("id").asLong()), token));
    }

    @Test
    void inquiryRemarkAndSupplementaryFiles() throws Exception {
        String token = login("it_note_iq", "/inquiry/customer-inquiries");
        long mine = id("customer_inquiry", "inquiry_code", "ITNT-IM");
        String base = "/api/v1/inquiry/customer-inquiries/" + mine;

        assertEquals("老客户的子公司", ok(call(json(put(base + "/remark"), remarkBody("老客户的子公司")), token)).path("remark").asText());
        assertEquals(1, ok(call(json(post(base + "/files"), attachBody(uploaded("CUSTOMER_INQUIRY"))), token)).path("files").size());

        JsonNode detail = ok(call(get(base), token));
        assertEquals("老客户的子公司", detail.path("remark").asText());
        assertEquals(1, detail.path("files").size());
        assertEquals(0, detail.path("attachments").size(), "补充附件不进原始附件");
        assertTrue(detail.path("docEditable").asBoolean());
        assertEquals(6, jdbc.queryForObject("select status from customer_inquiry where id = ?", Integer.class, mine),
                "补充附件不触发解析，状态不变");

        long others = id("customer_inquiry", "inquiry_code", "ITNT-IO");
        fail(call(json(put("/api/v1/inquiry/customer-inquiries/" + others + "/remark"), remarkBody("x")), token));

        jdbc.update("update customer_inquiry set migrated = 1 where id = ?", mine);
        fail(call(json(put(base + "/remark"), remarkBody("改不了")), token));
        fail(call(json(post(base + "/files"), attachBody(uploaded("CUSTOMER_INQUIRY"))), token));
        assertFalse(ok(call(get(base), token)).path("docEditable").asBoolean());
    }
}
