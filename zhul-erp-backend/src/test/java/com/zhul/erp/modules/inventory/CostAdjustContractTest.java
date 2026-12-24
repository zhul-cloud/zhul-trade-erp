package com.zhul.erp.modules.inventory;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.modules.sales.SalesContractSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** 成本调整页接口（openspec inventory-costing tasks 4.4，spec finance/inventory-cost「成本调整页」） */
class CostAdjustContractTest extends SalesContractSupport {

    private static final String CA = "/api/v1/finance/cost-adjustments";

    private long first;
    private long second;
    private long product;

    @BeforeEach
    void seed() {
        product = manualProduct("6ES7 214-1AG40-0XB0");
        jdbc.update("insert into inv_batch (tenant_id, batch_no, product_id, source_type, in_date, unit_price_cny) values (0, 'GR20261201001-1', ?, 1, '2026-12-01', 72)",
                product);
        long batch = jdbc.queryForObject("select max(id) from inv_batch where tenant_id = 0", Long.class);
        first = adjust("CA20261205001", "2026-12", 1, "PY20261205003", "12.00", "18.00");
        second = adjust("CA20261102001", "2026-11", 7, "", "-3.00", "0.00");
        jdbc.update("insert into inv_cost_adjust_item (tenant_id, adjust_id, batch_id, product_id, part, warehouse_id, quantity, old_unit_cost,"
                + " new_unit_cost, diff_goods, amount_goods, amount_cny) values (0, ?, ?, ?, 1, 1, 6, 70, 72, 2, 12.00, 12.00)", first, batch, product);
        jdbc.update("insert into inv_cost_adjust_item (tenant_id, adjust_id, batch_id, product_id, part, doc_type, doc_id, doc_no, quantity,"
                + " old_unit_cost, new_unit_cost, diff_goods, amount_goods, amount_cny) values (0, ?, ?, ?, 2, 'SH', 7, 'SH20261203001', 9,"
                + " 70, 72, 2, 18.00, 18.00)", first, batch, product);
    }

    private long adjust(String no, String month, int reason, String source, String stock, String cogs) {
        jdbc.update("insert into inv_cost_adjust (tenant_id, adjust_no, adjust_date, period_month, reason, source_doc_type, source_doc_no,"
                        + " batch_count, first_model, stock_amount, cogs_amount) values (0, ?, ?, ?, ?, ?, ?, 1, '6ES7 214-1AG40-0XB0', ?, ?)",
                no, month + "-05", month, reason, source.isEmpty() ? "" : "PY", source, new BigDecimal(stock), new BigDecimal(cogs));
        return jdbc.queryForObject("select id from inv_cost_adjust where tenant_id = 0 and adjust_no = ?", Long.class, no);
    }

    private JsonNode page(String body) throws Exception {
        return ok(call(json(post(CA + "/page"), body), admin));
    }

    @Test
    void 列表按月份_原因_关键词筛选_带审计字段() throws Exception {
        JsonNode all = page("{}");
        assertEquals(2, all.path("total").asInt());
        JsonNode row = all.path("records").get(0);
        assertEquals("外币付款", page("{\"month\":\"2026-12\"}").path("records").get(0).path("reasonName").asText());
        assertEquals(1, page("{\"reason\":7}").path("total").asInt());
        assertEquals(1, page("{\"keyword\":\"PY20261205003\"}").path("total").asInt());
        assertEquals(1, page("{\"keyword\":\"214-1AG40\"}").path("total").asInt(), "按型号找");
        assertEquals(1, page("{\"keyword\":\"GR20261201001\"}").path("total").asInt(), "按批次号找");
        // 按调整日期范围（含两端）：列表默认近 30 天（UI-139 第 4 批）
        assertEquals("CA20261205001", page("{\"dateFrom\":\"2026-12-05\",\"dateTo\":\"2026-12-05\"}")
                .path("records").get(0).path("adjustNo").asText());
        assertEquals(1, page("{\"dateFrom\":\"2026-12-05\",\"dateTo\":\"2026-12-05\"}").path("total").asInt());
        assertEquals(2, page("{\"dateFrom\":\"2026-11-05\",\"dateTo\":\"2026-12-05\"}").path("total").asInt());
        assertEquals(1, page("{\"dateTo\":\"2026-11-30\"}").path("total").asInt(), "只给结束日期");
        assertEquals(0, page("{\"dateFrom\":\"2026-12-06\"}").path("total").asInt());
        for (String f : new String[]{"createTime", "createBy", "updateTime", "updateBy"}) {
            assertEquals(false, row.path(f).isMissingNode(), f);
        }
    }

