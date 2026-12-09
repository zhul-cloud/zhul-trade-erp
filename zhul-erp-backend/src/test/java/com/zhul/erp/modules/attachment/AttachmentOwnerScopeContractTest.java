package com.zhul.erp.modules.attachment;

import com.zhul.erp.support.TenantContractSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/** 附件链接跟随所属单据的数据范围（audit SEC-005）：同租户内看不到单据的人拿不到附件链接 */
class AttachmentOwnerScopeContractTest extends TenantContractSupport {

    /** IntegrationTestBase.loginWithResources 建的测试用户 ID */
    private static final long ME = 99000002L;
    private static final long SOMEONE_ELSE = 99000097L;

    private long mine;
    private long others;

    @BeforeEach
    void data() {
        cleanup();
        jdbc.update("insert into sales_order (tenant_id, so_no, owner_id, status) values (0, 'ITATT-MINE', ?, 1), (0, 'ITATT-OTHER', ?, 1)",
                ME, SOMEONE_ELSE);
        mine = attachment("SALES_ORDER", orderId("ITATT-MINE"), 0);
        others = attachment("SALES_ORDER", orderId("ITATT-OTHER"), 0);
    }

    @AfterEach
    void cleanup() {
        jdbc.update("delete from biz_attachment where file_key like 'it-att/%'");
        jdbc.update("delete from sales_order where so_no like 'ITATT-%'");
        jdbc.update("delete from quotation where quotation_no like 'ITATT-%'");
        jdbc.update("delete from proforma_invoice where pi_no like 'ITATT-%'");
        jdbc.update("delete from customer_inquiry where inquiry_code like 'ITATT-%'");
    }

    private long orderId(String no) {
        return jdbc.queryForObject("select id from sales_order where so_no = ?", Long.class, no);
    }

    private long attachment(String ownerType, long ownerId, long uploadedBy) {
        String key = "it-att/" + System.nanoTime() + ".pdf";
        jdbc.update("insert into biz_attachment (tenant_id, owner_type, owner_id, storage, file_key, file_name, content_type, uploaded_by) "
                + "values (0, ?, ?, 'LOCAL', ?, 'a.pdf', 'application/pdf', ?)", ownerType, ownerId, key, uploadedBy);
        return jdbc.queryForObject("select id from biz_attachment where file_key = ?", Long.class, key);
    }

    private int status(long attachmentId, String token) throws Exception {
        return perform(get("/api/v1/attachments/" + attachmentId + "/url"), token).getStatus();
    }

    @Test
    void salesStaffOnlyGetsLinksOfOrdersInTheirScope() throws Exception {
        int salesMenu = jdbc.queryForObject("select id from resource where path = '/sales/orders' and type = 2 limit 1", Integer.class);
        loginWithResources("it_att_sales", salesMenu);
        String token = token("it_att_sales", 0);
        assertEquals(200, status(mine, token), "自己负责的订单附件可以预览");
        assertEquals(403, status(others, token), "数据范围仅本人：别人负责的订单附件拿不到链接");

        // 还没挂到单据上的附件只有上传人能看
        assertEquals(200, status(attachment("SALES_ORDER", 0, ME), token));
        assertEquals(403, status(attachment("SALES_ORDER", 0, SOMEONE_ELSE), token));
    }

    /** 报价单、PI、询盘单的附件按单据负责人的数据范围（openspec quote-pi-inquiry-docs） */
    @Test
    void quotationPiInquiryFilesFollowOwnerScope() throws Exception {
        jdbc.update("insert into quotation (tenant_id, quotation_no, owner_id, status) values (0, 'ITATT-QM', ?, 2), (0, 'ITATT-QO', ?, 2)",
                ME, SOMEONE_ELSE);
        jdbc.update("insert into proforma_invoice (tenant_id, pi_no, owner_id, status) values (0, 'ITATT-PM', ?, 2), (0, 'ITATT-PO', ?, 2)",
                ME, SOMEONE_ELSE);
        jdbc.update("insert into customer_inquiry (tenant_id, inquiry_code, owner_id, inquiry_date, quote_deadline) "
                + "values (0, 'ITATT-IM', ?, CURDATE(), CURDATE()), (0, 'ITATT-IO', ?, CURDATE(), CURDATE())", ME, SOMEONE_ELSE);
        String[][] cases = {
                {"QUOTATION", "quotation", "quotation_no", "ITATT-Q", "/quotation/quotations"},
                {"PI", "proforma_invoice", "pi_no", "ITATT-P", "/sales/pi"},
                {"CUSTOMER_INQUIRY", "customer_inquiry", "inquiry_code", "ITATT-I", "/inquiry/customer-inquiries"}};
        for (String[] c : cases) {
            int menu = jdbc.queryForObject("select id from resource where path = ? and type = 2 limit 1", Integer.class, c[4]);
            String user = "it_att_" + c[0].toLowerCase();
            loginWithResources(user, menu);
            String token = token(user, 0);
            String sql = "select id from " + c[1] + " where " + c[2] + " = ?";
            long mineDoc = jdbc.queryForObject(sql, Long.class, c[3] + "M");
            long othersDoc = jdbc.queryForObject(sql, Long.class, c[3] + "O");
            assertEquals(200, status(attachment(c[0], mineDoc, 0), token), c[0] + "：自己负责的单据附件可以预览");
            assertEquals(403, status(attachment(c[0], othersDoc, 0), token), c[0] + "：别人负责的单据附件拿不到链接");
        }
    }

    @Test
    void adminSeesAll() throws Exception {
        loginAsAdmin("it_att_admin");
        assertEquals(200, status(others, token("it_att_admin", 0)));
    }
}
