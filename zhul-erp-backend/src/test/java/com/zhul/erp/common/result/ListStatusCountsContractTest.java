package com.zhul.erp.common.result;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.common.constants.RedisKeyConstants;
import com.zhul.erp.common.utils.JwtUtils;
import com.zhul.erp.support.IntegrationTestBase;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * 列表状态下拉的数量（PageResult.statusCounts，UI-139 第 7 批）：各模块的列表接口按状态返回条数，
 * 口径是列表除状态外的同一组条件——选了某个状态，其他状态的数量不变；关键词、日期等其他条件变了，数量跟着变。
 * 每个用例查一个没有数据的状态，同时验证「按状态筛选不影响数量」。
 */
@AutoConfigureMockMvc
class ListStatusCountsContractTest extends IntegrationTestBase {

    @Autowired private MockMvc mvc;
    @Autowired private JwtUtils jwtUtils;
    @Autowired private StringRedisTemplate redis;
    @Autowired private ObjectMapper objectMapper;

    /** 另一个租户：同名同状态的数据不能算进来 */
    private static final int OTHER_TENANT = 9071;

    private String admin;

    @BeforeEach
    void setUp() {
        cleanup();
        loginAsAdmin("it_sc_admin");
        admin = jwtUtils.generateToken(Map.of("tenantId", 0), "it_sc_admin", 3600);
        redis.opsForValue().set(RedisKeyConstants.TOKEN_PREFIX + admin, "1");
    }

    @AfterEach
    void tearDown() {
        cleanup();
    }

    private void cleanup() {
        jdbc.update("delete from logistics_shipment where tenant_id = 0 and sh_no like 'ITSC%'");
        jdbc.update("delete from supplier_shipment where tenant_id in (0, ?) and sd_no like 'ITSC%'", OTHER_TENANT);
        jdbc.update("delete from inv_warehouse where tenant_id = 0 and forwarder_id in (select id from supplier where tenant_id = 0 and name like 'ITSC%')");
        jdbc.update("delete from supplier_bank_account where supplier_id in (select id from supplier where tenant_id = 0 and name like 'ITSC%')");
        jdbc.update("delete from supplier where tenant_id = 0 and name like 'ITSC%'");
        jdbc.update("delete from inv_other_outbound where tenant_id = 0 and outbound_no like 'ITSC%'");
        jdbc.update("delete from product_series where tenant_id = 0 and series_name like 'ITSC%'");
        jdbc.update("delete from product_brand where tenant_id = 0 and brand_name like 'ITSC%'");
        jdbc.update("delete from `position` where tenant_id in (0, ?) and name like 'ITSC%'", OTHER_TENANT);
        jdbc.update("delete from fin_reimbursement where tenant_id = 0 and reimburse_no like 'ITSC%'");
        jdbc.update("delete from fin_part_time_settlement where tenant_id = 0 and settle_no like 'ITSC%'");
        jdbc.update("delete from purchase_return where tenant_id = 0 and return_no like 'ITSC%'");
        jdbc.update("delete from opportunity where tenant_id = 0 and opportunity_code like 'OPPITSC%'");
        jdbc.update("delete from receiving_discrepancy where tenant_id in (0, ?) and model like 'ITSC%'", OTHER_TENANT);
        jdbc.update("delete from shoot_task where tenant_id in (0, ?) and model like 'ITSC%'", OTHER_TENANT);
        jdbc.update("delete from after_sales where tenant_id in (0, ?) and as_no like 'ITSC%'", OTHER_TENANT);
        jdbc.update("delete from sales_return where tenant_id in (0, ?) and return_no like 'ITSC%'", OTHER_TENANT);
        jdbc.update("delete from return_receipt where tenant_id in (0, ?) and receipt_no like 'ITSC%'", OTHER_TENANT);
    }

    private JsonNode call(MockHttpServletRequestBuilder r) throws Exception {
        r.header("Authorization", "Bearer " + admin);
        JsonNode res = objectMapper.readTree(mvc.perform(r).andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
        assertEquals(0, res.path("code").asInt(), res.toString());
        return res.path("data");
    }

    private JsonNode postJson(String url, Object body) throws Exception {
        return call(post(url).contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(body)));
    }

