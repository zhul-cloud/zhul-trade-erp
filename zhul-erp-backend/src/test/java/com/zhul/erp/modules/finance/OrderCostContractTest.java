package com.zhul.erp.modules.finance;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.modules.sales.SalesContractSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** spec finance/order-cost、finance/profit-stats、purchase/bargain-stats 与 sales/sales-order「订单毛利」 */
class OrderCostContractTest extends SalesContractSupport {

    private static final String SO = "/api/v1/sales/orders";
    private static final String FX = "/api/v1/finance/fx-settlements";

    private static final String ORDER_PROFIT = "/api/v1/finance/order-profits";

    private int cnyBank;
    @org.springframework.beans.factory.annotation.Autowired
    private com.zhul.erp.modules.finance.service.FxCutoverService cutover;

    @BeforeEach
    void banks() {
        bankAccount("USD");
        jdbc.update("insert into tenant_bank_account (tenant_id, currency_code, bank_name, account_name, account_no, is_default) "
                + "values (0, 'CNY', '招商银行', '基本户', '6225888866886688', 0)");
        syncFundAccounts();
        cnyBank = jdbc.queryForObject("select max(id) from tenant_bank_account where tenant_id = 0", Integer.class);
    }

    /** 报价 → PI；型号成本价 1000，指定供应商回价为采购成本价 */
    private long pi(long supplierId, String model, String price) throws Exception {
        long c = customer("Surya Prima Mandiri CV", "Indonesia");
        List<Long> items = quotationItemIds(quotation(c, 2, "USD", null, l(model, 1, "1000", price)));
        for (Long i : items) {
            long inquiryItem = jdbc.queryForObject("select inquiry_item_id from quotation_item where id = ?", Long.class, i);
            jdbc.update("insert into sourcing_quote (tenant_id, inquiry_item_id, quoted_by, supplier_id, channel, shop_name) values (0, ?, ?, ?, 4, '')",
                    inquiryItem, BUYER_LIN, supplierId);
            jdbc.update("update quotation_item set cost_quote_id = (select max(id) from sourcing_quote where inquiry_item_id = ?) where id = ?",
                    inquiryItem, i);
        }
        return sentPi(items, null);
    }

    private long convert(long pi) throws Exception {
        JsonNode so = ok(call(json(post(PI + "/" + pi + "/convert"), "{}"), admin));
        return so.path("id").isMissingNode() ? jdbc.queryForObject("select max(id) from sales_order where tenant_id = 0", Long.class)
                : so.path("id").asLong();
    }

    /** 草稿采购订单填单价、开票 3%、确认下单 */
    private long orderPo(long supplierId, String price) throws Exception {
        long draft = jdbc.queryForObject("select max(id) from purchase_order where tenant_id = 0 and supplier_id = ? and status = 1 "
                + "and deleted_at is null", Long.class, supplierId);
        Map<String, Object> body = poBody(po(draft, admin), price);
        body.put("invoiceRequired", true);
        body.put("taxPoint", 3);
        body.put("expectedInvoiceDate", LocalDate.now().plusDays(5).toString());
        body.put("paymentTerms", List.of(Map.of("percent", 100, "trigger", 1, "days", 0)));
        ok(savePo(draft, body, admin));
        ok(confirmPo(draft, admin));
        return draft;
    }

    /** 采购员登记发货、仓库全部合格入库 */
    private void receive(long poId) throws Exception {
        JsonNode po = po(poId, admin);
        long poItem = po.path("items").get(0).path("id").asLong();
        int qty = po.path("items").get(0).path("quantity").asInt();
        JsonNode s = ok(call(json(post("/api/v1/purchase/shipments"), write(Map.of("poId", poId, "carrier", "顺丰",
                "trackingNo", "SF" + System.nanoTime(), "shipDate", LocalDate.now().toString(),
                "items", List.of(Map.of("poItemId", poItem, "quantity", qty))))), admin));
        long shipmentId = s.path("shipment").path("id").asLong();
        JsonNode form = ok(call(get("/api/v1/warehouse/receipts/shipments/" + shipmentId), admin));
        ok(call(json(post("/api/v1/warehouse/receipts"), write(Map.of("shipmentId", shipmentId, "receivedDate", LocalDate.now().toString(),
                "items", List.of(Map.of("shipmentItemId", form.path("shipment").path("items").get(0).path("id").asLong(),
                        "receivedQty", qty, "qualifiedQty", qty, "defectiveQty", 0))))), admin));
    }

