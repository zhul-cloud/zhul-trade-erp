package com.zhul.erp.modules.sales;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * 报价后补充新渠道价（spec inquiry/sourcing-quote、inquiry/part-time-quote-review、inquiry/price-ledger、system/notification）
 * 与报价单取用新成本价（spec quotation/quotation）。询盘、回价、报价、PI 都走真实接口。
 */
class SupplementQuoteContractTest extends SalesContractSupport {

    private static final String QT = "/api/v1/quotations";
    private static final String COST_NODE = "SOURCING_COST_CHANGED";

    /** 已发送的报价：询盘、任务、型号、报价单 */
    private record Sent(long inquiry, long task, List<Long> items, long quotation) {
        long item() {
            return items.get(0);
        }
    }

    private String lin;

    @BeforeEach
    void setUpSupplement() {
        cleanupSupplement();
        lin = token("it_lin");
    }

    @AfterEach
    void cleanupSupplement() {
        jdbc.update("delete from notification where node_code = ?", COST_NODE);
        jdbc.update("delete from fin_part_time_piece where tenant_id = 0");
        jdbc.update("delete from sourcing_task_log where tenant_id = 0");
    }

    // ---------------------------------------------------------------- 造数据

    private static Map<String, Object> entry(String shop, String price, boolean recommended) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("channel", 2);
        m.put("shopName", shop);
        m.put("unitPrice", new BigDecimal(price));
        m.put("itemCondition", 1);
        m.put("leadTime", 1);
        m.put("recommended", recommended);
        return m;
    }

    private long task(long assignee, String... models) throws Exception {
        long c = customer("Wingrid Rocha", "Brazil");
        long inq = ok(call(json(post(INQ), "{\"customerId\":" + c + ",\"source\":1,\"urgent\":false,\"rawContent\":\"rfq\"}"), admin)).path("id").asLong();
        List<Map<String, Object>> rows = new ArrayList<>();
        for (String m : models) {
            rows.add(Map.of("brand", "Mitsubishi", "category", "伺服电机", "confirmedModel", m, "quantity", 2));
        }
        ok(call(json(post(INQ + "/" + inq + "/confirm"), write(Map.of("rows", rows))), admin));
        long task = jdbc.queryForObject("select id from sourcing_task where customer_inquiry_id = ?", Long.class, inq);
        ok(call(json(post(BOARD + "/assign"), "{\"taskIds\":[" + task + "],\"assigneeId\":" + assignee + "}"), admin));
        return task;
    }

    private void submit(String token, long task, long item, Object quotesOrNoStock) throws Exception {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("itemId", item);
        if (quotesOrNoStock instanceof Map<?, ?> q) {
            m.put("quotes", List.of(q));
        } else {
            m.put("noStock", true);
            m.put("noStockReason", 1);
        }
        ok(call(json(put(MY + "/" + task + "/quotes"), write(Map.of("submit", true, "items", List.of(m)))), token));
    }

    private Sent sent(long task) throws Exception {
        long inq = jdbc.queryForObject("select customer_inquiry_id from sourcing_task where id = ?", Long.class, task);
        long q = ok(call(json(post(QT), write(Map.of("inquiryIds", List.of(inq)))), admin)).path("id").asLong();
        sendQuotation(q);
        return new Sent(inq, task, jdbc.queryForList("select id from inquiry_item where sourcing_task_id = ? order by line_no", Long.class, task), q);
    }

    /** 林熙回价 ¥520 后报给客户 */
    private Sent sentAt520() throws Exception {
        long task = task(BUYER_LIN, "HG-SN202BJ");
        submit(lin, task, itemOf(task), entry("供应商甲", "520", true));
        return sent(task);
    }

    private long itemOf(long task) {
        return jdbc.queryForObject("select min(id) from inquiry_item where sourcing_task_id = ?", Long.class, task);
    }

    private void sendQuotation(long id) throws Exception {
        ok(call(json(post(QT + "/" + id + "/send"), "{\"channel\":1}"), admin));
    }

    @SafeVarargs
    private JsonNode supplement(String token, Sent s, Map<String, Object>... entries) throws Exception {
        return call(json(post(MY + "/" + s.task() + "/items/" + s.item() + "/supplements"), write(Map.of("quotes", List.of(entries)))), token);
    }

    private JsonNode remove(String token, Sent s, long quoteId) throws Exception {
        return call(delete(MY + "/" + s.task() + "/items/" + s.item() + "/supplements/" + quoteId), token);
    }

    private long quoteAt(long item, String price) {
        return jdbc.queryForObject("select max(id) from sourcing_quote where inquiry_item_id = ? and unit_price = ? and deleted_at is null",
                Long.class, item, new BigDecimal(price));
    }

    private Long costQuote(long item) {
        return jdbc.queryForObject("select selected_quote_id from inquiry_item where id = ?", Long.class, item);
    }

    private JsonNode myItem(String token, Sent s) throws Exception {
        return ok(call(get(MY + "/" + s.task()), token)).path("items").get(0);
    }

    private JsonNode quotation(long id) throws Exception {
        return ok(call(get(QT + "/" + id), admin));
    }

    private static void failWith(String message, JsonNode res) {
        assertNotEquals(0, res.path("code").asInt(), "应当失败：" + res);
        assertTrue(res.path("message").asText().contains(message), "期望含「" + message + "」，实际 " + res);
    }

    private void pi(long quotation, int status) {
        jdbc.update("insert into proforma_invoice (tenant_id, pi_no, owner_id, status) values (0, ?, ?, ?)", "ITSPPI" + quotation, ADMIN_USER, status);
        jdbc.update("insert into proforma_invoice_item (tenant_id, pi_id, quotation_id, line_no, model, quantity) "
                + "select 0, id, ?, 1, 'x', 1 from proforma_invoice where pi_no = ?", quotation, "ITSPPI" + quotation);
    }

    private List<String> costNotices() {
        return jdbc.queryForList("select content from notification where node_code = ? and deleted_at is null order by id", String.class, COST_NODE);
    }

    // ---------------------------------------------------------------- 能否补充

    @Test
    void gate_followsQuotationStatusAndActivePi() throws Exception {
        long task = task(BUYER_LIN, "HG-SN202BJ");
        long item = itemOf(task);
        submit(lin, task, item, entry("供应商甲", "520", true));
        Sent draftOnly = new Sent(0, task, List.of(item), 0);
        failWith("还没报给客户", supplement(lin, draftOnly, entry("供应商乙", "460", true)));
        assertFalse(myItem(lin, draftOnly).path("supplementAllowed").asBoolean());

        Sent s = sent(task);
        assertTrue(myItem(lin, s).path("supplementAllowed").asBoolean(), "已发送可以补充");
        for (int status : new int[] {3, 7}) {
            jdbc.update("update quotation set status = ? where id = ?", status, s.quotation());
            boolean locked = myItem(lin, s).path("locked").asBoolean();
            assertFalse(myItem(lin, s).path("supplementAllowed").asBoolean(), "状态 " + status + " 不可以补充");
            if (locked) {
                failWith("报价单已成交", supplement(lin, s, entry("供应商乙", "460", true)));
            }
        }
        jdbc.update("update quotation set status = 4 where id = ?", s.quotation());
        assertTrue(myItem(lin, s).path("supplementAllowed").asBoolean(), "未成交、没有 PI 也可以补充");

        jdbc.update("update quotation set status = 2 where id = ?", s.quotation());
        pi(s.quotation(), 2);
        JsonNode blocked = myItem(lin, s);
        assertFalse(blocked.path("supplementAllowed").asBoolean());
        assertEquals("已开 PI ITSPPI" + s.quotation() + "，新谈的价格请在采购订单上修改", blocked.path("supplementBlocked").asText());
        failWith("已开 PI ITSPPI" + s.quotation(), supplement(lin, s, entry("供应商乙", "460", true)));
        failWith("已开 PI", call(json(put(BOARD + "/items/" + s.item() + "/cost-quote"), "{\"quoteId\":" + quoteAt(s.item(), "520") + "}"), admin));

        // 同一型号还在另一张没开 PI 的报价单里：可以
        jdbc.update("insert into quotation (tenant_id, quotation_no, customer_id, status) values (0, 'ITSP2', 0, 2)");
        jdbc.update("insert into quotation_item (tenant_id, quotation_id, customer_inquiry_id, inquiry_item_id, model) "
                + "select 0, id, ?, ?, 'x' from quotation where quotation_no = 'ITSP2' and tenant_id = 0", s.inquiry(), s.item());
        assertTrue(myItem(lin, s).path("supplementAllowed").asBoolean(), "两张报价单，一张没有 PI");
        jdbc.update("update quotation set deleted_at = now() where quotation_no = 'ITSP2'");
        assertFalse(myItem(lin, s).path("supplementAllowed").asBoolean());

        jdbc.update("update proforma_invoice set status = 4 where pi_no = ?", "ITSPPI" + s.quotation());
        assertTrue(myItem(lin, s).path("supplementAllowed").asBoolean(), "PI 作废后恢复");

        jdbc.update("update customer_inquiry set status = 10 where id = ?", s.inquiry());
        assertFalse(myItem(lin, s).path("supplementAllowed").asBoolean(), "询盘取消");
        failWith("询盘单已取消", supplement(lin, s, entry("供应商乙", "460", true)));
        jdbc.update("update customer_inquiry set status = 7 where id = ?", s.inquiry());

        jdbc.update("update sourcing_task set migrated = 1 where id = ?", s.task());
        assertFalse(myItem(lin, s).path("supplementAllowed").asBoolean(), "历史迁移");
        assertNotEquals(0, supplement(lin, s, entry("供应商乙", "460", true)).path("code").asInt());
    }

    // ---------------------------------------------------------------- 补充

    @Test
    void supplement_addsOnly_movesRecommendation_notifiesOwner() throws Exception {
        Sent s = sentAt520();
        // 询盘负责人改成别人，操作人是采购，通知发给负责人
        long old = quoteAt(s.item(), "520");
        jdbc.update("update sourcing_task_assignee set submitted_at = '2026-12-01 10:00:00' where task_id = ?", s.task());
        List<Map<String, Object>> stateBefore = states(s);
        Map<String, Object> oldRow = jdbc.queryForMap("select * from sourcing_quote where id = ?", old);

        ok(supplement(lin, s, entry("供应商乙", "460", true), entry("供应商丙", "480", false)));

        long fresh = quoteAt(s.item(), "460");
        assertEquals(fresh, costQuote(s.item()), "新的推荐报价成为采购成本价");
        Map<String, Object> after = jdbc.queryForMap("select * from sourcing_quote where id = ?", old);
        for (String k : oldRow.keySet()) {
            if (!List.of("recommended", "update_time", "update_by").contains(k)) {
                assertEquals(String.valueOf(oldRow.get(k)), String.valueOf(after.get(k)), "原记录的 " + k + " 不变");
            }
        }
        assertEquals(0, jdbc.queryForObject("select recommended from sourcing_quote where id = ?", Integer.class, old), "原推荐标记转移");
        assertEquals(stateBefore, states(s), "询盘、任务、报价单状态与任务提交时间都不变");
        assertEquals(2, jdbc.queryForObject("select count(*) from sourcing_quote where inquiry_item_id = ? and supplement = 1", Integer.class, s.item()));
        JsonNode quotes = myItem(lin, s).path("quotes");
        assertEquals(3, quotes.size());
        assertEquals(2, quotes.findValues("deletable").stream().filter(JsonNode::asBoolean).count(), "只有补充的可以删除");

        assertEquals(List.of("HG-SN202BJ ¥520.00 → ¥460.00"), costNotices().stream()
                .map(c -> c.replaceAll("^.*?(HG-SN202BJ)", "$1")).toList());
        assertEquals(ADMIN_USER, jdbc.queryForObject("select recipient_id from notification where node_code = ?", Long.class, COST_NODE));

        // 不设推荐：成本价不变，不再通知
        ok(supplement(lin, s, entry("供应商丁", "400", false)));
        assertEquals(fresh, costQuote(s.item()));
        assertEquals(1, costNotices().size());
        // 又降价：同一询盘合并成一条
        ok(supplement(lin, s, entry("供应商戊", "390.01", true)));
        assertEquals(1, costNotices().size());
        assertTrue(costNotices().get(0).contains("¥460.00 → ¥390.01"), costNotices().toString());

        JsonNode history = ok(call(get(BOARD + "/items/" + s.item() + "/history"), admin));
        assertEquals(3, history.findValuesAsText("action").stream().filter("补充新渠道"::equals).count(), history.toString());
        assertEquals(1, history.findValuesAsText("action").stream().filter("首次回价"::equals).count());
        assertTrue(ok(call(get(BOARD).param("status", "3"), admin)).path("tasks").findValuesAsText("id").contains(String.valueOf(s.task())),
                "补充过的任务回到已回价页签，负责人可以改选");
        JsonNode ledger = ok(call(json(post(HISTORY + "/page"), "{\"model\":\"HG-SN202BJ\"}"), admin)).path("records").get(0);
        assertEquals(5, ledger.path("recordCount").asInt(), "补充的记录进询价记录");
    }

    private List<Map<String, Object>> states(Sent s) {
        return List.of(
                jdbc.queryForMap("select status, priced_item_count from customer_inquiry where id = ?", s.inquiry()),
                jdbc.queryForMap("select status, completed_at from sourcing_task where id = ?", s.task()),
                jdbc.queryForMap("select status, total_amount from quotation where id = ?", s.quotation()),
                jdbc.queryForMap("select submitted_at from sourcing_task_assignee where task_id = ? and active = 1", s.task()));
    }

    @Test
    void supplement_rejectsInvalidInputAndStrangers() throws Exception {
        Sent s = sentAt520();
        failWith("单价最多两位小数", supplement(lin, s, entry("乙", "460.005", true)));
        assertNotEquals(0, supplement(lin, s, entry("乙", "-1", true)).path("code").asInt(), "负价");
        assertNotEquals(0, supplement(lin, s, entry("乙", "99999999999999999999", true)).path("code").asInt(), "超大金额");
        failWith("只能标一条推荐报价", supplement(lin, s, entry("乙", "460", true), entry("丙", "450", true)));
        failWith("请至少填写一条报价", supplement(lin, s));
        assertNotEquals(0, supplement(token("it_jiang"), s, entry("乙", "460", true)).path("code").asInt(), "不是处理人");
        assertNotEquals(0, supplement(admin, s, entry("乙", "460", true)).path("code").asInt(), "负责人也不能代填");
        assertEquals(1, jdbc.queryForObject("select count(*) from sourcing_quote where inquiry_item_id = ?", Integer.class, s.item()));

        ok(supplement(lin, s, entry("乙", "0", false)));
        assertEquals(0, new BigDecimal("0").compareTo(jdbc.queryForObject(
                "select unit_price_cny from sourcing_quote where id = ?", BigDecimal.class, quoteAt(s.item(), "0"))), "零价与正常回价一样允许");

        // 含税价换算成不含税后作为成本价
        Map<String, Object> taxed = entry("含税店铺", "519.80", true);
        taxed.put("taxIncluded", true);
        taxed.put("taxRate", 13);
        ok(supplement(lin, s, taxed));
        assertEquals(0, new BigDecimal("460.00").compareTo(jdbc.queryForObject(
                "select unit_price_cny from sourcing_quote where id = ?", BigDecimal.class, costQuote(s.item()))));
        jdbc.update("update sourcing_task set tenant_id = 9 where id = ?", s.task());
        assertNotEquals(0, supplement(lin, s, entry("乙", "400", true)).path("code").asInt(), "别的租户的任务");
        jdbc.update("update sourcing_task set tenant_id = 0 where id = ?", s.task());
    }

    @Test
    void managerPickedCostStays_thenRepick() throws Exception {
        Sent s = sentAt520();
        long old = quoteAt(s.item(), "520");
        ok(call(json(put(BOARD + "/items/" + s.item() + "/cost-quote"), "{\"quoteId\":" + old + "}"), admin));
        ok(supplement(lin, s, entry("供应商乙", "460", true)));
        assertEquals(old, costQuote(s.item()), "负责人指定的成本价不自动变");
        assertTrue(myItem(lin, s).path("costManual").asBoolean());
        assertTrue(costNotices().isEmpty());

        // 开 PI 前负责人可以改选；自己是询盘负责人，不通知自己
        long fresh = quoteAt(s.item(), "460");
        ok(call(json(put(BOARD + "/items/" + s.item() + "/cost-quote"), "{\"quoteId\":" + fresh + "}"), admin));
        assertEquals(fresh, costQuote(s.item()));
        assertTrue(costNotices().isEmpty(), "本人改的不通知自己");
        jdbc.update("update customer_inquiry set owner_id = ? where id = ?", BUYER_JIANG, s.inquiry());
        ok(call(json(put(BOARD + "/items/" + s.item() + "/cost-quote"), "{\"quoteId\":" + old + "}"), admin));
        assertTrue(costNotices().get(0).contains("¥460.00 → ¥520.00"), "涨价也通知");
    }

    @Test
    void noStockItem_getsPrice() throws Exception {
        long task = task(BUYER_LIN, "HG-SN202BJ", "HG-KN43J-S100");
        List<Long> ids = jdbc.queryForList("select id from inquiry_item where sourcing_task_id = ? order by line_no", Long.class, task);
        submit(lin, task, ids.get(0), "NOSTOCK");
        submit(lin, task, ids.get(1), entry("供应商甲", "100", true));
        Sent s = sent(task);
        assertNull(costQuote(s.item()));
        ok(supplement(lin, s, entry("供应商乙", "800", true)));
        assertEquals(2, jdbc.queryForObject("select quote_status from inquiry_item where id = ?", Integer.class, s.item()), "变为已有价格");
        assertTrue(costNotices().get(0).contains("无 → ¥800.00"), costNotices().toString());

        // 报价单原来按无货报：取用后有货，按建议毛利率算售价
        ok(call(post(QT + "/" + s.quotation() + "/revise"), admin));
        JsonNode editing = quotation(s.quotation());
        JsonNode line = editing.path("items").get(0);
        assertTrue(line.path("noStockLine").asBoolean());
        money("800", line.path("newCost").path("costPrice"));
        Map<String, Object> body = quotationBody(editing);
        item(body, 0).put("costQuoteId", line.path("newCost").path("costQuoteId").asLong());
        item(body, 0).put("leadTime", null);
        JsonNode saved = ok(saveQuotation(s.quotation(), body)).path("items").get(0);
        assertFalse(saved.path("noStock").asBoolean());
        assertEquals(1, saved.path("pricingMode").asInt(), "按毛利率定价");
        assertEquals(line.path("newCost").path("suggestedMargin").decimalValue(), saved.path("marginRate").decimalValue());
        assertEquals(1, saved.path("leadTime").asInt(), "没传货期时用新回价的");
        assertTrue(saved.path("unitPrice").decimalValue().signum() > 0);
    }

    @Test
    void statsUnchangedBySupplement() throws Exception {
        long task = task(BUYER_LIN, "HG-SN202BJ", "HG-KN43J-S100");
        List<Long> ids = jdbc.queryForList("select id from inquiry_item where sourcing_task_id = ? order by line_no", Long.class, task);
        submit(lin, task, ids.get(0), "NOSTOCK");
        submit(lin, task, ids.get(1), entry("供应商甲", "100", true));
        Sent s = sent(task);
        String noStock = stats("no-stock");
        String brand = stats("brand-category");
        assertTrue(noStock.contains("Mitsubishi") && brand.contains("Mitsubishi"), "统计里有这张询盘：" + noStock + brand);
        Sent priced = new Sent(s.inquiry(), task, List.of(ids.get(1)), s.quotation());
        ok(supplement(lin, priced, entry("供应商乙", "80", true)));
        assertEquals(brand, stats("brand-category"), "品牌品类统计（含首次回价时长）不变");
        ok(supplement(lin, s, entry("供应商乙", "800", true)));
        assertEquals(noStock, stats("no-stock"), "无货统计不变");
    }

    private String stats(String name) throws Exception {
        return ok(call(get("/api/v1/inquiry/sourcing-stats/" + name), admin)).toString();
    }

    // ---------------------------------------------------------------- 删除

    @Test
    void remove_onlyOwnUnreferencedSupplement_repicksRecommended() throws Exception {
        Sent s = sentAt520();
        long original = quoteAt(s.item(), "520");
        ok(supplement(lin, s, entry("供应商乙", "460", true), entry("供应商丙", "480", false)));
        long best = quoteAt(s.item(), "460");
        long other = quoteAt(s.item(), "480");
        failWith("只能删除自己在报价后补充的记录", remove(lin, s, original));
        assertNotEquals(0, remove(token("it_jiang"), s, best).path("code").asInt());

        ok(remove(lin, s, best));
        assertEquals(other, costQuote(s.item()), "在其余有效记录里重选最低的");
        assertTrue(jdbc.queryForObject("select deleted_at is not null from sourcing_quote where id = ?", Boolean.class, best), "软删除");
        assertTrue(costNotices().get(0).contains("¥460.00 → ¥480.00"));
        failWith("只能删除自己在报价后补充的记录", remove(lin, s, best));

        // 报价单取用后不能删，放弃引用它的新版本前都算引用
        ok(call(post(QT + "/" + s.quotation() + "/revise"), admin));
        take(s);
        String no = quotation(s.quotation()).path("quotationNo").asText();
        failWith("报价单 " + no + " 已取用这条回价", remove(lin, s, other));
        assertEquals(no, myItem(lin, s).path("quotes").findValues("usedByQuotationNo").stream().filter(n -> !n.asText("").isEmpty())
                .findFirst().orElseThrow().asText());
    }

    // ---------------------------------------------------------------- 兼职

    @Test
    void partTimer_supplementNeedsReview_originalKept() throws Exception {
        String wang = token("it_wang");
        long task = task(PART_TIMER, "HG-SN202BJ");
        submit(wang, task, itemOf(task), entry("供应商甲", "2640", false));
        long old = quoteAt(itemOf(task), "2640");
        ok(review(task, itemOf(task), "approve", Map.of("recommendedQuoteId", old, "voids", List.of())));
        Sent s = sent(task);

        ok(supplement(wang, s, entry("供应商乙", "2300", true)));
        assertEquals(old, costQuote(s.item()), "审核前业务员看到的成本价不变");
        long fresh = quoteAt(s.item(), "2300");
        assertEquals(3, jdbc.queryForObject("select status from sourcing_quote where id = ?", Integer.class, fresh));
        JsonNode mine = ok(call(get(MY + "/" + task), wang)).path("items").get(0);
        assertEquals(2, mine.path("quotes").size(), "原有的和补充的都看得到");
        assertTrue(mine.path("costManual").isMissingNode() || mine.path("costManual").isNull(), "兼职不返回成本价由谁指定");
        assertTrue(myTaskIds(wang, false).contains(String.valueOf(task)), "待审核的任务在审核中，不在已回价");
        assertFalse(myTaskIds(wang, true).contains(String.valueOf(task)));

        JsonNode board = ok(call(get(BOARD).param("status", String.valueOf(REVIEW)), admin));
        assertTrue(board.path("tasks").findValuesAsText("id").contains(String.valueOf(task)), "询盘已报价，补充的仍在待审核页签");
        JsonNode row = ok(call(get(BOARD + "/reviews/" + task), admin)).path("items").get(0);
        assertTrue(row.path("supplement").asBoolean());
        money("2640", row.path("currentCost"));
        assertEquals("", row.path("approveBlocked").asText());

        // 退回 → 重新提交：原来那条被替换，不会越积越多
        ok(review(task, s.item(), "reject", Map.of("reason", "请再压价")));
        assertTrue(myTaskIds(wang, false).contains(String.valueOf(task)), "退回后回到待处理");
        assertEquals(1, ok(call(get(MY + "/" + task), wang)).path("task").path("rejectedCount").asInt(), "任务卡片写明被退回的型号数");
        ok(supplement(wang, s, entry("供应商乙", "2200", true)));
        assertEquals(1, jdbc.queryForObject("select count(*) from sourcing_quote where inquiry_item_id = ? and supplement = 1 and deleted_at is null",
                Integer.class, s.item()));

        long again = quoteAt(s.item(), "2200");
        failWith("回价有变化", review(task, s.item(), "approve",
                Map.of("quoteIds", List.of(fresh), "recommendedQuoteId", again, "voids", List.of())));
        ok(review(task, s.item(), "approve", Map.of("quoteIds", List.of(again), "recommendedQuoteId", again, "voids", List.of())));
        assertEquals(again, costQuote(s.item()));
        assertNull(jdbc.queryForObject("select deleted_at from sourcing_quote where id = ?", LocalDateTime.class, old), "旧记录保留");
        assertEquals(1, jdbc.queryForObject("select count(*) from fin_part_time_piece where task_id = ?", Integer.class, task), "不重复计件");
        assertTrue(myTaskIds(wang, true).contains(String.valueOf(task)));

        // 开 PI 后：待审核的只能退回；退回后不再算待处理
        ok(supplement(wang, s, entry("供应商丙", "2000", true)));
        pi(s.quotation(), 2);
        long late = quoteAt(s.item(), "2000");
        assertTrue(ok(call(get(BOARD + "/reviews/" + task), admin)).path("items").get(0).path("approveBlocked").asText().contains("已开 PI"));
        failWith("已开 PI", review(task, s.item(), "approve", Map.of("recommendedQuoteId", late, "voids", List.of())));
        ok(review(task, s.item(), "reject", Map.of("reason", "已开 PI")));
        assertFalse(myTaskIds(wang, false).contains(String.valueOf(task)), "不能再提交的退回不算待处理");
        assertEquals(0, ok(call(get(MY + "/" + task), wang)).path("task").path("rejectedCount").asInt());
        assertTrue(myTaskIds(wang, true).contains(String.valueOf(task)));
        assertEquals(0, ok(call(get("/api/v1/workbench/widgets/my-inquiry"), wang)).path("returnedItems").asInt());
    }

    /** 型号按别人的回价报给客户后，兼职之前提交的才被退回：已经不能再交，不算待处理 */
    @Test
    void rejectedAfterQuoted_notCountedAsTodo() throws Exception {
        String wang = token("it_wang");
        long task = task(PART_TIMER, "HG-SN202BJ");
        submit(wang, task, itemOf(task), entry("供应商甲", "2640", false));
        ok(call(json(post(BOARD + "/tasks/" + task + "/assignees"), "{\"assigneeId\":" + BUYER_LIN + "}"), admin));
        submit(lin, task, itemOf(task), entry("供应商乙", "2500", true));
        sent(task);
        ok(review(task, itemOf(task), "reject", Map.of("reason", "已按别的回价报出")));
        assertEquals(0, ok(call(get("/api/v1/workbench/widgets/my-inquiry"), wang)).path("returnedItems").asInt());
        assertFalse(myTaskIds(wang, false).contains(String.valueOf(task)));
    }

    /** 取用货况待确认的新成本价：建议毛利率和红线一起清空，不留旧值 */
    @Test
    void take_unknownCondition_clearsSuggestion() throws Exception {
        Sent s = sentAt520();
        ok(call(post(QT + "/" + s.quotation() + "/revise"), admin));
        JsonNode before = quotation(s.quotation()).path("items").get(0);
        assertTrue(before.path("suggestedMargin").isNumber(), "取用前有建议毛利率");
        Map<String, Object> unknown = entry("供应商乙", "460", true);
        unknown.put("itemCondition", 7);
        ok(supplement(lin, s, unknown));
        take(s);
        JsonNode line = quotation(s.quotation()).path("items").get(0);
        money("460", line.path("costPrice"));
        assertFalse(line.path("suggestedMargin").isNumber(), "建议毛利率清空：" + line);
        assertFalse(line.path("floorMargin").isNumber(), "红线清空");
    }

    private static final int REVIEW = 5;

    private JsonNode review(long task, long item, String action, Map<String, Object> extra) throws Exception {
        Map<String, Object> row = new LinkedHashMap<>(Map.of("itemId", item, "quotedBy", PART_TIMER));
        Map<String, Object> body = new LinkedHashMap<>();
        if ("approve".equals(action)) {
            row.putAll(extra);
        } else {
            body.putAll(extra);
        }
        body.put("items", List.of(row));
        return call(json(post(BOARD + "/reviews/" + task + "/" + action), write(body)), admin);
    }

    private List<String> myTaskIds(String token, boolean done) throws Exception {
        JsonNode data = done ? ok(call(get(MY + "/done").param("page", "1").param("page_size", "20"), token)) : ok(call(get(MY), token));
        List<String> ids = new ArrayList<>();
        (data.isArray() ? data : data.path("records")).forEach(t -> ids.add(t.path("id").asText()));
        return ids;
    }

    // ---------------------------------------------------------------- 报价单取用

    /** 报价单详情 → 保存请求；costQuoteId 按原值带上（不取用） */
    private Map<String, Object> quotationBody(JsonNode d) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("currencyCode", d.path("currencyCode").asText());
        body.put("incoterm", d.path("incoterm").asText(""));
        body.put("incotermPlace", d.path("incotermPlace").asText(""));
        body.put("validUntil", d.path("validUntil").asText(null));
        List<Map<String, Object>> items = new ArrayList<>();
        for (JsonNode i : d.path("items")) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", i.path("id").asLong());
            m.put("costQuoteId", i.path("costQuoteId").isNumber() ? i.path("costQuoteId").asLong() : null);
            m.put("leadTime", i.path("leadTime").asInt());
            m.put("quantity", i.path("quantity").asInt());
            m.put("pricingMode", i.path("pricingMode").asInt());
            for (String k : List.of("marginRate", "markupAmount", "unitPrice")) {
                m.put(k, i.path(k).isNumber() ? i.path(k).decimalValue() : null);
            }
            m.put("noStockReason", i.path("noStockReason").asInt());
            items.add(m);
        }
        body.put("items", items);
        body.put("fees", List.of());
        return body;
    }

    private JsonNode saveQuotation(long id, Map<String, Object> body) throws Exception {
        return call(json(put(QT + "/" + id), write(body)), admin);
    }

    /** 取用第一行的新成本价并保存，返回保存后的第一行 */
    private JsonNode take(Sent s) throws Exception {
        JsonNode d = quotation(s.quotation());
        Map<String, Object> body = quotationBody(d);
        item(body, 0).put("costQuoteId", d.path("items").get(0).path("newCost").path("costQuoteId").asLong());
        return ok(saveQuotation(s.quotation(), body)).path("items").get(0);
    }

    @Test
    void take_threePricingModes_oldVersionUntouched() throws Exception {
        Sent s = sentAt520();
        JsonNode rev1 = quotation(s.quotation());
        assertTrue(rev1.path("items").get(0).path("newCost").isMissingNode() || rev1.path("items").get(0).path("newCost").isNull());
        Map<String, Object> rowBefore = jdbc.queryForMap("select * from quotation_item where quotation_id = ?", s.quotation());
        Map<String, Object> better = entry("供应商乙", "460", true);
        better.put("itemCondition", 2);
        better.put("leadTime", 2);
        ok(supplement(lin, s, better));

        JsonNode hint = quotation(s.quotation()).path("items").get(0).path("newCost");
        money("460", hint.path("costPrice"));
        assertEquals(2, hint.path("itemCondition").asInt());
        assertFalse(hint.toString().contains("供应商乙"), "不返回货源信息");

        ok(call(post(QT + "/" + s.quotation() + "/revise"), admin));
        // 不取用：成本价不变，提示还在
        JsonNode untouched = ok(saveQuotation(s.quotation(), quotationBody(quotation(s.quotation())))).path("items").get(0);
        money("520", untouched.path("costPrice"));
        assertTrue(untouched.path("newCost").path("costQuoteId").isNumber());

        // 按毛利率：毛利率不变，售价 460 / (1 - 20%) / 7.15 = 80.42
        price(s, 1, "marginRate", "20");
        JsonNode line = take(s);
        money("460", line.path("costPrice"));
        money("20", line.path("marginRate"));
        money("80.42", line.path("unitPrice"));
        assertEquals(2, line.path("itemCondition").asInt());
        assertEquals(quoteAt(s.item(), "460"), line.path("costQuoteId").asLong());
        assertTrue(line.path("newCost").isMissingNode() || line.path("newCost").isNull(), "取用后不再提示");

        // 直接填售价：涨价取用后售价不变，毛利重算 1 - 500 / (85 × 7.15) = 17.73%
        price(s, 3, "unitPrice", "85");
        ok(supplement(lin, s, entry("供应商丙", "500", true)));
        line = take(s);
        money("85", line.path("unitPrice"));
        money("17.73", line.path("marginRate"));

        // 按加价：加价不变 (450 + 100) / 7.15 = 76.92
        price(s, 2, "markupAmount", "100");
        ok(supplement(lin, s, entry("供应商丁", "450", true)));
        line = take(s);
        money("100", line.path("markupAmount"));
        money("76.92", line.path("unitPrice"));

        Map<String, Object> rowAfter = jdbc.queryForMap("select * from quotation_item where quotation_id = ? and version_no = 1", s.quotation());
        assertEquals(rowBefore.toString(), rowAfter.toString(), "Rev.1 一个字段都不变");
    }

    private void price(Sent s, int mode, String field, String value) throws Exception {
        Map<String, Object> body = quotationBody(quotation(s.quotation()));
        item(body, 0).put("pricingMode", mode);
        item(body, 0).put(field, new BigDecimal(value));
        ok(saveQuotation(s.quotation(), body));
    }

    @Test
    void take_rejectsStaleOrArbitraryQuote() throws Exception {
        Sent s = sentAt520();
        ok(supplement(lin, s, entry("供应商乙", "460", true), entry("供应商丙", "300", false)));
        ok(call(post(QT + "/" + s.quotation() + "/revise"), admin));
        Map<String, Object> body = quotationBody(quotation(s.quotation()));
        item(body, 0).put("costQuoteId", quoteAt(s.item(), "300"));
        failWith("采购成本价又更新了，请按最新的成本价重新取用", saveQuotation(s.quotation(), body));

        long seen = quoteAt(s.item(), "460");
        ok(supplement(lin, s, entry("供应商丁", "450", true)));
        item(body, 0).put("costQuoteId", seen);
        failWith("采购成本价又更新了，请按最新的成本价重新取用", saveQuotation(s.quotation(), body));
        money("520", quotation(s.quotation()).path("items").get(0).path("costPrice"));
    }

    @Test
    void requirement_followsTakenChannel() throws Exception {
        long yi = supplier("供应商乙", null);
        for (boolean taken : new boolean[] {true, false}) {
            Sent s = sentAt520();
            Map<String, Object> e = entry("", "460", true);
            e.put("channel", 4);
            e.put("supplierId", yi);
            ok(supplement(lin, s, e));
            ok(call(post(QT + "/" + s.quotation() + "/revise"), admin));
            if (taken) {
                take(s);
            }
            sendQuotation(s.quotation());
            assertEquals(2, jdbc.queryForObject("select current_version_no from quotation where id = ?", Integer.class, s.quotation()));
            long pi = sentPi(quotationItemIds(s.quotation()), null);
            ok(uploadSlip(pi, "1.00", "2026-12-20", admin));
            JsonNode so = ok(call(json(post(PI + "/" + pi + "/convert"), "{}"), admin));
            Map<String, Object> r = jdbc.queryForMap("select * from purchase_requirement where so_id = ?", so.path("id").asLong());
            assertEquals(taken ? yi : 0L, ((Number) java.util.Objects.requireNonNullElse(r.get("suggested_supplier_id"), 0)).longValue());
            assertEquals(0, new BigDecimal(taken ? "460" : "520").compareTo((BigDecimal) r.get("target_price")), r.toString());
        }
    }
}