    /** 断言 statusCounts 恰好是这些状态与条数（没有的状态不返回） */
    private static void assertCounts(JsonNode page, Object... statusAndCount) {
        Map<String, Long> expected = new HashMap<>();
        for (int i = 0; i < statusAndCount.length; i += 2) {
            expected.put(String.valueOf(statusAndCount[i]), ((Number) statusAndCount[i + 1]).longValue());
        }
        Map<String, Long> actual = new HashMap<>();
        page.path("statusCounts").fields().forEachRemaining(e -> actual.put(e.getKey(), e.getValue().asLong()));
        assertEquals(expected, actual, page.toString());
    }

    @Test
    void logisticsShipments() throws Exception {
        // 待出运 2（货代 1、2 各 1）、已出运 1（货代 1）；状态（1-待出运、2-已出运、3-已作废）
        jdbc.update("insert into logistics_shipment (tenant_id, sh_no, customer_id, forwarder_id, status) values "
                + "(0, 'ITSC-SH1', 0, 1, 1), (0, 'ITSC-SH2', 0, 2, 1), (0, 'ITSC-SH3', 0, 1, 2)");
        JsonNode voided = postJson("/api/v1/logistics/shipments/page", Map.of("keyword", "ITSC-SH", "status", 3));
        assertEquals(0, voided.path("total").asInt());
        assertCounts(voided, 1, 2, 2, 1);
        assertCounts(postJson("/api/v1/logistics/shipments/page", Map.of("keyword", "ITSC-SH", "status", 3, "forwarderId", 1)),
                1, 1, 2, 1);
    }

    @Test
    void purchaseShipments() throws Exception {
        // 在途 2（一张上月发货）、已入库 1；状态（1-在途、2-已入库、3-已作废）
        LocalDate today = LocalDate.now();
        jdbc.update("insert into supplier_shipment (tenant_id, sd_no, po_id, status, ship_date) values "
                + "(0, 'ITSC-SD1', 0, 1, ?), (0, 'ITSC-SD2', 0, 1, ?), (0, 'ITSC-SD3', 0, 2, ?)",
                today, today.minusDays(40), today);
        // 另一个租户的同类数据不算（发货记录的租户条件是代码里手写的）
        jdbc.update("insert into supplier_shipment (tenant_id, sd_no, po_id, status, ship_date) values (?, 'ITSC-SD9', 0, 2, ?)",
                OTHER_TENANT, today);
        JsonNode voided = postJson("/api/v1/purchase/shipments/page", Map.of("keyword", "ITSC-SD", "status", 3));
        assertEquals(0, voided.path("total").asInt());
        assertCounts(voided, 1, 2, 2, 1);
        assertCounts(postJson("/api/v1/purchase/shipments/page",
                Map.of("keyword", "ITSC-SD", "status", 3, "shipFrom", today.minusDays(7).toString())), 1, 1, 2, 1);
    }

    @Test
    void forwarders() throws Exception {
        String fw = "/api/v1/logistics/forwarders";
        long a = postJson(fw, Map.of("name", "ITSC 甲货代", "volumeDivisor", 6000)).asLong();
        postJson(fw, Map.of("name", "ITSC 乙货代", "volumeDivisor", 6000));
        postJson(fw, Map.of("name", "ITSC 丙物流", "volumeDivisor", 6000));
        call(put(fw + "/" + a + "/status").contentType(MediaType.APPLICATION_JSON).content("{\"status\":0}"));
        // 状态（0-停用、1-启用）：只看停用时，启用的数量照样给
        JsonNode disabled = call(get(fw + "/page").param("keyword", "ITSC").param("status", "0"));
        assertEquals(1, disabled.path("total").asInt());
        assertCounts(disabled, 1, 2, 0, 1);
        assertCounts(call(get(fw + "/page").param("keyword", "ITSC 丙").param("status", "0")), 1, 1);
    }