    /** 国际运费：一张出运单分摊到订单型号行 */
    private long intlFreight(long soItemId, String amount, int reconciled) {
        jdbc.update("insert into logistics_shipment (tenant_id, sh_no, customer_id, forwarder_id, owner_id, status, freight, reconciled) "
                + "values (0, ?, 0, 0, 0, 2, ?, ?)", "SH" + System.nanoTime(), new BigDecimal(amount), reconciled);
        long sh = jdbc.queryForObject("select max(id) from logistics_shipment where tenant_id = 0", Long.class);
        jdbc.update("insert into freight_allocation (tenant_id, source_type, source_id, outbound_id, box_id, so_item_id, amount) "
                + "values (0, 2, ?, 0, 0, ?, ?)", sh, soItemId, new BigDecimal(amount));
        return sh;
    }

    /** 各部分明细合计等于顶部数字 */
    private static void assertRowsAddUp(JsonNode profit) {
        for (String[] k : new String[][]{{"revenueRows", "revenue"}, {"costRows", "cost"}}) {
            BigDecimal sum = BigDecimal.ZERO;
            for (JsonNode r : profit.path(k[0])) {
                sum = sum.add(r.path("amountCny").decimalValue());
            }
            assertEquals(0, sum.compareTo(profit.path(k[1]).decimalValue()), k[0] + "：" + profit.path(k[0]));
        }
        BigDecimal fx = BigDecimal.ZERO;
        for (JsonNode r : profit.path("fxRows")) {
            fx = fx.add(r.hasNonNull("diffCny") ? r.path("diffCny").decimalValue() : BigDecimal.ZERO);
        }
        assertEquals(0, fx.compareTo(profit.path("fxDiff").decimalValue()));
    }

    private JsonNode detail(long soId) throws Exception {
        return ok(call(get(SO + "/" + soId), admin));
    }

    /** 出运前国际运费按订单运费估算，计入实际成本；整行出运后改用出运单的实际运费（spec finance/order-cost） */
    @Test
    void estimatedFreight_beforeShipment_replacedByActualAfterShipped() throws Exception {
        long sup = supplier("宁波伺服", null);
        long pi = pi(sup, "LXM32AD18N4", "100");
        ok(uploadSlip(pi, "1.00", LocalDate.now().toString(), admin));
        long so = convert(pi);
        long soItem = jdbc.queryForObject("select id from sales_order_item where so_id = ?", Long.class, so);
        BigDecimal before = detail(so).path("cost").path("cost").decimalValue();
        jdbc.update("update sales_order_fee set deleted_at = now() where so_id = ?", so);
        jdbc.update("insert into sales_order_fee (tenant_id, so_id, fee_name, fee_type, amount, amount_cny) values (0, ?, 'Shipping Cost', 1, 60, 412.50)", so);
        jdbc.update("insert into sales_order_fee (tenant_id, so_id, fee_name, fee_type, amount, amount_cny) values (0, ?, 'Bank Charge', 1, 30, 206.25)", so);

        JsonNode cost = detail(so).path("cost");
        JsonNode line = cost.path("lines").get(0);
        money("412.50", line.path("estimatedInternational"));
        assertEquals(0, line.path("shippedQty").asInt());
        assertEquals(0, before.add(new BigDecimal("412.50")).compareTo(cost.path("cost").decimalValue()), "只有运费计入，银行费用不算");
        JsonNode src = line.path("sources").path("international").get(0);
        assertEquals("ESTIMATE", src.path("type").asText());
        assertTrue(src.path("note").asText().contains("Shipping Cost USD 60.00"), src.toString());
        assertTrue(cost.path("pending").toString().contains("国际运费还没出运，按订单运费估算"), cost.path("pending").toString());

        // 整行装上已出运的出运单：不再估算，用实际运费
        long sh = intlFreight(soItem, "300", 0);
        jdbc.update("insert into outbound_order (tenant_id, ob_no, so_id, customer_id, status, logistics_id) values (0, ?, ?, 0, 3, ?)",
                "OB" + System.nanoTime(), so, sh);
        long ob = jdbc.queryForObject("select max(id) from outbound_order where tenant_id = 0", Long.class);
        jdbc.update("insert into outbound_order_item (tenant_id, outbound_id, so_item_id, quantity) values (0, ?, ?, 1)", ob, soItem);
        cost = detail(so).path("cost");
        line = cost.path("lines").get(0);
        assertTrue(line.path("estimatedInternational").decimalValue().signum() == 0, line.toString());
        money("300.00", line.path("international"));
        assertEquals(1, line.path("shippedQty").asInt(), "出运单上没有库存流水也算已出运（audit BUS-099）");
        assertEquals(0, before.add(new BigDecimal("300.00")).compareTo(cost.path("cost").decimalValue()));
        assertTrue(cost.path("pending").toString().contains("国际运费还没对账"));
    }

