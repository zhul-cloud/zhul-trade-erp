package com.zhul.erp.modules.inquiry.sourcing;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.modules.inquiry.InquiryContractSupport;
import com.zhul.erp.modules.inquiry.sourcing.event.SourcingQuoteEvent;
import com.zhul.erp.modules.inquiry.support.PriceKeys;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** 询价任务与询价记录（spec inquiry/sourcing-task、sourcing-quote、price-ledger）：分配、推荐、改派、比价、录入、退回、超时、规则、询价记录 */
@RecordApplicationEvents
class SourcingContractTest extends InquiryContractSupport {

    @Autowired private TransactionTemplate tx;

    @Autowired private PriceKeys priceKeys;

    @Autowired private ApplicationEvents events;

    /** 发给供应链联动的询价事件（tasks 4.4a） */
    private List<SourcingQuoteEvent> quoteEvents() {
        return events.stream(SourcingQuoteEvent.class).toList();
    }

    private String admin;

    private static Map<String, Object> row(String brand, String category, String model, int qty) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("brand", brand);
        m.put("category", category);
        m.put("confirmedModel", model);
        m.put("quantity", qty);
        return m;
    }

    /** 业务员录入并确认一条询盘，返回询盘单 ID */
    private long inquiry(boolean urgent, Map<String, Object>... rows) throws Exception {
        long c = customer("Wingrid Rocha", "Brazil");
        long id = ok(call(json(post(INQ), "{\"customerId\":" + c + ",\"source\":1,\"urgent\":" + urgent + ",\"rawContent\":\"rfq\"}"), admin)).path("id").asLong();
        ok(call(json(post(INQ + "/" + id + "/confirm"), write(Map.of("rows", List.of(rows)))), admin));
        return id;
    }

    /** 询盘确认时品牌存正式名（Omron → OMRON、Mitsubishi → Mitsubishi Electric），按写法开头、忽略大小写找任务 */
    private long taskId(long inquiryId, String brand) {
        return jdbc.queryForObject("select id from sourcing_task where customer_inquiry_id = ? and LOWER(brand) LIKE CONCAT(LOWER(?), '%')",
                Long.class, inquiryId, brand);
    }

    private List<Long> itemIds(long taskId) {
        return jdbc.queryForList("select id from inquiry_item where sourcing_task_id = ? order by line_no", Long.class, taskId);
    }

    private void assign(long taskId, long assignee) throws Exception {
        ok(call(json(post(BOARD + "/assign"), "{\"taskIds\":[" + taskId + "],\"assigneeId\":" + assignee + "}"), admin));
    }

    private static Map<String, Object> entry(int channel, String shop, String price, int condition, int lead) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("channel", channel);
        m.put("shopName", shop);
        m.put("unitPrice", new BigDecimal(price));
        m.put("itemCondition", condition);
        m.put("leadTime", lead);
        return m;
    }

    private String quotes(boolean submit, long itemId, Boolean noStock, String note, List<Map<String, Object>> entries) throws Exception {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("itemId", itemId);
        item.put("noStock", noStock);
        item.put("noStockNote", note);
        item.put("quotes", entries);
        return write(Map.of("submit", submit, "items", List.of(item)));
    }

    private void login() {
        loginAsAdmin("it_src_admin");
        admin = token("it_src_admin");
    }

    /**
     * BUS-014：另一个分配还没提交时（任务已被锁住、改成询价中并插入了处理人），再把同一任务分给别人：
     * 必须等前者提交后按最新状态拒绝，只留一条有效普通分配。
     */
    @Test
    void concurrentAssign_sameUnassignedTask_onlyOneWins() throws Exception {
        login();
        long inq = inquiry(false, row("Omron", "传感器", "E3Z-D61", 10));
        long task = taskId(inq, "Omron");

        CountDownLatch firstHoldsLock = new CountDownLatch(1);
        Thread first = new Thread(() -> tx.executeWithoutResult(s -> {
            jdbc.queryForObject("select id from sourcing_task where id = ? for update", Long.class, task);
            jdbc.update("update sourcing_task set status = 2 where id = ?", task);
            jdbc.update("insert into sourcing_task_assignee (tenant_id, task_id, assignee_id, assigned_at, assign_mode, active) "
                    + "values (0, ?, ?, now(), 1, 1)", task, BUYER_LIN);
            firstHoldsLock.countDown();
            try {
                Thread.sleep(800);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        }), "assign-first");
        first.start();
        assertTrue(firstHoldsLock.await(10, TimeUnit.SECONDS));
        JsonNode second = call(json(post(BOARD + "/assign"), "{\"taskIds\":[" + task + "],\"assigneeId\":" + BUYER_JIANG + "}"), admin);
        first.join(10_000);

        assertTrue(second.path("message").asText().contains("已经分配过了"), second.toString());
        assertEquals(1, jdbc.queryForObject("select count(*) from sourcing_task_assignee where task_id = ? and active = 1",
                Integer.class, task));
    }

    @Test
    void assignerCanAssignToSelf_butOtherNonPurchasersRejected() throws Exception {
        login();
        long self = 99000002L;
        // 租户管理员（管理员标记放行，角色里没有「我的询价」菜单）出现在分配候选里，能把任务分给自己
        JsonNode candidates = ok(call(get(BOARD + "/purchasers"), admin));
        assertEquals(self, candidates.get(0).path("id").asLong(), "分配人自己排在第一个");
        long inq = inquiry(false, row("Omron", "传感器", "E3Z-D61", 10));
        long task = taskId(inq, "Omron");
        assign(task, self);
        assertEquals(1, ok(call(get(MY), admin)).size(), "分给自己后在我的询价里看得到");
        // 不是采购人员的其他账号仍不能分配
        JsonNode other = call(json(post(BOARD + "/assign"), "{\"taskIds\":[" + task + "],\"assigneeId\":99000099}"), admin);
        assertEquals("该账号不是采购人员，不能分配询价任务", other.path("message").asText());
    }

    @Test
    void board_recommendAssignReassignAndPermissions() throws Exception {
        login();
        String mitsubishi = priceKeys.brand("Mitsubishi").brandKey();
        for (int i = 0; i < 3; i++) {
            jdbc.update("insert into sourcing_task (tenant_id, task_code, brand, brand_key, status) values (0, ?, 'Mitsubishi', ?, 3)", "ITHIST" + i, mitsubishi);
            long t = jdbc.queryForObject("select max(id) from sourcing_task", Long.class);
            jdbc.update("insert into sourcing_task_assignee (tenant_id, task_id, assignee_id, assigned_at, active) values (0, ?, ?, now(), 1)", t,
                    i < 2 ? BUYER_LIN : BUYER_JIANG);
        }
        long inq = inquiry(false, row("Mitsubishi", "伺服电机", "HG-SN302BJ", 1), row("Delta", "HMI", "DOP-110WS", 5));
        long mTask = taskId(inq, "Mitsubishi");
        long dTask = taskId(inq, "Delta");

        JsonNode board = ok(call(get(BOARD), admin));
        assertEquals(2, board.path("stats").path("unassigned").asInt());
        JsonNode m = board.path("tasks").get(0).path("id").asLong() == mTask ? board.path("tasks").get(0) : board.path("tasks").get(1);
        assertEquals(mTask, m.path("id").asLong());
        assertEquals(BUYER_LIN, m.path("recommendedId").asLong(), "近 180 天三菱询得最多");
        // 询盘确认时品牌存正式名（品牌库有 Mitsubishi 别名时为 Mitsubishi Electric）
        String mBrand = jdbc.queryForObject("select brand from sourcing_task where id = ?", String.class, mTask);
        assertEquals(mBrand + " 询过 2 次 · 进行中 0", m.path("recommendReason").asText());
        JsonNode purchasers = board.path("purchasers");
        assertEquals(4, purchasers.size(), "带「我的询价任务」菜单的 3 个采购，加上分配人自己");
        assertEquals(99000002L, purchasers.get(0).path("id").asLong(), "分配人自己排第一");
        assertTrue(purchasers.get(3).path("partTime").asBoolean());

        loginWithResources("it_src_viewer", MENU_BOARD);
        assertEquals(403, perform(json(post(BOARD + "/assign"), "{\"taskIds\":[" + mTask + "],\"assigneeId\":" + BUYER_LIN + "}"),
                token("it_src_viewer")).getStatus(), "没有分配按钮权限");
        login();
        assertEquals("该账号不是采购人员，不能分配询价任务",
                call(json(post(BOARD + "/assign"), "{\"taskIds\":[" + mTask + "],\"assigneeId\":99000099}"), admin).path("message").asText(), "不是采购也不是自己");

        ok(call(json(post(BOARD + "/assign-recommended"), "{\"taskIds\":[" + mTask + "]}"), admin));
        assign(dTask, PART_TIMER);
        assertEquals(1, ok(call(get(MY), token("it_lin"))).size());
        assertEquals(dTask, ok(call(get(MY), token("it_wang"))).get(0).path("id").asLong(), "兼职采购只看到自己的任务");
        assertEquals("任务 " + jdbc.queryForObject("select task_code from sourcing_task where id = ?", String.class, mTask) + " 已经分配过了，请刷新后再试",
                call(json(post(BOARD + "/assign"), "{\"taskIds\":[" + mTask + "],\"assigneeId\":" + BUYER_JIANG + "}"), admin).path("message").asText());

        ok(call(json(post(BOARD + "/tasks/" + mTask + "/reassign"), "{\"assigneeId\":" + BUYER_JIANG + "}"), admin));
        assertEquals(0, ok(call(get(MY), token("it_lin"))).size(), "改派后原采购看不到");
        assertEquals("询价任务不存在", call(get(MY + "/" + mTask), token("it_lin")).path("message").asText());
        ok(call(json(post(BOARD + "/tasks/" + mTask + "/assignees"), "{\"assigneeId\":" + BUYER_LIN + "}"), admin));
        assertTrue(ok(call(get(MY), token("it_lin"))).get(0).path("shared").asBoolean(), "追加比价后两人都能看到");
        assertEquals(1, ok(call(get(BOARD), admin)).path("stats").path("multiAssigned").asInt());
    }

    /** audit BUS-030：多型号任务只找了一个就被改派，接手人看到原采购的记录（含只保存未提交的），原记录保留 */
    @Test
    void reassign_newAssigneeSeesFormerRecords() throws Exception {
        login();
        long inq = inquiry(false, row("Omron", "传感器", "R-1", 1), row("Omron", "传感器", "R-2", 1));
        long task = taskId(inq, "Omron");
        List<Long> items = itemIds(task);
        assign(task, BUYER_LIN);
        ok(call(json(put(MY + "/" + task + "/quotes"), quotes(false, items.get(0), false, null,
                List.of(entry(2, "华南工控", "320", 1, 1)))), token("it_lin")));

        ok(call(json(post(BOARD + "/tasks/" + task + "/reassign"), "{\"assigneeId\":" + BUYER_JIANG + "}"), admin));
        JsonNode detail = ok(call(get(MY + "/" + task), token("it_jiang")));
        JsonNode prev = detail.path("items").get(0).path("previous");
        assertEquals(1, prev.size(), detail.toString());
        assertEquals("林熙", prev.get(0).path("quotedByName").asText());
        assertTrue(prev.get(0).path("draft").asBoolean(), "只保存未提交的标出来");
        assertEquals(0, new BigDecimal("320").compareTo(prev.get(0).path("unitPriceCny").decimalValue()));
        assertTrue(detail.path("items").get(1).path("previous").isEmpty(), "没找的型号没有记录");
        assertEquals(1, jdbc.queryForObject("select count(*) from sourcing_quote where task_id = ? and quoted_by = ? and deleted_at is null",
                Integer.class, task, BUYER_LIN), "原记录保留");
    }

    @Test
    void purchasersSeeLevelSalesAndCustomer_partTimerNoCustomerName() throws Exception {
        login();
        long normal = inquiry(false, row("Omron", "传感器", "E3Z-D61", 1));
        long important = inquiry(false, row("Delta", "HMI", "DOP-110WS", 2));
        ok(call(json(put(INQ + "/" + important + "/level"), "{\"level\":1}"), admin));
        long nTask = taskId(normal, "Omron");
        long sTask = taskId(important, "Delta");

        JsonNode tasks = ok(call(get(BOARD), admin)).path("tasks");
        assertEquals(sTask, tasks.get(0).path("id").asLong(), "同样未超时、不紧急时，S 级询盘的任务排在前面");
        assertEquals(1, tasks.get(0).path("level").asInt());
        assertEquals("IT", tasks.get(0).path("salesName").asText(), "显示所属业务员");
        assertEquals("Wingrid Rocha", tasks.get(0).path("customerName").asText());
        assertEquals(1, tasks.get(0).path("customerType").asInt());

        JsonNode detail = ok(call(get(BOARD + "/tasks/" + sTask), admin));
        assertEquals("DOP-110WS", detail.path("items").get(0).path("model").asText());
        assertEquals(2, detail.path("items").get(0).path("quantity").asInt());
        assertEquals("Wingrid Rocha", detail.path("task").path("customerName").asText());
        assertTrue(detail.toString().indexOf("rawContent") < 0, "任务详情不含原始询盘内容");
        // 2026-11-05 用户反馈：分配时看得到业务员在询盘单上写的备注
        jdbc.update("update customer_inquiry set remark = '客户要原装，拒收翻新' where id = ?", important);
        assertEquals("客户要原装，拒收翻新", ok(call(get(BOARD + "/tasks/" + sTask), admin)).path("task").path("inquiryRemark").asText());
        assertEquals("客户要原装，拒收翻新", ok(call(get(BOARD), admin)).path("tasks").get(0).path("inquiryRemark").asText());

        assign(sTask, BUYER_LIN);
        assign(nTask, PART_TIMER);
        JsonNode linTask = ok(call(get(MY), token("it_lin"))).get(0);
        assertEquals("Wingrid Rocha", linTask.path("customerName").asText(), "正式采购能看到客户名称");
        assertEquals(1, linTask.path("level").asInt());
        JsonNode wangTask = ok(call(get(MY), token("it_wang"))).get(0);
        assertTrue(wangTask.path("customerName").isMissingNode(), "兼职采购看不到客户名称：" + wangTask);
        assertEquals(1, wangTask.path("customerType").asInt(), "兼职采购仍能看到新老客户");
        assertTrue(ok(call(get(MY + "/" + nTask), token("it_wang"))).path("task").path("customerName").isMissingNode());
    }

    @Test
    void quotes_partialSubmitNoStockProgressAndPriceHistory() throws Exception {
        login();
        long inq = inquiry(false, row("Lenze", "变频器", "E84DGDVB55142PS", 1), row("Lenze", "变频器", "E82EV551K2C", 2));
        long task = taskId(inq, "Lenze");
        List<Long> items = itemIds(task);
        assign(task, BUYER_LIN);
        String lin = token("it_lin");

        String detail = perform(get(MY + "/" + task), lin).getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
        assertTrue(detail.contains("Wingrid"), "正式采购能看到客户名称，用来判断优先级");
        assertFalse(detail.contains("rawContent"), "采购看不到原始询盘内容");
        JsonNode d = objectMapper.readTree(detail).path("data");
        assertTrue(d.path("items").get(0).path("inquiryScript").asText().startsWith("帮我查一下 Lenze 的 E84DGDVB55142PS"));
        assertEquals(2, d.path("items").get(0).path("searchKeywords").size());

        JsonNode negative = call(json(put(MY + "/" + task + "/quotes"), quotes(true, items.get(0), false, null,
                List.of(entry(2, "x", "-5", 1, 1)))), lin);
        assertTrue(negative.path("message").asText().contains("单价不能为负"), negative.toString());

        ok(call(json(put(MY + "/" + task + "/quotes"), quotes(false, items.get(0), false, null,
                List.of(entry(2, "明和电气", "3200", 1, 1)))), lin));
        assertEquals(1, ok(call(get(MY), lin)).get(0).path("filledCount").asInt(), "草稿也算已填");
        assertEquals(0, jdbc.queryForObject("select priced_item_count from customer_inquiry where id = ?", Integer.class, inq), "草稿不计入回价");
        assertTrue(quoteEvents().isEmpty(), "草稿不通知供应链");

        ok(call(json(put(MY + "/" + task + "/quotes"), quotes(true, items.get(0), false, null,
                List.of(entry(2, "明和电气", "3200", 1, 1), entry(3, "个人", "1800", 4, 3)))), lin));
        JsonNode afterFirst = ok(call(get(INQ + "/" + inq), admin));
        assertEquals(1, afterFirst.path("inquiry").path("pricedItemCount").asInt(), "部分提交计入回价进度");
        assertEquals(2, quoteEvents().get(0).quoteIds().size(), "正式采购提交即通知供应链");
        assertEquals(5, afterFirst.path("inquiry").path("status").asInt());
        assertEquals(0, new BigDecimal("3200").compareTo(afterFirst.path("items").get(0).path("selectedQuote").path("unitPriceCny").decimalValue()),
                "默认选全新原装");
        assertEquals(1, afterFirst.path("items").get(0).path("selectedQuote").path("leadTime").asInt(), "货期码值 1-现货");
        assertEquals("明和电气", afterFirst.path("items").get(0).path("selectedQuote").path("shopName").asText(), "有货源权限可以看到店铺");
        assertEquals(1, afterFirst.path("tasks").get(0).path("pricedCount").asInt());

        assertTrue(call(json(put(MY + "/" + task + "/quotes"), quotes(false, items.get(1), false, null,
                List.of(entry(2, "x", "100", 1, 99)))), lin).path("message").asText().contains("货期不在可选值内"), "货期只能从字典里选");
        Map<String, Object> discontinued = new LinkedHashMap<>();
        discontinued.put("itemId", items.get(1));
        discontinued.put("noStock", true);
        discontinued.put("noStockReason", 1);
        discontinued.put("noStockNote", "全网无现货");
        discontinued.put("quotes", List.of());
        discontinued.put("lifecycle", 9);
        assertTrue(call(json(put(MY + "/" + task + "/quotes"), write(Map.of("submit", false, "items", List.of(discontinued)))), lin)
                .path("message").asText().contains("生产状态不在可选值内"), "生产状态只能取字典里启用的选项");
        discontinued.put("lifecycle", 2);
        discontinued.put("replacementModel", "E84AVSCE5534SB0");
        ok(call(json(put(MY + "/" + task + "/quotes"), write(Map.of("submit", true, "items", List.of(discontinued)))), lin));
        assertEquals(2, jdbc.queryForObject("select lifecycle from inquiry_item where id = ?", Integer.class, items.get(1)), "采购核实的生产状态写回型号");
        assertEquals("E84AVSCE5534SB0", jdbc.queryForObject("select replacement_model from inquiry_item where id = ?", String.class, items.get(1)));
        assertEquals(task, jdbc.queryForObject("select sourcing_task_id from inquiry_item where id = ?", Long.class, items.get(1)),
                "改生产状态不能把型号的所属任务清空");
        assertEquals(2, ok(call(get(INQ + "/" + inq), admin)).path("tasks").get(0).path("pricedCount").asInt(), "询价任务的回价数正确");
        JsonNode done = ok(call(get(INQ + "/" + inq), admin));
        assertEquals(6, done.path("inquiry").path("status").asInt(), "全部有价格或无货后进入可报价");
        assertEquals(3, done.path("items").get(1).path("quoteStatus").asInt());
        assertEquals("全网无现货", done.path("items").get(1).path("noStockNote").asText());
        assertEquals(3, done.path("tasks").get(0).path("status").asInt());

        // 业务员不能再改选价格：原来的改选接口已下线
        assertTrue(perform(get(INQ + "/items/" + items.get(0) + "/prices"), admin).getStatus() >= 400, "业务员改选价格的接口已下线");
        // 采购负责人在任务详情里看到全部询价记录，可以指定采购成本价
        JsonNode prices = ok(call(get(BOARD + "/tasks/" + task), admin)).path("items").get(0).path("quotes");
        assertEquals(2, prices.size());
        long used = prices.get(0).path("unitPriceCny").decimalValue().compareTo(new BigDecimal("1800")) == 0
                ? prices.get(0).path("id").asLong() : prices.get(1).path("id").asLong();
        ok(call(json(put(BOARD + "/items/" + items.get(0) + "/cost-quote"), "{\"quoteId\":" + used + "}"), admin));
        assertEquals(used, ok(call(get(INQ + "/" + inq), admin)).path("items").get(0).path("selectedQuote").path("id").asLong());
        assertTrue(ok(call(get(BOARD + "/tasks/" + task), admin)).path("items").get(0).path("costManual").asBoolean());

        JsonNode history = ok(call(json(post(HISTORY + "/page"), "{\"model\":\"e84 dgdv\"}"), admin));
        assertEquals(1, history.path("total").asInt(), "按归一化型号模糊搜索");
        assertEquals(0, new BigDecimal("1800").compareTo(history.path("records").get(0).path("minPriceCny").decimalValue()));
        assertEquals(2, history.path("records").get(0).path("recordCount").asInt());
        assertEquals("通用变频器", history.path("records").get(0).path("category").asText(), "品类取自型号明细：「变频器」关联到的品类名");
        assertTrue(history.path("records").get(0).path("records").findValuesAsText("shopName").contains("明和电气"), "管理员可以看到店铺");
        // 品牌显示品牌档案的正式名，不用录入时的写法（UI-139 第 4 批）
        // 测试库是持久的，先清掉上次留下的同名品牌，用例结束再删，保证可重复执行
        jdbc.update("delete from product_brand where tenant_id = 0 and brand_name = 'Zhul History Brand'");
        jdbc.update("insert into product_brand (tenant_id, brand_name) values (0, 'Zhul History Brand')");
        long brandId = jdbc.queryForObject(
                "select id from product_brand where tenant_id = 0 and brand_name = 'Zhul History Brand'", Long.class);
        try {
            String modelKey = history.path("records").get(0).path("modelKey").asText();
            jdbc.update("update sourcing_quote set brand_key = ?, brand = '历史写法' where model_key = ?", "#" + brandId, modelKey);
            JsonNode renamed = ok(call(json(post(HISTORY + "/page"), "{\"model\":\"e84 dgdv\"}"), admin)).path("records").get(0);
            assertEquals("Zhul History Brand", renamed.path("brand").asText());
            assertTrue(renamed.path("records").findValuesAsText("brand").stream().allMatch("Zhul History Brand"::equals), "明细也用正式名");
            assertEquals(1, ok(call(json(post(HISTORY + "/page"), "{\"model\":\"e84 dgdv\",\"noStock\":false}"), admin)).path("total").asInt(),
                    "只看有价");
            JsonNode noStock = ok(call(json(post(HISTORY + "/page"), "{\"noStock\":true}"), admin));
            assertEquals(1, noStock.path("total").asInt(), "只看无货：" + noStock);
            assertTrue(noStock.path("records").get(0).path("minPriceCny").asText("").isEmpty()
                    || noStock.path("records").get(0).path("minPriceCny").isNull(), "无货的分组没有价格：" + noStock);
            JsonNode masked = ok(call(json(post(HISTORY + "/page"), "{\"model\":\"e84 dgdv\"}"), lin)).path("records").get(0).path("records");
            assertEquals(2, masked.size());
            assertTrue(masked.findValues("channel").isEmpty(), "没有「查看货源信息」看不到平台：" + masked);
            assertTrue(masked.findValues("shopName").isEmpty(), "没有「查看货源信息」看不到店铺：" + masked);
            assertEquals(403, perform(json(post(HISTORY + "/page"), "{}"), token("it_wang")).getStatus(), "兼职采购看不到询价记录");
        } finally {
            jdbc.update("delete from product_brand where id = ?", brandId);
        }
    }

    private long recommendedCost(long inq) throws Exception {
        return ok(call(get(INQ + "/" + inq), admin)).path("items").get(0).path("selectedQuote").path("unitPriceCny").decimalValue().longValue();
    }

    private static Map<String, Object> rec(Map<String, Object> entry) {
        entry.put("recommended", true);
        return entry;
    }

    @Test
    void costPrice_recommendedEditWithLogSupplierAndLock() throws Exception {
        login();
        long inq = inquiry(false, row("Omron", "传感器", "E3Z-D61", 10));
        long task = taskId(inq, "Omron");
        long item = itemIds(task).get(0);
        assign(task, BUYER_LIN);
        // 多人比价：分配后再追加一人（任务还在询价中时才能追加）
        ok(call(json(post(BOARD + "/tasks/" + task + "/assignees"), "{\"assigneeId\":" + BUYER_JIANG + "}"), admin));
        String lin = token("it_lin");
        String jiang = token("it_jiang");

        assertTrue(call(json(put(MY + "/" + task + "/quotes"), quotes(true, item, false, null,
                List.of(rec(entry(1, "a", "1000", 1, 1)), rec(entry(2, "b", "900", 1, 1))))), lin).path("message").asText()
                .contains("只能标一条推荐报价"));
        ok(call(json(put(MY + "/" + task + "/quotes"), quotes(true, item, false, null,
                List.of(entry(1, "a", "800", 4, 1), rec(entry(2, "b", "900", 1, 1))))), lin));
        assertEquals(900, recommendedCost(inq), "采购标的推荐报价就是采购成本价，即使有更便宜的二手");
        assertTrue(ok(call(get(MY + "/" + task), lin)).path("items").get(0).path("quotes").findValues("recommended").stream()
                .anyMatch(JsonNode::asBoolean));

        // 修改已回价：旧版本软删除并留痕，询价记录只留最新
        String logSql = "select count(*) from sys_log where operation = '修改回价'";
        int logs = jdbc.queryForObject(logSql, Integer.class);
        ok(call(json(put(MY + "/" + task + "/quotes"), quotes(true, item, false, null, List.of(rec(entry(2, "b", "950", 1, 1))))), lin));
        assertEquals(950, recommendedCost(inq));
        assertEquals(logs + 1, jdbc.queryForObject(logSql, Integer.class), "修改回价留痕");
        assertEquals(1, jdbc.queryForObject("select count(*) from sourcing_quote where inquiry_item_id = ? and deleted_at is null", Integer.class, item));
        assertEquals(2, jdbc.queryForObject("select count(*) from sourcing_quote where inquiry_item_id = ? and deleted_at is not null and status = 2",
                Integer.class, item), "旧版本软删除");

        // 供应商渠道必须选供应商主数据，店铺名以主数据为准
        assertTrue(call(json(put(MY + "/" + task + "/quotes"), quotes(true, item, false, null, List.of(rec(entry(4, "手填", "940", 1, 1))))), lin)
                .path("message").asText().contains("请从供应商列表中选择"));
        jdbc.update("delete from supplier where supplier_code = 'ITSUP001'");
        jdbc.update("insert into supplier (tenant_id, supplier_code, name) values (0, 'ITSUP001', '深圳明和电气')");
        long supplierId = jdbc.queryForObject("select id from supplier where supplier_code = 'ITSUP001'", Long.class);
        Map<String, Object> bySupplier = rec(entry(4, "随便写", "940", 1, 1));
        bySupplier.put("supplierId", supplierId);
        ok(call(json(put(MY + "/" + task + "/quotes"), quotes(true, item, false, null, List.of(bySupplier))), lin));
        assertEquals("深圳明和电气", jdbc.queryForObject("select shop_name from sourcing_quote where inquiry_item_id = ? and deleted_at is null",
                String.class, item));

        // 多人比价：默认取各自推荐里最低；采购负责人指定后，别人再改也不变；被指定的记录改掉后回到自动
        ok(call(json(put(MY + "/" + task + "/quotes"), quotes(true, item, false, null, List.of(rec(entry(2, "c", "880", 1, 1))))), jiang));
        assertEquals(880, recommendedCost(inq), "各自推荐里取最低");
        long linQuote = jdbc.queryForObject("select id from sourcing_quote where inquiry_item_id = ? and quoted_by = ? and deleted_at is null",
                Long.class, item, BUYER_LIN);
        ok(call(json(put(BOARD + "/items/" + item + "/cost-quote"), "{\"quoteId\":" + linQuote + "}"), admin));
        ok(call(json(put(MY + "/" + task + "/quotes"), quotes(true, item, false, null, List.of(rec(entry(2, "c", "870", 1, 1))))), jiang));
        assertEquals(940, recommendedCost(inq), "采购负责人指定的成本价不被别人的修改覆盖");
        ok(call(json(put(MY + "/" + task + "/quotes"), quotes(true, item, false, null, List.of(rec(entry(2, "b", "960", 1, 1))))), lin));
        assertEquals(870, recommendedCost(inq), "被指定的记录改掉后回到按推荐自动取");
        ok(call(json(put(BOARD + "/items/" + item + "/cost-quote"), "{\"quoteId\":null}"), admin));

        // 修改记录：林熙 4 版（1 次首次回价 + 3 次修改）、江晓晞 2 版、采购负责人指定 1 次 + 恢复自动 1 次
        JsonNode history = ok(call(get(BOARD + "/items/" + item + "/history"), admin));
        assertEquals(8, history.size(), history.toString());
        // 测试里所有操作都在同一两秒内发生，时间相同的记录先后无法区分，这里按内容断言
        List<String> notes = history.findValuesAsText("note");
        assertTrue(notes.stream().anyMatch(n -> n.startsWith("指定为 CNY 940.00 林熙")), notes.toString());
        assertTrue(notes.stream().anyMatch(n -> n.startsWith("恢复按推荐报价自动取，当前为 CNY 870.00")), notes.toString());
        assertEquals(2, history.findValuesAsText("action").stream().filter("首次回价"::equals).count(), "两位采购各有一次首次回价");
        assertEquals(2, history.findValues("current").stream().filter(JsonNode::asBoolean).count(), "每位采购只有一版当前有效");
        JsonNode linFirst = null;
        for (JsonNode e : history) {
            if ("首次回价".equals(e.path("action").asText()) && "林熙".equals(e.path("operatorName").asText())) {
                linFirst = e;
            }
        }
        assertEquals(2, linFirst.path("quotes").size(), "首次回价那一版保留了两条记录");
        assertEquals(6, ok(call(get(BOARD + "/tasks/" + task), admin)).path("items").get(0).path("changeCount").asInt(),
                "修改次数 = 修改回价 4 次 + 调整成本价 2 次");

        // 已回价页签：业务员报价前列出，报价后不再列出
        JsonNode doneBoard = ok(call(get(BOARD).param("status", "3"), admin));
        assertTrue(doneBoard.path("tasks").findValuesAsText("taskCode").contains(
                jdbc.queryForObject("select task_code from sourcing_task where id = ?", String.class, task)), "已回价的任务出现在已回价页签");
        assertTrue(doneBoard.path("stats").path("done").asInt() >= 1);

        // 业务员报价后：已回价页签不再列出；型号出现在已发送的报价单中后回价与采购成本价只读
        jdbc.update("update customer_inquiry set status = 7 where id = ?", inq);
        assertFalse(ok(call(get(BOARD).param("status", "3"), admin)).path("tasks").findValuesAsText("id").contains(String.valueOf(task)),
                "业务员报价后不再出现在已回价页签");
        jdbc.update("insert into quotation (tenant_id, quotation_no, customer_id, status) values (0, 'QTIT00000001', 0, 2)");
        long sentQuotation = jdbc.queryForObject("select id from quotation where quotation_no = 'QTIT00000001'", Long.class);
        jdbc.update("insert into quotation_item (tenant_id, quotation_id, customer_inquiry_id, inquiry_item_id, model) values (0, ?, ?, ?, 'x')",
                sentQuotation, inq, item);
        String model = jdbc.queryForObject("select confirmed_model from inquiry_item where id = ?", String.class, item);
        assertEquals(model + " 已报给客户，回价不能再修改", call(json(put(MY + "/" + task + "/quotes"), quotes(true, item, false, null,
                List.of(rec(entry(2, "b", "1", 1, 1))))), lin).path("message").asText());
        // 开 PI 之前采购成本价仍可以改选（feedback-1224；开 PI 后拒绝见 SupplementQuoteContractTest）
        ok(call(json(put(BOARD + "/items/" + item + "/cost-quote"), "{\"quoteId\":" + jdbc.queryForObject(
                "select max(id) from sourcing_quote where inquiry_item_id = ? and status = 2 and no_stock = 0 and deleted_at is null",
                Long.class, item) + "}"), admin));
        assertTrue(ok(call(get(MY + "/" + task), lin)).path("items").get(0).path("locked").asBoolean(), "已报出的型号标为只读");
        jdbc.update("delete from quotation_item where quotation_id = ?", sentQuotation);
        jdbc.update("delete from quotation where id = ?", sentQuotation);
        jdbc.update("delete from supplier where supplier_code = 'ITSUP001'");
    }

    @Test
    void withdraw_hidesPricesBackToSourcing_lockedItemsKept() throws Exception {
        login();
        long inq = inquiry(false, row("Inovance", "变频器", "MD500T0.7GB", 4), row("Inovance", "变频器", "MD500T1.5GB", 2));
        long task = taskId(inq, "Inovance");
        List<Long> items = itemIds(task);
        assign(task, BUYER_LIN);
        String lin = token("it_lin");
        for (long item : items) {
            ok(call(json(put(MY + "/" + task + "/quotes"), quotes(true, item, false, null, List.of(entry(2, "华南工控", "560", 1, 1)))), lin));
        }
        assertEquals(3, jdbc.queryForObject("select status from sourcing_task where id = ?", Integer.class, task), "已回价");
        assertEquals(6, jdbc.queryForObject("select status from customer_inquiry where id = ?", Integer.class, inq), "可报价");

        // 第二个型号已报给客户、第一个在业务员的草稿报价单里
        jdbc.update("insert into quotation (tenant_id, quotation_no, customer_id, status) values (0, 'QTIT00000091', 0, 2), (0, 'QTIT00000092', 0, 1)");
        long sent = jdbc.queryForObject("select id from quotation where quotation_no = 'QTIT00000091'", Long.class);
        long draft = jdbc.queryForObject("select id from quotation where quotation_no = 'QTIT00000092'", Long.class);
        jdbc.update("insert into quotation_item (tenant_id, quotation_id, customer_inquiry_id, inquiry_item_id, model) values (0, ?, ?, ?, 'x'), (0, ?, ?, ?, 'x')",
                sent, inq, items.get(1), draft, inq, items.get(0));
        try {
            JsonNode preview = ok(call(get(MY + "/" + task + "/withdraw-preview"), lin));
            assertEquals("MD500T0.7GB", preview.path("models").get(0).asText());
            assertEquals(1, preview.path("models").size());
            assertEquals("QTIT00000091", preview.path("locked").get(0).path("quotationNo").asText());
            assertEquals("QTIT00000092", preview.path("drafts").get(0).path("quotationNo").asText());

            ok(call(post(MY + "/" + task + "/withdraw"), lin));
            SourcingQuoteEvent w = quoteEvents().get(quoteEvents().size() - 1);
            assertTrue(w.withdrawn(), "撤回通知供应链");
            assertEquals(List.of(jdbc.queryForObject("select id from sourcing_quote where inquiry_item_id = ? and deleted_at is null",
                    Long.class, items.get(0))), w.quoteIds(), "只带撤回的回价");
            assertEquals(2, jdbc.queryForObject("select status from sourcing_task where id = ?", Integer.class, task), "回到询价中");
            assertEquals(5, jdbc.queryForObject("select status from customer_inquiry where id = ?", Integer.class, inq), "询盘回到询价中");
            assertEquals(1, jdbc.queryForObject("select priced_item_count from customer_inquiry where id = ?", Integer.class, inq));
            assertEquals(1, jdbc.queryForObject("select status from sourcing_quote where inquiry_item_id = ? and deleted_at is null", Integer.class,
                    items.get(0)), "撤回的回价变回草稿");
            assertEquals(2, jdbc.queryForObject("select status from sourcing_quote where inquiry_item_id = ? and deleted_at is null", Integer.class,
                    items.get(1)), "已报给客户的不动");
            JsonNode d = ok(call(get(INQ + "/" + inq), admin));
            assertTrue(d.path("items").get(0).path("selectedQuote").isMissingNode() || d.path("items").get(0).path("selectedQuote").isNull(),
                    "业务员看不到撤回的价格");
            assertEquals("只有已回价的任务可以撤回回价", call(post(MY + "/" + task + "/withdraw"), lin).path("message").asText());

            // 改好后重新提交：任务与询盘再回到已回价、可报价
            ok(call(json(put(MY + "/" + task + "/quotes"), quotes(true, items.get(0), false, null, List.of(entry(2, "华南工控", "540", 1, 1)))), lin));
            assertEquals(3, jdbc.queryForObject("select status from sourcing_task where id = ?", Integer.class, task));
            assertEquals(6, jdbc.queryForObject("select status from customer_inquiry where id = ?", Integer.class, inq));
        } finally {
            jdbc.update("delete from quotation_item where quotation_id in (?, ?)", sent, draft);
            jdbc.update("delete from quotation where id in (?, ?)", sent, draft);
        }
    }

    @Test
    void taxIncludedQuote_comparedByPriceExcludingTax() throws Exception {
        login();
        long inq = inquiry(false, row("Delta", "HMI", "DOP-107BV", 1));
        long task = taskId(inq, "Delta");
        long item = itemIds(task).get(0);
        assign(task, BUYER_LIN);
        String lin = token("it_lin");
        Map<String, Object> taxed = entry(1, "含税店", "113", 1, 1);
        taxed.put("taxIncluded", true);
        taxed.put("taxRate", 7);
        assertTrue(call(json(put(MY + "/" + task + "/quotes"), quotes(true, item, false, null, List.of(taxed))), lin)
                .path("message").asText().contains("税率不在可选值内"));
        taxed.put("taxRate", 13);
        ok(call(json(put(MY + "/" + task + "/quotes"), quotes(true, item, false, null, List.of(taxed, entry(2, "不含税店", "105", 1, 1)))), lin));
        JsonNode cost = ok(call(get(INQ + "/" + inq), admin)).path("items").get(0).path("selectedQuote");
        assertEquals(0, new BigDecimal("100.00").compareTo(cost.path("unitPriceCny").decimalValue()), "含税 113 ÷ 1.13 = 100，比 105 便宜");
        assertEquals(0, new BigDecimal("113.00").compareTo(cost.path("unitPrice").decimalValue()), "原价保留");
        assertTrue(cost.path("taxIncluded").asBoolean());
        assertEquals(0, new BigDecimal("13").compareTo(cost.path("taxRate").decimalValue()));
    }

    @Test
    void returnTimeoutAndReview() throws Exception {
        login();
        long inq = inquiry(false, row("Mitsubishi", "其他", "MR-PWCNS4", 5));
        long task = taskId(inq, "Mitsubishi");
        assign(task, BUYER_LIN);
        jdbc.update("update sourcing_task set first_assigned_at = date_sub(now(), interval 25 hour) where id = ?", task);
        assertEquals(1, ok(call(get(BOARD).param("status", "2"), admin)).path("stats").path("timeout").asInt());
        assertTrue(ok(call(get(MY), token("it_lin"))).get(0).path("timeout").asBoolean());
        assertEquals(1, ok(call(json(post(INQ + "/page"), "{\"timeoutOnly\":true}"), admin)).path("total").asInt());
        assertEquals(1, ok(call(json(post(INQ + "/page"), "{}"), admin)).path("records").get(0).path("timeoutTaskCount").asInt());

        long urgent = inquiry(true, row("Omron", "传感器", "E3Z-D61", 10));
        long uTask = taskId(urgent, "Omron");
        assign(uTask, BUYER_JIANG);
        jdbc.update("update sourcing_task set first_assigned_at = date_sub(now(), interval 5 hour) where id = ?", uTask);
        assertEquals(2, ok(call(get(BOARD).param("status", "2"), admin)).path("stats").path("timeout").asInt(), "紧急任务 4 小时超时");

        ok(call(json(post(MY + "/" + task + "/return"), "{\"reason\":1,\"note\":\"像是少写了后缀\"}"), token("it_lin")));
        // 12-04 反馈第 3 条：型号存疑退回进「已退回」，不在待分配、不能分配，等业务员核实
        JsonNode pool = ok(call(get(BOARD), admin));
        for (JsonNode t : pool.path("tasks")) {
            assertTrue(t.path("id").asLong() != task, "已退回的任务不在待分配");
        }
        assertEquals(1, pool.path("tabs").path("returned").asInt());
        JsonNode returned = ok(call(get(BOARD).param("status", "7"), admin)).path("tasks").get(0);
        assertEquals(task, returned.path("id").asLong());
        assertTrue(returned.path("awaitingVerify").asBoolean());
        assertEquals("型号存疑", returned.path("returnReasonLabel").asText());
        assertEquals("林熙", returned.path("returnedByName").asText());
        assertTrue(call(json(post(BOARD + "/assign"), "{\"taskIds\":[" + task + "],\"assigneeId\":" + BUYER_JIANG + "}"), admin)
                .path("message").asText().contains("等业务员核实型号"));
        assertTrue(ok(call(get(INQ + "/" + inq), admin)).path("inquiry").path("needsReview").asBoolean(), "型号存疑提醒业务员核实");

        JsonNode rt = ok(call(get(INQ + "/" + inq + "/returned-tasks"), admin)).get(0);
        assertEquals(task, rt.path("taskId").asLong());
        long itemId = rt.path("items").get(0).path("itemId").asLong();
        String verify = "{\"taskId\":" + task + ",\"note\":\"客户重新拍了铭牌\",\"items\":[{\"itemId\":" + itemId
                + ",\"actualModel\":\"MR-PWCNS4-01\",\"nameplates\":%s}]}";
        assertTrue(call(json(post(INQ + "/" + inq + "/verify-returned"), String.format(verify, "[]")), admin)
                .path("message").asText().contains("上传铭牌照片"), "每个型号要有铭牌照片");
        byte[] png = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D, 'I', 'H', 'D', 'R'};
        String key = ok(call(multipart(INQ + "/attachments").file(new MockMultipartFile("file", "plate.png", "image/png", png)), admin))
                .path("fileKey").asText();
        ok(call(json(post(INQ + "/" + inq + "/verify-returned"),
                String.format(verify, "[{\"fileKey\":\"" + key + "\",\"fileName\":\"plate.png\"}]")), admin));
        assertEquals(0, jdbc.queryForObject("select awaiting_verify from sourcing_task where id = ?", Integer.class, task));
        assertEquals(1, jdbc.queryForObject("select status from sourcing_task where id = ?", Integer.class, task), "核实后回到待分配");
        assertEquals("MR-PWCNS4-01", jdbc.queryForObject("select actual_model from inquiry_item where id = ?", String.class, itemId));
        assertEquals(1, jdbc.queryForObject("select count(*) from customer_inquiry_attachment where inquiry_item_id = ? and kind = 2",
                Integer.class, itemId));
        assertFalse(ok(call(get(INQ + "/" + inq), admin)).path("inquiry").path("needsReview").asBoolean(), "核实完清除提醒");
        assertTrue(call(json(post(INQ + "/" + inq + "/verify-returned"), String.format(verify, "[]")), admin)
                .path("message").asText().contains("已不在「已退回」"), "不能重复核实");
        JsonNode logs = ok(call(get(BOARD + "/tasks/" + task), admin)).path("logs");
        assertEquals("核实型号后回到待分配", logs.get(0).path("action").asText());
        assertEquals("已退回", logs.get(0).path("fromStatusName").asText());
        assertEquals("待分配", logs.get(0).path("toStatusName").asText());
        assertTrue(logs.get(0).path("note").asText().contains("MR-PWCNS4 真实型号为 MR-PWCNS4-01"));
        assertEquals("退回：型号存疑", logs.get(1).path("action").asText());
        assertEquals("林熙", logs.get(1).path("operatorName").asText());
        assertEquals("分配给林熙", logs.get(2).path("action").asText());
        assertEquals("确认型号，生成询价任务", logs.get(logs.size() - 1).path("action").asText());

        ok(call(json(post(BOARD + "/tasks/" + uTask + "/assignees"), "{\"assigneeId\":" + BUYER_LIN + "}"), admin));
        ok(call(json(post(MY + "/" + uTask + "/return"), "{\"reason\":3}"), token("it_lin")));
        assertEquals(2, jdbc.queryForObject("select status from sourcing_task where id = ?", Integer.class, uTask), "比价时只退出自己");
    }

    @Test
    void rules_previewManualTrialAndAutoAssign() throws Exception {
        login();
        ok(call(json(post(BOARD + "/rules"), "{\"matchType\":1,\"matchValues\":[\"delta\"],\"assigneeId\":" + BUYER_JIANG + "}"), admin));
        JsonNode rules = ok(call(get(BOARD + "/rules"), admin));
        assertFalse(rules.path("autoAssign").asBoolean(), "自动分配默认关闭");
        assertEquals("江晓晞", rules.path("rules").get(0).path("assigneeName").asText());

        long inq = inquiry(false, row("Delta", "HMI", "DOP-110WS", 5), row("Mitsubishi", "伺服电机", "HG-SN302BJ", 1));
        long dTask = taskId(inq, "Delta");
        long mTask = taskId(inq, "Mitsubishi");
        assertEquals(1, jdbc.queryForObject("select status from sourcing_task where id = ?", Integer.class, dTask), "开关关闭时不自动分配");
        JsonNode preview = ok(call(json(post(BOARD + "/rule-preview"), "{\"taskIds\":[" + dTask + "," + mTask + "]}"), admin));
        for (JsonNode p : preview) {
            if (p.path("taskId").asLong() == dTask) {
                assertEquals(BUYER_JIANG, p.path("assigneeId").asLong());
                assertEquals("规则 1", p.path("basis").asText());
            } else {
                assertEquals("没有命中规则，按推荐", p.path("basis").asText());
            }
        }
        assertEquals(1, jdbc.queryForObject("select status from sourcing_task where id = ?", Integer.class, dTask), "预览不分配");
        ok(call(json(post(BOARD + "/assign-by-rule"), "{\"taskIds\":[" + dTask + "]}"), admin));
        assertEquals(BUYER_JIANG, jdbc.queryForObject("select assignee_id from sourcing_task_assignee where task_id = ? and active = 1", Long.class, dTask));

        ok(call(json(put(BOARD + "/rules/auto-assign"), "{\"enabled\":true}"), admin));
        long next = inquiry(false, row("Delta", "HMI", "DOP-107BV", 2));
        long auto = taskId(next, "Delta");
        assertEquals(2, jdbc.queryForObject("select status from sourcing_task where id = ?", Integer.class, auto), "开关打开后自动分配");
        assertEquals(BUYER_JIANG, jdbc.queryForObject("select assignee_id from sourcing_task_assignee where task_id = ?", Long.class, auto));
    }

    /** 测试专用品类（编码前缀 its_），不依赖种子数据 */
    private long itsCategory(String code, String zh, Long parentId) {
        jdbc.update("insert into product_category (tenant_id, category_code, category_name, category_name_zh, parent_id, status, create_by) "
                + "values (0, ?, ?, ?, ?, 1, 'its')", code, code, zh, parentId);
        return jdbc.queryForObject("select id from product_category where tenant_id = 0 and category_code = ?", Long.class, code);
    }

    private void cleanupItsCategories() {
        jdbc.update("delete from product_category where category_code like 'its\\_%' and parent_id is not null");
        jdbc.update("delete from product_category where category_code like 'its\\_%'");
    }

    @Test
    void subCategoriesShareTopCategoryTask_andCategoryRuleHitsByTopCategory() throws Exception {
        cleanupItsCategories();
        try {
            long motion = itsCategory("its_motion", "仝己运动", null);
            itsCategory("its_drive", "仝己驱动器", motion);
            itsCategory("its_motor", "仝己电机", motion);
            login();
            ok(call(json(post(BOARD + "/rules"), "{\"matchType\":2,\"matchValues\":[\"仝己驱动器\"],\"assigneeId\":" + BUYER_JIANG + "}"), admin));

            long inq = inquiry(false, row("Mitsubishi", "仝己驱动器", "MR-J4-70A", 2), row("Mitsubishi", "仝己电机", "HG-SN302BJ", 1),
                    row("Mitsubishi", "仝己驱动器", "MR-J4-100A", 1));
            assertEquals(1, jdbc.queryForObject("select count(*) from sourcing_task where customer_inquiry_id = ?", Integer.class, inq),
                    "同一一级品类下的细分品类合并为一个任务");
            long task = taskId(inq, "Mitsubishi");
            Map<String, Object> t = jdbc.queryForMap("select category, category_id, item_count from sourcing_task where id = ?", task);
            assertEquals("仝己运动", t.get("category"), "任务品类名为一级品类中文名");
            assertEquals(motion, ((Number) t.get("category_id")).longValue());
            assertEquals(3, ((Number) t.get("item_count")).intValue());
            assertEquals(List.of("仝己驱动器", "仝己电机", "仝己驱动器"), jdbc.queryForList(
                    "select category from inquiry_item where sourcing_task_id = ? order by line_no", String.class, task), "任务内各型号保留细分品类");

            JsonNode preview = ok(call(json(post(BOARD + "/rule-preview"), "{\"taskIds\":[" + task + "]}"), admin));
            assertEquals(BUYER_JIANG, preview.get(0).path("assigneeId").asLong(), "规则「仝己驱动器」对应到一级「仝己运动」，命中");
            assertEquals("规则 1", preview.get(0).path("basis").asText());
        } finally {
            cleanupItsCategories();
        }
    }

    @Test
    void concurrentSubmitsKeepProgressConsistent() throws Exception {
        login();
        long inq = inquiry(false, row("ABB", "变频器", "ACS580-01-12A7-4", 1), row("ABB", "变频器", "ACS580-01-17A0-4", 1));
        long task = taskId(inq, "ABB");
        List<Long> items = itemIds(task);
        assign(task, BUYER_LIN);
        ok(call(json(post(BOARD + "/tasks/" + task + "/assignees"), "{\"assigneeId\":" + BUYER_JIANG + "}"), admin));
        String lin = token("it_lin");
        String jiang = token("it_jiang");
        String b1 = quotes(true, items.get(0), false, null, List.of(entry(2, "a", "4100", 1, 1)));
        String b2 = quotes(true, items.get(1), false, null, List.of(entry(1, "b", "5200", 1, 1)));
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        List<Callable<JsonNode>> jobs = new ArrayList<>();
        jobs.add(() -> {
            start.await();
            return call(json(put(MY + "/" + task + "/quotes"), b1), lin);
        });
        jobs.add(() -> {
            start.await();
            return call(json(put(MY + "/" + task + "/quotes"), b2), jiang);
        });
        List<Future<JsonNode>> futures = new ArrayList<>();
        for (Callable<JsonNode> j : jobs) {
            futures.add(pool.submit(j));
        }
        start.countDown();
        for (Future<JsonNode> f : futures) {
            ok(f.get());
        }
        pool.shutdown();
        assertEquals(2, jdbc.queryForObject("select priced_item_count from customer_inquiry where id = ?", Integer.class, inq));
        assertEquals(6, jdbc.queryForObject("select status from customer_inquiry where id = ?", Integer.class, inq));
        assertEquals(3, jdbc.queryForObject("select status from sourcing_task where id = ?", Integer.class, task));
    }
}