    @Test
    void otherOutbounds() throws Exception {
        // 报废（类型 1）已出库 2、转样品（类型 2）已出库 1；状态（1-已出库、2-已作废）
        LocalDate today = LocalDate.now();
        jdbc.update("insert into inv_other_outbound (tenant_id, outbound_no, outbound_type, warehouse_id, outbound_date, status) values "
                + "(0, 'ITSC-OO1', 1, 0, ?, 1), (0, 'ITSC-OO2', 1, 0, ?, 1), (0, 'ITSC-OO3', 2, 0, ?, 1)", today, today, today);
        JsonNode voided = postJson("/api/v1/warehouse/other-outbounds/page", Map.of("keyword", "ITSC-OO", "status", 2));
        assertEquals(0, voided.path("total").asInt());
        assertCounts(voided, 1, 3);
        assertCounts(postJson("/api/v1/warehouse/other-outbounds/page",
                Map.of("keyword", "ITSC-OO", "status", 2, "outboundType", 2)), 1, 1);
    }

    @Test
    void brandsAndSeries() throws Exception {
        // 品牌：核心（等级 2）启用 1、停用 1，普通（等级 0）启用 1；状态（0-已停用、1-启用）
        jdbc.update("insert into product_brand (tenant_id, brand_name, status, brand_level) values "
                + "(0, 'ITSC Brand A', 1, 2), (0, 'ITSC Brand B', 0, 2), (0, 'ITSC Brand C', 1, 0)");
        long brandA = jdbc.queryForObject("select id from product_brand where tenant_id = 0 and brand_name = 'ITSC Brand A'", Long.class);
        long brandC = jdbc.queryForObject("select id from product_brand where tenant_id = 0 and brand_name = 'ITSC Brand C'", Long.class);
        JsonNode brands = call(get("/api/v1/product/brands").param("keyword", "ITSC Brand").param("status", "0"));
        assertEquals(1, brands.path("total").asInt());
        assertCounts(brands, 1, 2, 0, 1);
        assertCounts(call(get("/api/v1/product/brands").param("keyword", "ITSC Brand").param("status", "0").param("brandLevel", "0")),
                1, 1);
        // 等级页签的数量同样跟着关键词和状态走（不带等级本身）：启用的核心 1、普通 1
        JsonNode levels = call(get("/api/v1/product/brands/level-counts").param("keyword", "ITSC Brand").param("status", "1")
                .param("brandLevel", "2"));
        assertEquals(2, levels.path("all").asLong(), levels.toString());
        assertEquals(1, levels.path("2").asLong(), levels.toString());
        assertEquals(0, levels.path("1").asLong(), levels.toString());
        assertEquals(1, levels.path("0").asLong(), levels.toString());

        // 系列：品牌 A 下启用 2、停用 1，品牌 C 下启用 1
        jdbc.update("insert into product_series (tenant_id, brand_id, series_name, status) values "
                + "(0, ?, 'ITSC S1', 1), (0, ?, 'ITSC S2', 1), (0, ?, 'ITSC S3', 0), (0, ?, 'ITSC S4', 1)", brandA, brandA, brandA, brandC);
        JsonNode series = call(get("/api/v1/product/series").param("keyword", "ITSC S").param("status", "0"));
        assertEquals(1, series.path("total").asInt());
        assertCounts(series, 1, 3, 0, 1);
        assertCounts(call(get("/api/v1/product/series").param("keyword", "ITSC S").param("status", "0")
                .param("brandId", String.valueOf(brandC))), 1, 1);
    }

    @Test
    void positions() throws Exception {
        // 状态（0-禁用、1-启用）
        jdbc.update("insert into `position` (tenant_id, name, status) values (0, 'ITSC 采购', 1), (0, 'ITSC 采购主管', 0), (0, 'ITSC 跟单', 1)");
        // 另一个租户的同名岗位不算（岗位经租户拦截器）
        jdbc.update("insert into `position` (tenant_id, name, status) values (?, 'ITSC 采购', 0), (?, 'ITSC 跟单', 1)",
                OTHER_TENANT, OTHER_TENANT);
        JsonNode disabled = call(get("/api/v1/system/positions").param("name", "ITSC").param("status", "0"));
        assertEquals(1, disabled.path("total").asInt());
        assertCounts(disabled, 1, 2, 0, 1);
        assertCounts(call(get("/api/v1/system/positions").param("name", "ITSC 采购").param("status", "1")), 1, 1, 0, 1);
    }