    /** 结汇手续费：有差异单的计入汇兑损益；启用前没有差异单的仍算订单成本，已结账月份的切换后也不变 */
    @Test
    void fxFee_inOrderOnlyWithoutDifference_cutoverMovesOpenMonthOnly() throws Exception {
        long sup = supplier("宁波伺服", null);
        long pi = pi(sup, "LXM32AD18N4", "100");
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("paymentMethod", "ALIBABA_TA");
        body.put("platformOrderNo", "317394886001028012");
        body.put("amount", "100");
        body.put("platformFee", "0");
        body.put("receiptDate", LocalDate.now().toString());
        body.put("bankAccountId", platformAccount("proforma_invoice", pi, "ALIBABA_TA"));
        ok(call(json(post(PI + "/" + pi + "/platform-receipts"), write(body)), admin));
        long so = convert(pi);
        JsonNode before = detail(so).path("cost");
        Map<String, Object> fx = new HashMap<>();
        fx.put("settleDate", LocalDate.now().toString());
        fx.put("currencyCode", "USD");
        fx.put("amount", "100");
        fx.put("amountCny", "707.85");
        fx.put("feeAmount", "1");
        fx.put("bankAccountId", cnyBank);
        fx.put("idempotencyKey", UUID.randomUUID().toString());
        ok(call(json(post(FX), write(fx)), admin));
        BigDecimal fee = jdbc.queryForObject("select sum(fee_amount_cny) from fin_fx_settlement_allocation where tenant_id = 0"
                + " and deleted_at is null", BigDecimal.class);
        assertTrue(fee.signum() > 0);
        assertEquals(before.path("profit"), detail(so).path("cost").path("profit"), "手续费在差异单里，不算订单成本");

        // 启用前的旧单：没有差异单，手续费仍算订单成本
        jdbc.update("delete from fin_fx_difference_item where tenant_id = 0");
        jdbc.update("delete from fin_fx_difference where tenant_id = 0");
        BigDecimal old = before.path("profit").decimalValue().subtract(fee);
        money(old.toPlainString(), detail(so).path("cost").path("profit"));

        // 所在月份已结账：切换后不变
        String month = LocalDate.now().toString().substring(0, 7);
        jdbc.update("insert into inv_period (tenant_id, period_month, status) values (0, ?, 1)", month);
        assertEquals(0, cutover.execute(0).getOrders().size());
        money(old.toPlainString(), detail(so).path("cost").path("profit"));

        // 未结账：手续费转到差异单，收入不变、毛利变化列入清单
        jdbc.update("delete from inv_period where tenant_id = 0 and period_month = ?", month);
        var done = cutover.execute(0);
        assertEquals(1, done.getOrders().size());
        assertEquals(0, done.getRevenueChange().signum());
        assertEquals(0, fee.compareTo(done.getProfitChange()));
        assertEquals(before.path("profit"), detail(so).path("cost").path("profit"));
    }