    @Test
    void 详情按批次展开在库与已出运() throws Exception {
        JsonNode d = ok(call(get(CA + "/" + first), admin));
        assertEquals("CA20261205001", d.path("adjustNo").asText());
        assertEquals(0, new BigDecimal("30.00").compareTo(d.path("totalAmount").decimalValue()));
        // 详情按算式排（UI-139 第 7 批 C1）：在库调整 + 销售成本调整 + 其他出库调整 = 合计
        assertEquals(0, d.path("stockAmount").decimalValue().add(d.path("cogsAmount").decimalValue())
                .add(d.path("otherAmount").decimalValue()).compareTo(d.path("totalAmount").decimalValue()));
        JsonNode b = d.path("batches").get(0);
        assertEquals("GR20261201001-1", b.path("batchNo").asText());
        assertEquals(15, b.path("quantity").asInt());
        assertEquals("在库", b.path("parts").get(0).path("partName").asText());
        assertEquals("SH20261203001", b.path("parts").get(1).path("docNo").asText());
        assertEquals(9, b.path("parts").get(1).path("quantity").asInt());

        JsonNode r = ok(call(json(put(CA + "/" + first + "/remark"), "{\"remark\":\"12 月付清\"}"), admin));
        assertEquals("12 月付清", r.path("remark").asText());
        assertEquals("修改备注", r.path("logs").get(r.path("logs").size() - 1).path("action").asText());
    }

    @Test
    void 月份合计_只看销售成本调整_导出() throws Exception {
        JsonNode sum = ok(call(get(CA + "/summary").param("month", "2026-12"), admin));
        assertEquals(0, new BigDecimal("12.00").compareTo(sum.path("stockAmount").decimalValue()));
        assertEquals(0, new BigDecimal("18.00").compareTo(sum.path("cogsAmount").decimalValue()));
        assertEquals(1, sum.path("count").asInt());
        assertEquals(1, sum.path("countByReason").path("外币付款").asInt());
        assertEquals(1, page("{\"cogsOnly\":true}").path("total").asInt());
        byte[] xlsx = perform(json(post(CA + "/export"), "{\"month\":\"2026-12\"}"), admin).getContentAsByteArray();
        assertEquals('P', (char) xlsx[0], "xlsx");
    }

    @Test
    void 没有成本调整菜单的人看不到() throws Exception {
        String lin = token("it_lin");
        assertEquals(403, perform(json(post(CA + "/page"), "{}"), lin).getStatus());
        assertEquals(403, perform(get(CA + "/" + first), lin).getStatus());
    }

    @Test
    void 状态筛选与数量_合计只算已生效_确认权限() throws Exception {
        long pending = adjust("CA20261206001", "2026-12", 1, "PY20261206001", "600.00", "20.00");
        jdbc.update("update inv_cost_adjust set status = 1, confirm_reason = '合计 CNY 620.00，达到金额上限 CNY 500.00' where id = ?", pending);
        long cancelled = adjust("CA20261207001", "2026-12", 2, "", "900.00", "0.00");
        jdbc.update("update inv_cost_adjust set status = 3 where id = ?", cancelled);

        JsonNode p = page("{\"month\":\"2026-12\",\"status\":1}");
        assertEquals(1, p.path("total").asInt());
        assertEquals("待确认", p.path("records").get(0).path("statusName").asText());
        for (String k : new String[]{"1", "2", "3"}) {
            assertEquals(1, p.path("statusCounts").path(k).asInt(), "状态 " + k);
        }
        assertEquals(0, page("{\"month\":\"2026-10\"}").path("records").size());

        JsonNode sum = ok(call(get(CA + "/summary").param("month", "2026-12"), admin));
        money("12.00", sum.path("stockAmount"));
        assertEquals(1, sum.path("count").asInt());
        assertEquals(1, sum.path("pendingCount").asInt());
        money("620.00", sum.path("pendingAmount"));
        assertEquals(1, ok(call(get(CA + "/summary").param("month", "2027-01"), admin)).path("pendingCount").asInt(), "以前月份留下的也算");

        assertTrue(ok(call(get(CA + "/" + pending), admin)).path("confirmable").asBoolean());
        assertFalse(ok(call(get(CA + "/" + first), admin)).path("confirmable").asBoolean());
        String body = "{\"stockAmount\":600,\"cogsAmount\":20,\"otherAmount\":0}";
        assertEquals(403, perform(json(post(CA + "/" + pending + "/confirm"), body), token("it_lin")).getStatus());
        // 没有批次指向它：来源已没有差异，确认时自动取消，不生效
        assertEquals(3, ok(call(json(post(CA + "/" + pending + "/confirm"), body), admin)).path("status").asInt());
    }
}