    @Test
    void reimbursements() throws Exception {
        // 申请人 1：待付款 2、已报销 1；申请人 2：待付款 1；状态（1-待付款、2-已报销、3-已撤回）
        jdbc.update("insert into fin_reimbursement (tenant_id, reimburse_no, applicant_id, status) values "
                + "(0, 'ITSC-BX1', 1, 1), (0, 'ITSC-BX2', 1, 1), (0, 'ITSC-BX3', 1, 2), (0, 'ITSC-BX4', 2, 1)");
        JsonNode withdrawn = call(get("/api/v1/finance/reimbursements").param("keyword", "ITSC-BX").param("status", "3"));
        assertEquals(0, withdrawn.path("total").asInt());
        assertCounts(withdrawn, 1, 3, 2, 1);
        assertCounts(call(get("/api/v1/finance/reimbursements").param("keyword", "ITSC-BX").param("status", "3")
                .param("applicantId", "2")), 1, 1);
    }

    @Test
    void partTimeSettlements() throws Exception {
        // 有效：本月付款 2、两个月前付款 1；状态（1-有效、2-已作废）
        LocalDate today = LocalDate.now();
        LocalDate old = today.minusDays(60);
        String sql = "insert into fin_part_time_settlement (tenant_id, settle_no, user_id, period_from, period_to, amount, amount_cny, "
                + "pay_date, bank_account_id, payee_channel, status) values (0, ?, 1, ?, ?, 10.00, 10.00, ?, 0, 1, 1)";
        jdbc.update(sql, "ITSC-JZ1", today, today, today);
        jdbc.update(sql, "ITSC-JZ2", today, today, today);
        jdbc.update(sql, "ITSC-JZ3", old, old, old);
        String pt = "/api/v1/finance/part-time-settlements";
        JsonNode voided = call(get(pt).param("keyword", "ITSC-JZ").param("status", "2"));
        assertEquals(0, voided.path("total").asInt());
        assertCounts(voided, 1, 3);
        assertCounts(call(get(pt).param("keyword", "ITSC-JZ").param("status", "2").param("payFrom", today.minusDays(7).toString())),
                1, 2);
    }

    @Test
    void purchaseReturns() throws Exception {
        // 售后来源（1）：待寄出 1、已完成 2；到货差异来源（2）：已寄出 1；状态（1-待寄出、2-已寄出、3-已完成、4-已作废）
        jdbc.update("insert into purchase_return (tenant_id, return_no, supplier_id, source_type, owner_id, status) values "
                + "(0, 'ITSC-PR1', 1, 1, 1, 1), (0, 'ITSC-PR2', 1, 1, 1, 3), (0, 'ITSC-PR3', 1, 1, 1, 3), (0, 'ITSC-PR4', 1, 2, 1, 2)");
        JsonNode voided = postJson("/api/v1/purchase/returns/page", Map.of("keyword", "ITSC-PR", "status", 4));
        assertEquals(0, voided.path("total").asInt());
        assertCounts(voided, 1, 1, 2, 1, 3, 2);
        assertCounts(postJson("/api/v1/purchase/returns/page", Map.of("keyword", "ITSC-PR", "status", 4, "sourceType", 1)),
                1, 1, 3, 2);
    }