    @Test
    void actualCost_settled_pending_listProfitSort_profitStats_bargainStats() throws Exception {
        long sup = supplier("智能工业产品服务", null);
        // 订单一：信保收款 USD 309.19（手续费 9.19），记账汇率 7.15，之后按 6.69 结汇、收入与毛利不变；采购 ¥800（目标 ¥1,000），开票 3%；国际运费 ¥395
        long pi = pi(sup, "6AV2123-2JB03-0AX0", "309.19");
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("paymentMethod", "ALIBABA_TA");
        body.put("platformOrderNo", "317394886001028011");
        body.put("amount", "309.19");
        body.put("platformFee", "9.19");
        body.put("receiptDate", LocalDate.now().toString());
        body.put("bankAccountId", platformAccount("proforma_invoice", pi, "ALIBABA_TA"));
        ok(call(json(post(PI + "/" + pi + "/platform-receipts"), write(body)), admin));
        long so = convert(pi);
        long poId = orderPo(sup, "800");
        receive(poId);
        long soItem = jdbc.queryForObject("select id from sales_order_item where so_id = ?", Long.class, so);
        long sh = intlFreight(soItem, "395", 1);

        JsonNode cost = detail(so).path("cost");
        assertTrue(cost.path("settled").asBoolean(), "收齐就算已定，不要求已结汇");
        money("2210.71", cost.path("revenue"));
        money("926.00", cost.path("profit"));

        Map<String, Object> fx = new HashMap<>();
        fx.put("settleDate", LocalDate.now().toString());
        fx.put("currencyCode", "USD");
        fx.put("amount", "300");
        fx.put("amountCny", "2007");
        fx.put("bankAccountId", cnyBank);
        fx.put("slipVerified", true);
        fx.put("idempotencyKey", UUID.randomUUID().toString());
        ok(call(json(post(FX), write(fx)), admin));

        JsonNode d = detail(so);
        cost = d.path("cost");
        money("2210.71", cost.path("revenue"));
        money("65.71", cost.path("receiptFee"));
        JsonNode line = cost.path("lines").get(0);
        money("800.00", line.path("purchase"));
        money("24.00", line.path("invoice"));
        money("395.00", line.path("international"));
        money("1284.71", cost.path("cost"));
        money("926.00", cost.path("profit"));
        money("41.89", cost.path("profitRate"));
        assertTrue(cost.path("settled").asBoolean(), cost.path("pending").toString());
        assertEquals("SH", line.path("sources").path("international").get(0).path("no").asText().substring(0, 2));
        assertEquals(poId, line.path("sources").path("purchase").get(0).path("id").asLong());
        money("926.00", d.path("margin").path("profitCny"));
        assertFalse(d.path("margin").path("estimated").asBoolean());

        // 运费账单还没确认时为未结算
        jdbc.update("update logistics_shipment set reconciled = 0 where id = ?", sh);
        cost = detail(so).path("cost");
        assertFalse(cost.path("settled").asBoolean());
        assertTrue(cost.path("pending").toString().contains("国际运费还没对账"));

        // 客户指定货代（送货运费照算）、运费为 0 的出运没有账单可对，不等对账（BUS-134）
        jdbc.update("update logistics_shipment set customer_forwarder = 1 where id = ?", sh);
        cost = detail(so).path("cost");
        assertTrue(cost.path("settled").asBoolean(), cost.path("pending").toString());
        money("395.00", cost.path("lines").get(0).path("international"));
        assertTrue(cost.path("lines").get(0).path("internationalSettled").asBoolean());
        assertEquals("不用对账", cost.path("lines").get(0).path("sources").path("international").get(0).path("note").asText());
        jdbc.update("update logistics_shipment set customer_forwarder = 0, freight = 0 where id = ?", sh);
        assertTrue(detail(so).path("cost").path("settled").asBoolean());
        jdbc.update("update logistics_shipment set freight = 395, reconciled = 1 where id = ?", sh);

        // 订单二：只上传了水单、没到账，收入按销售额折人民币，未结算
        long sup2 = supplier("宁波伺服", null);
        long pi2 = pi(sup2, "LXM32AD18N4", "100");
        ok(uploadSlip(pi2, "1.00", LocalDate.now().toString(), admin));
        long so2 = convert(pi2);
        JsonNode cost2 = detail(so2).path("cost");
        assertTrue(cost2.path("pending").toString().contains("货款没收齐"));
        assertTrue(cost2.path("pending").toString().contains("1 个型号没下采购订单"));
        money("1000.00", cost2.path("lines").get(0).path("purchase"));

        // 列表：毛利列与按毛利排序
        JsonNode asc = ok(call(json(post(SO + "/page"), write(Map.of("sortField", "profit", "sortOrder", "ascend"))), admin));
        assertEquals(so2, asc.path("records").get(0).path("id").asLong());
        JsonNode desc = ok(call(json(post(SO + "/page"), write(Map.of("sortField", "profit", "sortOrder", "descend"))), admin));
        assertEquals(so, desc.path("records").get(0).path("id").asLong());
        money("926.00", desc.path("records").get(0).path("profit"));
        assertTrue(desc.path("records").get(0).path("profitSettled").asBoolean());

        // 订单利润（spec finance/order-profit）：差异单待确认时计入差额、仍是暂估，确认后为最终
        JsonNode waiting = ok(call(get(ORDER_PROFIT + "/" + so), admin));
        money("-138.00", waiting.path("fxDiff"));
        assertFalse(waiting.path("finished").asBoolean());
        String hd = jdbc.queryForObject("select difference_no from fin_fx_difference where tenant_id = 0", String.class);
        assertEquals("汇兑差异单 " + hd + " 还没确认", waiting.path("pending").get(0).asText());
        ok(call(json(post("/api/v1/finance/fx-differences/" + jdbc.queryForObject("select id from fin_fx_difference where tenant_id = 0",
                Long.class) + "/confirm"), write(Map.of("note", "已核对水单"))), admin));
        JsonNode profit = ok(call(get(ORDER_PROFIT).param("soNo", " " + d.path("soNo").asText() + " "), admin));
        assertEquals(so, profit.path("soId").asLong());
        assertTrue(profit.path("finished").asBoolean(), profit.path("pending").toString());
        money("2210.71", profit.path("revenue"));
        money("1284.71", profit.path("cost"));
        money("926.00", profit.path("profit"));
        money("788.00", profit.path("profitAfterFx"));
        // 788 ÷ (2210.71 − 138.00) = 38.02%
        money("38.02", profit.path("profitAfterFxRate"));
        assertRowsAddUp(profit);
        assertEquals("客户付款", profit.path("revenueRows").get(0).path("label").asText());
        money("309.19", profit.path("revenueRows").get(0).path("amount"));
        JsonNode fxRow = profit.path("fxRows").get(0);
        assertEquals(1, profit.path("fxRows").size());
        money("300.00", fxRow.path("amount"));
        money("6.69", fxRow.path("settleRate"));
        money("2007.00", fxRow.path("actualCny"));
        money("2145.00", fxRow.path("bookCny"));
        assertEquals(hd, fxRow.path("differenceNo").asText());
        assertEquals("没有找到这张订单，或你没有权限查看",
                fail(call(get(ORDER_PROFIT).param("soNo", "SO19990101001"), admin)).path("message").asText());
        assertEquals("请输入销售单号", fail(call(get(ORDER_PROFIT).param("soNo", " "), admin)).path("message").asText());

        // 没收齐的订单按订单合计计收入
        JsonNode unpaid = ok(call(get(ORDER_PROFIT + "/" + so2), admin));
        assertFalse(unpaid.path("paid").asBoolean());
        assertFalse(unpaid.path("finished").asBoolean());
        assertEquals("订单合计", unpaid.path("revenueRows").get(0).path("label").asText());
        assertRowsAddUp(unpaid);

        // 利润统计
        JsonNode stats = ok(call(get("/api/v1/finance/profit-stats").param("groupBy", "MONTH"), admin));
        assertEquals(2, stats.path("summary").path("orderCount").asInt());
        assertEquals(1, stats.path("summary").path("estimatedCount").asInt());
        money("2210.71", stats.path("summary").path("onlineRevenue"));
        JsonNode settledOnly = ok(call(get("/api/v1/finance/profit-stats").param("finished", "true"), admin));
        assertEquals(1, settledOnly.path("summary").path("orderCount").asInt());
        money("926.00", settledOnly.path("summary").path("profit"));
        money("41.89", settledOnly.path("summary").path("profitRate"));
        // spec finance/order-profit：300 美元按 6.69 结汇，账面 7.15，差 -138.00；毛利不变，结汇后利润 788.00
        money("-138.00", settledOnly.path("summary").path("fxDiff"));
        money("788.00", settledOnly.path("summary").path("profitAfterFx"));
        JsonNode finishedRow = settledOnly.path("groups").get(0).path("orders").get(0);
        money("788.00", finishedRow.path("profitAfterFx"));
        assertTrue(finishedRow.path("finished").asBoolean());
        JsonNode estimatedOnly = ok(call(get("/api/v1/finance/profit-stats").param("finished", "false"), admin));
        assertEquals(1, estimatedOnly.path("summary").path("orderCount").asInt());
        assertEquals(1, estimatedOnly.path("statusCounts").path("finished").asInt(), "数量不受利润状态筛选影响");
        assertEquals(so2, estimatedOnly.path("groups").get(0).path("orders").get(0).path("soId").asLong());
        // openspec feedback-1119：按客户分组带客户三行信息（名称、新老、国家与主要联系人），按收入从高到低
        JsonNode byCustomer = ok(call(get("/api/v1/finance/profit-stats").param("groupBy", "CUSTOMER"), admin)).path("groups");
        for (int i = 1; i < byCustomer.size(); i++) {
            assertTrue(byCustomer.get(i - 1).path("totals").path("revenue").decimalValue()
                    .compareTo(byCustomer.get(i).path("totals").path("revenue").decimalValue()) >= 0, "按收入从高到低：" + byCustomer);
        }
        JsonNode firstGroup = byCustomer.get(0);
        assertTrue(firstGroup.path("customerType").asInt() > 0, firstGroup.toString());
        assertEquals(firstGroup.path("country").asText(), firstGroup.path("orders").get(0).path("customerCountry").asText());
        ok(call(json(post(SO + "/" + so2 + "/cancel"), write(Map.of("reason", "客户不要了"))), admin));
        JsonNode cancelled = ok(call(get(ORDER_PROFIT + "/" + so2), admin));
        assertTrue(cancelled.path("cancelled").asBoolean());
        assertFalse(cancelled.hasNonNull("profit"));
        assertEquals(1, ok(call(get("/api/v1/finance/profit-stats"), admin)).path("summary").path("orderCount").asInt(), "已取消的不计");

        // 砍价统计：目标 ¥1,000、单价 ¥800 → 砍价 ¥200、20%；开票成本 ¥24 单列；质量索赔单列
        long poItem = jdbc.queryForObject("select id from purchase_order_item where po_id = ?", Long.class, poId);
        jdbc.update("insert into receiving_discrepancy (tenant_id, receipt_id, receipt_item_id, po_id, po_item_id, model, type, quantity, "
                + "status, resolution, discount_amount) values (0, 0, 0, ?, ?, 'X', 2, 1, 2, 5, 50)", poId, poItem);
        JsonNode bargain = ok(call(get("/api/v1/purchase/bargain-stats").param("groupBy", "SUPPLIER"), admin));
        JsonNode sum = bargain.path("summary");
        money("800.00", sum.path("purchaseAmount"));
        money("200.00", sum.path("bargainAmount"));
        money("20.00", sum.path("bargainRate"));
        money("24.00", sum.path("invoiceCost"));
        money("50.00", sum.path("claimAmount"));
        assertEquals("智能工业产品服务", bargain.path("groups").get(0).path("label").asText());
        money("50.00", detail(so).path("cost").path("lines").get(0).path("claim"));
    }
}