    @Test
    void opportunityStages() throws Exception {
        // 阶段编码 → 条数，另带整组合计 ACTIVE / CLOSED；一条赢单的首次接触在 40 天前；
        // 一条的阶段已不在阶段配置里（历史阶段），按「不在进行中阶段」算进已结束
        LocalDate today = LocalDate.now();
        String sql = "insert into opportunity (tenant_id, opportunity_code, customer_id, owner_id, stage_code, source_channel, "
                + "first_contact_date) values (0, ?, 0, 1, ?, 1, ?)";
        jdbc.update(sql, "OPPITSC001", "S1", today);
        jdbc.update(sql, "OPPITSC002", "S1", today);
        jdbc.update(sql, "OPPITSC003", "S2", today);
        jdbc.update(sql, "OPPITSC004", "WON", today.minusDays(40));
        jdbc.update(sql, "OPPITSC005", "ITSCOLD", today.minusDays(40));
        String page = "/api/v1/crm/opportunities/page";
        JsonNode lost = call(get(page).param("keyword", "OPPITSC").param("stage", "LOST"));
        assertEquals(0, lost.path("total").asInt());
        assertCounts(lost, "S1", 2, "S2", 1, "WON", 1, "ITSCOLD", 1, "ACTIVE", 3, "CLOSED", 2);
        // 「进行中」这种合并的阶段也不影响数量；首次接触日期变了，数量跟着变
        assertCounts(call(get(page).param("keyword", "OPPITSC").param("stage", "ACTIVE")
                .param("from", today.minusDays(7).toString()).param("to", today.toString())),
                "S1", 2, "S2", 1, "ACTIVE", 3, "CLOSED", 0);
    }

    // ---------------------------------------------------------------- 第 8 批：到货差异、售后、销售退货、退货入库、实拍任务（2026-12-09 用户决定 8）

    @Test
    void discrepancies() throws Exception {
        // 少发（类型 1）待处理 2、不良（类型 2）待处理 1；状态（1-待处理、2-已处理）
        jdbc.update("insert into receiving_discrepancy (tenant_id, model, type, status) values "
                + "(0, 'ITSC-DF1', 1, 1), (0, 'ITSC-DF2', 1, 1), (0, 'ITSC-DF3', 2, 1)");
        // 另一个租户的同型号差异（待处理、已处理各 1）不算
        jdbc.update("insert into receiving_discrepancy (tenant_id, model, type, status) values (?, 'ITSC-DF8', 1, 1), (?, 'ITSC-DF9', 1, 2)",
                OTHER_TENANT, OTHER_TENANT);
        String page = "/api/v1/purchase/discrepancies/page";
        JsonNode handled = postJson(page, Map.of("keyword", "ITSC-DF", "status", 2));
        assertEquals(0, handled.path("total").asInt());
        assertCounts(handled, 1, 3);
        assertCounts(postJson(page, Map.of("keyword", "ITSC-DF", "status", 2, "type", 2)), 1, 1);
    }

    @Test
    void shoots() throws Exception {
        // 待拍摄 2、已完成 1；状态（1-待拍摄、2-已完成、3-已跳过）
        jdbc.update("insert into shoot_task (tenant_id, model, brand, status) values "
                + "(0, 'ITSC-ST1', 'ITSCB', 1), (0, 'ITSC-ST2', 'ITSCB', 1), (0, 'ITSC-ST3', 'ITSCB', 2)");
        jdbc.update("insert into shoot_task (tenant_id, model, brand, status) values (?, 'ITSC-ST1', 'ITSCB', 1), (?, 'ITSC-ST9', 'ITSCB', 2)",
                OTHER_TENANT, OTHER_TENANT);
        String page = "/api/v1/warehouse/shoots/page";
        JsonNode skipped = postJson(page, Map.of("keyword", "ITSC-ST", "status", 3));
        assertEquals(0, skipped.path("total").asInt());
        assertCounts(skipped, 1, 2, 2, 1);
        assertCounts(postJson(page, Map.of("keyword", "ITSC-ST1", "status", 3)), 1, 1);
    }

    @Test
    void afterSales() throws Exception {
        // 负责人 1：处理中 2（一张已过截止时间）、待客户确认 1；负责人 2：已结案 1；状态（1-处理中、2-待客户确认、3-已结案、4-已撤销）
        LocalDateTime past = LocalDateTime.now().minusHours(2);
        jdbc.update("insert into after_sales (tenant_id, as_no, customer_id, owner_id, status, due_at) values "
                + "(0, 'ITSC-AS1', 0, 1, 1, ?), (0, 'ITSC-AS2', 0, 1, 1, null), (0, 'ITSC-AS3', 0, 1, 2, null), (0, 'ITSC-AS4', 0, 2, 3, null)",
                past);
        jdbc.update("insert into after_sales (tenant_id, as_no, customer_id, owner_id, status) values (?, 'ITSC-AS1', 0, 1, 1), (?, 'ITSC-AS9', 0, 2, 3)",
                OTHER_TENANT, OTHER_TENANT);
        String page = "/api/v1/sales/after-sales/page";
        JsonNode cancelled = postJson(page, Map.of("keyword", "ITSC-AS", "status", 4));
        assertEquals(0, cancelled.path("total").asInt());
        assertCounts(cancelled, 1, 2, 2, 1, 3, 1);
        assertCounts(postJson(page, Map.of("keyword", "ITSC-AS", "status", 4, "ownerId", 2)), 3, 1);
        // 「需要更新客户」快捷筛选也算在条件里：只剩已过截止时间的那张
        assertCounts(postJson(page, Map.of("keyword", "ITSC-AS", "status", 4, "overdue", true)), 1, 1);
        // 快捷筛选的数量只要总数（countOnly）：不带行和各状态数量
        JsonNode due = postJson(page, Map.of("keyword", "ITSC-AS", "overdue", true, "countOnly", true));
        assertEquals(1, due.path("total").asInt());
        assertEquals(0, due.path("records").size());
        assertTrue(due.path("statusCounts").isMissingNode() || due.path("statusCounts").isNull());
    }

    @Test
    void salesReturns() throws Exception {
        // 仅退货（处理方式 1）：待确认 1、待入库 1、已入库 1；退货退款（2）：待确认 1；状态（1-待确认、2-待入库、3-已入库、4-已作废）
        jdbc.update("insert into sales_return (tenant_id, return_no, after_sales_id, so_id, handling, status) values "
                + "(0, 'ITSC-TH1', 0, 0, 1, 1), (0, 'ITSC-TH2', 0, 0, 2, 1), (0, 'ITSC-TH3', 0, 0, 1, 2), (0, 'ITSC-TH4', 0, 0, 1, 3)");
        jdbc.update("insert into sales_return (tenant_id, return_no, after_sales_id, so_id, handling, status) values "
                + "(?, 'ITSC-TH1', 0, 0, 1, 1), (?, 'ITSC-TH9', 0, 0, 1, 2)", OTHER_TENANT, OTHER_TENANT);
        String page = "/api/v1/sales/returns/page";
        JsonNode voided = postJson(page, Map.of("keyword", "ITSC-TH", "status", 4));
        assertEquals(0, voided.path("total").asInt());
        assertCounts(voided, 1, 2, 2, 1, 3, 1);
        assertCounts(postJson(page, Map.of("keyword", "ITSC-TH", "status", 4, "handling", 2)), 1, 1);
        // 客户名下没有订单：一张也查不到，数量全为 0
        JsonNode noOrder = postJson(page, Map.of("keyword", "ITSC-TH", "customerId", -1));
        assertEquals(0, noOrder.path("total").asInt());
        assertCounts(noOrder);
    }

    @Test
    void returnReceipts() throws Exception {
        // 待入库 2、待处理 1、已处理 1；状态（1-待入库、2-待处理、3-已处理、4-已作废）
        jdbc.update("insert into return_receipt (tenant_id, receipt_no, sales_return_id, after_sales_id, so_id, status) values "
                + "(0, 'ITSC-RR1', 0, 0, 0, 1), (0, 'ITSC-RR2', 0, 0, 0, 1), (0, 'ITSC-RR3', 0, 0, 0, 2), (0, 'ITSC-RR4', 0, 0, 0, 3)");
        jdbc.update("insert into return_receipt (tenant_id, receipt_no, sales_return_id, after_sales_id, so_id, status) values "
                + "(?, 'ITSC-RR1', 0, 0, 0, 1), (?, 'ITSC-RR9', 0, 0, 0, 2)", OTHER_TENANT, OTHER_TENANT);
        String page = "/api/v1/warehouse/returns/page";
        JsonNode voided = postJson(page, Map.of("keyword", "ITSC-RR", "status", 4));
        assertEquals(0, voided.path("total").asInt());
        assertCounts(voided, 1, 2, 2, 1, 3, 1);
        assertCounts(postJson(page, Map.of("keyword", "ITSC-RR3", "status", 4)), 2, 1);
    }
}
