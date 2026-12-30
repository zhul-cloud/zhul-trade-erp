package com.zhul.erp.modules.listing;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.zhul.erp.framework.storage.FileStorageService;
import com.zhul.erp.modules.aitask.dto.AiTaskCallbackRequest;
import com.zhul.erp.modules.aitask.service.AiOrchestratorClient;
import com.zhul.erp.modules.aitask.service.AiTaskService;
import com.zhul.erp.modules.listing.service.ListingSheetGuard;
import com.zhul.erp.support.TenantContractSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.boot.test.web.server.LocalServerPort;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.stream.StreamSupport;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.mockingDetails;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * spec product/listing-sheet、product/listing-task：发品单生成、修改、审核、退回，领取、照单发品、提交、核实，
 * 兼职可见范围，发品设置，AI 填写
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ListingSheetContractTest extends TenantContractSupport {

    private static final int A = 99713;
    private static final int B = 99714;
    private static final String BRAND = "ITLSBrand";
    private static final String SHEETS = "/api/v1/listing-sheets/";
    private static final String EXECUTE = "/api/v1/listing-execute";
    private static final String SETTINGS = "/api/v1/listing-settings";
    private static final String TASKS = "/api/v1/listing-tasks";
    private static final String CONTENT = "/api/v1/product/content-tasks";
    private static final int MENU = 100117;
    private static final int EXECUTE_BUTTON = 110277;
    private static final String WORKER = "it_ls_worker";
    private static final String OPS = "it_ls_ops";
    private static final String OTHER = "it_ls_other";

    @LocalServerPort
    private int port;
    @MockBean
    private AiOrchestratorClient orchestrator;
    @Autowired
    private AiTaskService aiTaskService;
    @Autowired
    private FileStorageService files;
    @Autowired
    private ListingSheetGuard guard;

    private long brand;
    private long plc;
    private long product;
    private long task;
    /** 运营（管理员）、兼职、另一个执行人（管理员） */
    private String ops;
    private String worker;
    private String other;

    @BeforeEach
    void seed() throws Exception {
        cleanup();
        jdbc.update("insert into product_brand (tenant_id, brand_name, status) values (0, ?, 1)", BRAND);
        brand = jdbc.queryForObject("select id from product_brand where brand_name = ?", Long.class, BRAND);
        plc = jdbc.queryForObject("select id from product_category where category_code = 'plc_cpu' and tenant_id = 0", Long.class);
        jdbc.update("insert into tenant_package (id, name, menu_ids, remark, status) select ?, '发品单测试套餐', json_arrayagg(id), '', 1 from resource", A);
        jdbc.update("insert into tenant (id, code, name, package_id, contact_name, contact_phone, expire_time, status) "
                + "values (?, 'ITLS', '发品单测试公司', ?, '', '', '2099-01-01', 1)", A, A);
        testUserTenant = A;
        loginWithResources(WORKER, MENU, EXECUTE_BUTTON);
        admin(OPS, 1);
        admin(OTHER, 2);
        ops = token(OPS, A);
        worker = token(WORKER, A);
        other = token(OTHER, A);
        product = product("LS-1", plc);
        task = task(product, "alibaba");
        content(product);
        image("LS-1", "it-ls/main.png", 700);
        when(orchestrator.submit(any(), anyLong(), any(), any())).thenAnswer(inv -> new CompletableFuture<>());
        settings();
    }

    /** 第二、第三个账号；基类每次只留一个测试账号 */
    private void admin(String username, int offset) {
        jdbc.update("insert into account (id, tenant_id, user_id, username, admin_flag) select id + ?, tenant_id, user_id + ?, ?, 1 from account where username = ?",
                offset, offset, username, WORKER);
        jdbc.update("insert into user_basic (id, tenant_id, name, username, role_code) select id + ?, tenant_id, ?, ?, 'it_ls_none' from user_basic where username = ?",
                offset, username, username, WORKER);
    }

    @AfterEach
    void cleanup() {
        String products = "(select id from product where brand_id in (select id from product_brand where brand_name = '" + BRAND + "'))";
        for (String t : new String[] {"listing_task", "product_content_import", "product_content_task", "product_platform_content",
                "product_platform_keyword", "product_specification", "product_customs", "product_logistics", "product_reference_price"}) {
            jdbc.update("delete from " + t + " where product_id in " + products);
        }
        for (String t : new String[] {"listing_sheet", "listing_platform_attribute", "listing_category_map", "listing_platform_category",
                "listing_store_template", "listing_package_default", "media_item", "biz_attachment", "ai_task"}) {
            jdbc.update("delete from " + t + " where tenant_id in (?, ?)", A, B);
        }
        jdbc.update("delete from product where brand_id in (select id from product_brand where brand_name = ?)", BRAND);
        jdbc.update("delete from product_brand where brand_name = ?", BRAND);
        jdbc.update("delete from account where username in (?, ?)", OPS, OTHER);
        jdbc.update("delete from user_basic where username in (?, ?)", OPS, OTHER);
        jdbc.update("delete from exchange_rate where tenant_id in (?, ?)", A, B);
        jdbc.update("delete from tenant where id = ?", A);
        jdbc.update("delete from tenant_package where id = ?", A);
        removeAiConfig(A);
        files.deleteQuietly("LOCAL", "it-ls/main.png", false);
        files.deleteQuietly("LOCAL", "it-ls/small.png", false);
        files.deleteQuietly("LOCAL", "it-ls/big.png", false);
    }

    // ================================================================ 流程

    @Test
    void fullFlow_fillReviewClaimSubmitVerify() throws Exception {
        JsonNode s = view();
        assertEquals("ready", s.path("mode").asText());
        assertEquals(2, s.path("status").asInt(), "没有依据的都填了 other，没有缺项：" + missing(s));
        assertEquals("LS-1 Controller Genuine", field(s, "title").path("values").get(0).asText());
        assertEquals("Genuine part", field(s, "selling_points").path("values").get(0).asText(), "去掉加粗符号，平台输入框不认");
        assertEquals("01.png", field(s, "images").path("values").get(0).asText());
        assertEquals("Original", field(s, "attr.brand").path("values").get(0).asText(), "没有授权的品牌填 Original");
        assertEquals("ok", field(s, "attr.brand").path("state").asText(), "不用确认");
        assertEquals("999", field(s, "stock").path("values").get(0).asText());
        assertTrue(s.path("estimate").asBoolean(), "没有实测包装，用品类默认值");
        assertEquals("ok", field(s, "package").path("state").asText(), "默认包装不用确认");
        assertEquals("reference", s.path("price").path("source").asText());
        String time = jdbc.queryForObject("select cast(update_time as char) from listing_sheet where task_id = ?", String.class, task);
        view();
        assertEquals(time, jdbc.queryForObject("select cast(update_time as char) from listing_sheet where task_id = ?", String.class, task), "查看不改更新时间");

        // 有缺项不能审核：没有原产地
        jdbc.update("update product_customs set origin_country = '' where product_id = ?", product);
        assertEquals(1, view().path("status").asInt());
        assertTrue(message(call(json(post(SHEETS + task + "/review"), "{}"), ops)).startsWith("还有"));
        s = fillMissing(view());
        assertEquals(2, s.path("status").asInt(), missing(s));
        // 参考价、没有资料填的 other 要确认；确认内容按页面上看到的标识
        assertTrue(message(call(json(post(SHEETS + task + "/review"), "{}"), ops)).contains("要确认"));
        assertEquals(1, batch(List.of(task)).size());
        assertFalse(batch(List.of(task)).get(0).path("ok").asBoolean(), "有待确认内容的不能批量通过");
        s = approve(s);
        assertEquals(3, s.path("status").asInt());
        assertEquals("发品单已审核，先撤回审核再修改", message(edit("title", List.of("x"))));
        assertEquals("这个任务有发品单，由执行人提交、运营核实后变为已发布",
                message(call(json(post(TASKS + "/" + task + "/publish"), "{\"listingUrl\":\"https://a.example/1\"}"), ops)));

        // 领取：一个人领到，另一个人看到已被领取
        assertEquals(1, rows("open", worker).size());
        JsonNode e = ok(call(post(EXECUTE + "/" + task + "/claim"), worker));
        assertTrue(e.path("mine").asBoolean());
        assertEquals("已被领取", message(call(post(EXECUTE + "/" + task + "/claim"), other)));
        assertEquals(0, rows("open", other).size());
        assertEquals(1, rows("mine", worker).size());
        assertNoInternal(e);

        // 图片包：真实端口下载，按顺序命名
        HttpResponse<byte[]> zip = download(EXECUTE + "/" + task + "/images.zip", worker);
        assertEquals(200, zip.statusCode());
        assertEquals(List.of("01.png"), names(zip.body()));

        // 步骤没做完不能提交；做完后进度换设备仍在
        assertTrue(message(submit("submit", Map.of("platformItemId", "1600"))).startsWith("还有步骤没有完成"));
        for (JsonNode step : e.path("steps")) {
            ok(call(json(post(EXECUTE + "/" + task + "/progress"), write(Map.of("step", step.path("key").asText(), "done", true))), worker));
        }
        assertEquals(e.path("steps").size(), ok(call(get(EXECUTE + "/" + task), worker)).path("done").size());
        assertEquals("平台链接和商品编号至少填一项", message(submit("submit", Map.of())));
        ok(submit("submit", Map.of("platformItemId", "1600", "platformStatus", "审核中")));
        assertEquals(7, status(task));
        assertEquals("任务已提交", message(submit("submit", Map.of("platformItemId", "1600"))));
        assertEquals(1, rows("submitted", worker).size());

        // 列表：待核实页签、商品状态
        assertEquals(1, ok(call(json(post(TASKS + "/counts"), "{}"), ops)).path("verify").asInt());
        JsonNode row = ok(call(json(post(TASKS + "/page"), "{\"tab\":\"verify\"}"), ops)).path("records").get(0);
        assertEquals("待核实", row.path("statusName").asText());
        assertEquals(WORKER, row.path("tasks").get(0).path("submittedBy").asText());
        assertFalse(row.path("tasks").get(0).path("executorName").asText().isEmpty(), "提交后仍看得到是谁发的");

        // 退回：仍由原执行人领取，保留编号；再提交后核实
        assertEquals("请补上平台链接", message(call(json(post(SHEETS + task + "/verify"), "{\"platformItemId\":\"1600\"}"), ops)));
        ok(call(json(post(SHEETS + task + "/return"), "{\"reason\":\"价格填错\"}"), ops));
        e = ok(call(get(EXECUTE + "/" + task), worker));
        assertTrue(e.path("mine").asBoolean());
        assertEquals("价格填错", e.path("returnReason").asText());
        assertEquals("1600", e.path("platformItemId").asText());
        ok(submit("submit", Map.of("platformItemId", "1600")));
        ok(call(json(post(SHEETS + task + "/verify"), "{\"platformItemId\":\"1600\",\"listingUrl\":\"https://a.example/1600\"}"), ops));
        Map<String, Object> t = jdbc.queryForMap("select status, published_by, verified_by, package_estimate from listing_task where id = ?", task);
        assertEquals(2, ((Number) t.get("status")).intValue());
        assertEquals(WORKER, t.get("published_by"), "发布人是提交人");
        assertEquals(OPS, t.get("verified_by"));
        assertTrue(String.valueOf(t.get("package_estimate")).contains("1.2"));

        // 实测包装出来后提醒，标已更新后不再提醒
        assertFalse(view().hasNonNull("measuredPack"));
        jdbc.update("insert into product_logistics (tenant_id, product_id, gross_weight_kg, package_length_mm, package_width_mm, package_height_mm) "
                + "values (0, ?, 0.9, 200, 150, 100)", product);
        assertTrue(view().hasNonNull("measuredPack"));
        ok(call(post(SHEETS + task + "/package-updated"), ops));
        assertFalse(view().hasNonNull("measuredPack"));
    }

    @Test
    void existing_problem_abandon_expire() throws Exception {
        approve(fillMissing(view()));
        ok(call(post(EXECUTE + "/" + task + "/claim"), worker));
        // 报问题：回到待审核并取消领取
        ok(call(json(post(EXECUTE + "/" + task + "/problem"), "{\"field\":\"工作电压\",\"message\":\"平台没有这个选项\"}"), worker));
        JsonNode s = view();
        assertEquals(2, s.path("status").asInt());
        assertEquals("工作电压", s.path("problem").path("field").asText());
        assertNull(claimedBy());
        assertTrue(message(call(get(EXECUTE + "/" + task), worker)).startsWith("内容有变化"));
        assertEquals(1, ok(call(json(post(TASKS + "/page"), "{\"tab\":\"pending\",\"sheet\":\"problem\"}"), ops)).path("total").asInt());

        // 放弃、超时都放回
        approve(s);
        ok(call(post(EXECUTE + "/" + task + "/claim"), worker));
        ok(call(post(EXECUTE + "/" + task + "/abandon"), worker));
        assertNull(claimedBy());
        ok(call(post(EXECUTE + "/" + task + "/claim"), worker));
        guard.tick();
        assertTrue(claimedBy() != null, "没超时不放回");
        jdbc.update("update listing_sheet set claimed_at = date_sub(now(), interval 25 hour) where task_id = ?", task);
        guard.tick();
        assertNull(claimedBy());
        assertEquals(3, ((Number) jdbc.queryForObject("select status from listing_sheet where task_id = ?", Integer.class, task)).intValue(), "发品单仍是已审核");

        // 店铺已有：填原链接，不用走完步骤
        ok(call(post(EXECUTE + "/" + task + "/claim"), worker));
        assertEquals("请填写店铺里原有商品的链接", message(submit("existing", Map.of())));
        ok(submit("existing", Map.of("listingUrl", "https://a.example/old")));
        ok(call(json(post(SHEETS + task + "/verify"), "{\"listingUrl\":\"https://a.example/old\"}"), ops));
        JsonNode row = ok(call(get(TASKS + "/" + task), ops)).path("task");
        assertTrue(row.path("storeExisting").asBoolean());
        assertFalse(row.path("contentUpdated").asBoolean(), "店铺已有的从核实时算起，不提示内容有更新");
    }

    @Test
    void claimAtOnce_onlyOneGetsIt() throws Exception {
        approve(fillMissing(view()));
        for (int round = 0; round < 5; round++) {
            CyclicBarrier start = new CyclicBarrier(2);
            ExecutorService pool = Executors.newFixedThreadPool(2);
            try {
                List<Future<Integer>> results = new ArrayList<>();
                for (String token : List.of(worker, other)) {
                    results.add(pool.submit(() -> {
                        start.await();
                        return call(post(EXECUTE + "/" + task + "/claim"), token).path("code").asInt();
                    }));
                }
                int won = 0;
                for (Future<Integer> r : results) {
                    won += r.get() == 0 ? 1 : 0;
                }
                assertEquals(1, won, "同时领取只有一个人领到");
            } finally {
                pool.shutdown();
            }
            jdbc.update("update listing_sheet set claimed_by = null, claimed_at = null where task_id = ?", task);
        }
    }

    @Test
    void changesAfterReview_reopen() throws Exception {
        JsonNode s = approve(fillMissing(view()));
        ok(call(post(EXECUTE + "/" + task + "/claim"), worker));
        // 型号直接改库（没有事件）：提交被拦，定时复查退回
        jdbc.update("update product set mpn_raw = 'LS-1A' where id = ?", product);
        assertTrue(message(submit("existing", Map.of("listingUrl", "https://a.example/1"))).startsWith("内容有变化"));
        guard.tick();
        s = view();
        assertEquals("商品型号、品牌或品类有变化", s.path("backReason").asText());
        assertNull(claimedBy());
        jdbc.update("update product set mpn_raw = 'LS-1' where id = ?", product);

        // 营销内容重新导入：同一事务里就退回
        approve(view());
        // 更新时间只到秒：审核时的版本往前挪一分钟，免得和下面的导入落在同一秒
        jdbc.update("update listing_sheet set content_at = date_sub(content_at, interval 1 minute) where task_id = ?", task);
        String md = "---\ntype: marketing\nplatform: alibaba\nbrand: " + BRAND + "\nmodel: LS-1\nlang: en\n---\n\n## 标题\nLS-1 New Title\n\n## 卖点\n- Genuine\n";
        ok(call(json(post(CONTENT + "/marketing/confirm"), write(Map.of("files", List.of(Map.of("fileName", "x.md", "content", md))))), ops));
        assertEquals("营销内容有更新", jdbc.queryForObject("select back_reason from listing_sheet where task_id = ?", String.class, task));

        // 停用正在使用的选项：退回待审核
        s = approve(fillMissing(view()));
        String used = field(s, "attr.memory_type").path("values").get(0).asText();
        long category = s.path("categoryId").asLong();
        ObjectNode attr = (ObjectNode) StreamSupport.stream(ok(call(get(SETTINGS + "/categories/" + category + "/attributes"), ops)).spliterator(), false)
                .filter(x -> "记忆".equals(x.path("label").asText())).findFirst().orElseThrow();
        attr.path("options").forEach(o -> {
            if (o.path("value").asText().equals(used)) {
                ((ObjectNode) o).put("disabled", true);
            }
        });
        ok(call(json(post(SETTINGS + "/categories/" + category + "/attributes"), attr.toString()), ops));
        assertEquals(2, jdbc.queryForObject("select status from listing_sheet where task_id = ?", Integer.class, task));
    }

    @Test
    void editing_rules() throws Exception {
        view();
        assertEquals("这一项不能在这里修改", message(edit("price.1.usd", List.of("1"))));
        assertEquals("价格要大于 0，最多 2 位小数", message(edit("price.base", List.of("1.234"))));
        assertEquals("毛重和长宽高都要填", message(edit("package", List.of("1"))));
        JsonNode s = ok(edit("title", List.of("Without model")));
        assertEquals("error", field(s, "title").path("state").asText(), "标题里要有完整型号");
        s = ok(edit("title", null));
        assertEquals("LS-1 Controller Genuine", field(s, "title").path("values").get(0).asText(), "恢复自动");
        s = ok(edit("price.base", List.of("88.00")));
        assertEquals("manual", s.path("price").path("source").asText());
        assertTrue(field(s, "price").path("manual").asBoolean());
        s = ok(edit("custom.9.name", List.of("Warranty")));
        assertEquals("error", field(s, "custom.9.value").path("state").asText(), "名称和内容成对");
        s = ok(edit("custom.9.name", null));
        assertTrue(field(s, "custom.9.name").isMissingNode());

        // 主图：尺寸不够的不能选；清空后恢复自动
        long small = image("LS-1", "it-ls/small.png", 300);
        s = view();
        JsonNode bad = StreamSupport.stream(s.path("media").spliterator(), false).filter(m -> m.path("key").asText().equals("i" + small)).findFirst().orElseThrow();
        assertEquals("尺寸不够，至少 640×640", bad.path("problem").asText());
        assertTrue(message(call(json(put(SHEETS + task + "/images"), write(Map.of("keys", List.of("i" + small)))), ops)).contains("尺寸不够"));
        ok(call(json(put(SHEETS + task + "/images"), "{\"keys\":[]}"), ops));

        // 改选类目：属性清空，其他人工内容保留
        ok(edit("attr.memory_type", List.of(field(s, "attr.memory_type").path("options").get(0).asText())));
        JsonNode hmi = StreamSupport.stream(s.path("categories").spliterator(), false).filter(c -> c.path("name").asText().contains("触摸屏")).findFirst().orElseThrow();
        s = ok(call(json(put(SHEETS + task + "/category"), write(Map.of("categoryId", hmi.path("id").asLong()))), ops));
        assertEquals(hmi.path("id").asLong(), s.path("categoryId").asLong());
        assertTrue(field(s, "attr.memory_type").isMissingNode());
        assertEquals("88.00", s.path("price").path("amount").asText());
        assertEquals(hmi.path("id").asLong(), view().path("categoryId").asLong(), "重新打开仍是改选的类目");
    }

    @Test
    void modes_and_permissions() throws Exception {
        // 筛选「可用发品单」「未开始」：只有平台类目已有属性表的商品
        assertEquals(1, sheetRows("ready"));
        assertEquals(1, sheetRows("none"));
        // 一级品类、没有对应、没有属性表
        long parent = jdbc.queryForObject("select parent_id from product_category where id = ?", Long.class, plc);
        jdbc.update("update product set category_id = ? where id = ?", parent, product);
        assertEquals("none", view().path("mode").asText(), "一级品类没有设置");
        jdbc.update("update product set category_id = (select id from product_category where category_code = 'servo_drive' and tenant_id = 0) where id = ?", product);
        assertEquals("pending", view().path("mode").asText());
        assertEquals(0, sheetRows("ready"));
        assertEquals(0, sheetRows("none"));
        assertEquals("这个平台类目还没有属性表，先到发品设置补齐", message(edit("title", List.of("LS-1"))));
        jdbc.update("update product set category_id = 0 where id = ?", product);
        assertEquals("none", view().path("mode").asText());
        // 没有发品单的任务仍可直接标已发布
        long mic = task(product, "mic");
        ok(call(json(post(TASKS + "/" + mic + "/publish"), "{\"listingUrl\":\"https://a.example/m\"}"), ops));
        jdbc.update("update product set category_id = ? where id = ?", plc, product);

        // 兼职：运营端接口、设置都不能访问；没审核的任务看不到内容
        assertEquals(403, perform(get(SHEETS + task), worker).getStatus());
        assertEquals(403, perform(json(post(TASKS + "/page"), "{}"), worker).getStatus());
        assertEquals(403, perform(get(TASKS + "/" + task), worker).getStatus());
        assertEquals(403, perform(get(SETTINGS), worker).getStatus());
        assertEquals(403, perform(json(post(SHEETS + task + "/review"), "{}"), worker).getStatus());
        fail(call(get(EXECUTE + "/" + task), worker));
        assertEquals("请先领取任务", message(afterApprove()));

        // 只有菜单、没有执行权限：能看运营端，不能执行
        loginWithResources("it_ls_viewer", MENU);
        String viewer = token("it_ls_viewer", A);
        ok(call(get(SHEETS + task), viewer));
        assertEquals(403, perform(get(EXECUTE), viewer).getStatus());
        assertEquals(403, perform(json(post(SHEETS + task + "/withdraw"), "{}"), viewer).getStatus());

        // 其他公司查不到
        String b = token(OPS, B);
        assertEquals("发品任务不存在", message(call(get(SHEETS + task), b)));
        assertEquals("发品任务不存在", message(call(post(EXECUTE + "/" + task + "/claim"), b)));
        assertEquals(0, rows("open", b).size());
    }

    private int sheetRows(String sheet) throws Exception {
        return ok(call(json(post(TASKS + "/page"), write(Map.of("tab", "pending", "sheet", sheet))), ops)).path("total").asInt();
    }

    private JsonNode afterApprove() throws Exception {
        approve(fillMissing(view()));
        return submit("submit", Map.of("platformItemId", "1"));
    }

    @Test
    void ai_fillsOnlyOpenOptions_withBasis() throws Exception {
        seedAiConfig(A);
        view();
        ok(edit("attr.interface", List.of(field(view(), "attr.interface").path("options").get(0).asText())));
        JsonNode res = ok(call(json(post(SHEETS + "ai"), write(Map.of("ids", List.of(task)))), ops));
        assertEquals(1, res.path("submitted").asInt());
        long ai = jdbc.queryForObject("select ai_task_id from listing_sheet where task_id = ?", Long.class, task);
        assertEquals(1, view().path("ai").path("status").asInt() > 0 ? 1 : 0);
        long spec = jdbc.queryForObject("select min(id) from product_specification where product_id = ?", Long.class, product);
        JsonNode s = view();
        String memory = field(s, "attr.memory_type").path("options").get(0).asText();
        String app = field(s, "attr.application").path("options").get(0).asText();
        AiTaskCallbackRequest req = new AiTaskCallbackRequest();
        req.setStatus("success");
        req.setOutput(Map.of("items", List.of(Map.of("taskId", task, "fields", List.of(
                Map.of("key", "memory_type", "options", List.of(memory), "specIds", List.of(spec)),
                Map.of("key", "application", "options", List.of(app), "specIds", List.of(999999999L)),
                Map.of("key", "type", "options", List.of("编出来的选项"), "specIds", List.of(spec)),
                Map.of("key", "interface", "options", List.of("RS-485"), "specIds", List.of(spec)))))));
        aiTaskService.handleCallback(ai, req);
        s = view();
        assertEquals(memory, field(s, "attr.memory_type").path("values").get(0).asText());
        assertTrue(field(s, "attr.memory_type").path("ai").asBoolean());
        assertEquals("confirm", field(s, "attr.memory_type").path("state").asText(), "AI 填的要逐项确认");
        assertEquals("other", field(s, "attr.application").path("fill").asText(), "依据不属于这个商品的丢弃，仍为 other");
        assertEquals("other", field(s, "attr.type").path("fill").asText(), "字典里没有的选项丢弃");
        assertTrue(field(s, "attr.interface").path("manual").asBoolean(), "人工填的不覆盖");
        // 依据的规格改了，建议不再采用
        jdbc.update("update product_specification set spec_value = '改了' where id = ?", spec);
        assertEquals("other", field(view(), "attr.memory_type").path("fill").asText());
    }

    /** 两个平台步骤顺序、标题上限不同；主图最多 6 张，超过 5 MB 的缩小；没有实测包装时不用本体尺寸代替 */
    @Test
    void platforms_steps_limits_images_package() throws Exception {
        assertEquals(List.of("基础信息", "图片与视频", "平台属性", "自定义属性", "规格", "价格与库存", "包装与物流", "详情与问答"), stepTitles(view()));
        String title = "LS-1 " + "x".repeat(130);
        assertTrue(field(ok(edit("title", List.of(title))), "title").path("message").asText().contains("最多 128 个"));
        ok(edit("title", null));

        jdbc.update("insert into product_logistics (tenant_id, product_id, net_weight_kg, length_mm, width_mm, height_mm) values (0, ?, 0.5, 130, 100, 75)", product);
        JsonNode pack = view().path("pack");
        assertTrue(view().path("estimate").asBoolean(), "只有本体重量尺寸，仍按品类默认值估算");
        assertFalse(pack.toString().contains("0.5"), pack.toString());

        jdbc.update("update media_item set deleted_at = now() where tenant_id = ?", A);
        for (int i = 0; i < 7; i++) {
            image("LS-1", "it-ls/main.png", 700);
        }
        noise("it-ls/big.png", 1600);
        JsonNode s = view();
        assertEquals(6, field(s, "images").path("values").size(), "主图最多 6 张");
        approve(fillMissing(s));
        ok(call(post(EXECUTE + "/" + task + "/claim"), worker));
        Map<String, Integer> zip = new LinkedHashMap<>();
        try (ZipInputStream in = new ZipInputStream(new ByteArrayInputStream(download(EXECUTE + "/" + task + "/images.zip", worker).body()))) {
            for (ZipEntry e = in.getNextEntry(); e != null; e = in.getNextEntry()) {
                zip.put(e.getName(), in.readAllBytes().length);
            }
        }
        assertEquals(8, zip.size(), "6 张主图，其余 2 张进图集：" + zip);
        assertTrue(zip.containsKey("detail-01.png"), zip.toString());
        assertEquals(1, zip.keySet().stream().filter(n -> n.endsWith(".jpg")).count(), "超限的那张转成了 JPG：" + zip);
        zip.forEach((name, size) -> assertTrue(size <= 5 * 1024 * 1024, name + " 仍超过 5 MB"));

        task = task(product, "mic");
        s = view();
        assertEquals(List.of("目录与基本信息", "图片与视频", "系统属性", "自定义属性", "价格与库存", "包裹与运费", "贸易条件", "详情与问答"), stepTitles(s));
        assertFalse(field(ok(edit("title", List.of(title))), "title").path("message").asText().contains("最多"), "中国制造网标题上限 160");
        assertTrue(field(ok(edit("title", List.of(title + "x".repeat(40)))), "title").path("message").asText().contains("最多 160 个"));
    }

    @Test
    void alibaba_categoryFirst_gallery() throws Exception {
        JsonNode s = view();
        assertEquals(List.of("category", "title", "group"), keys(s, "basic"));
        assertEquals("产品分类", field(s, "category").path("label").asText());
        assertEquals("empty", field(s, "gallery").path("state").asText(), "只有一张图，已作主图；图集为空不算缺项");
        assertEquals(List.of("selling_points", "gallery", "company"), keys(s, "detail").subList(0, 3));

        // 620 不够主图、够图集；500 都不够
        long mid = image("LS-1", "it-ls/main.png", 620);
        long small = image("LS-1", "it-ls/small.png", 500);
        s = view();
        assertEquals("detail-01.png", field(s, "gallery").path("values").get(0).asText());
        assertEquals("细节实拍", media(s, mid).path("album").asText());
        assertEquals("尺寸不够，至少 600×600", media(s, small).path("galleryProblem").asText());
        assertTrue(message(gallery(List.of(Map.of("media", "i" + small, "album", "场景图")))).contains("尺寸不够"));
        assertEquals("图片类型无效", message(gallery(List.of(Map.of("media", "i" + mid, "album", "x")))));
        assertEquals("图片有重复", message(gallery(List.of(Map.of("media", "i" + mid, "album", "场景图"), Map.of("media", "i" + mid, "album", "场景图")))));
        assertTrue(message(gallery(java.util.Collections.nCopies(31, Map.of("media", "i" + mid, "album", "场景图")))).contains("最多 30 张"));
        s = ok(gallery(List.of(Map.of("media", "i" + mid, "album", "场景图"))));
        assertTrue(field(s, "gallery").path("manual").asBoolean());
        s = ok(gallery(List.of()));
        assertTrue(field(s, "gallery").path("values").isEmpty(), "可以不要图集");
        s = ok(gallery(null));
        assertFalse(field(s, "gallery").path("manual").asBoolean(), "恢复自动");
        ok(gallery(List.of(Map.of("media", "i" + mid, "album", "场景图"))));

        approve(fillMissing(view()));
        ok(call(post(EXECUTE + "/" + task + "/claim"), worker));
        JsonNode e = ok(call(get(EXECUTE + "/" + task), worker));
        assertEquals(List.of("check", "basic", "media"), StreamSupport.stream(e.path("steps").spliterator(), false).map(x -> x.path("key").asText()).toList().subList(0, 3));
        JsonNode img = e.path("images").get(1);
        assertEquals("detail-01.png", img.path("name").asText());
        assertEquals("场景图", img.path("album").asText());
        assertNoInternal(e);
        assertEquals(List.of("01.png", "detail-01.png"), names(download(EXECUTE + "/" + task + "/images.zip", worker).body()));

        task = task(product, "mic");
        assertEquals("这个平台没有产品图集", message(gallery(List.of())));
        s = view();
        assertEquals(List.of("category", "title", "center_word", "keyword.1", "group", "model"), keys(s, "basic"));
        assertEquals("empty", field(s, "center_word").path("state").asText());
        s = ok(edit("title", List.of("LS-1 Industrial Controller for Machines")));
        assertEquals("Controller", field(s, "center_word").path("values").get(0).asText(), "跟着改过的标题走");
    }

    /** 审核过的旧发品单：类目在「平台属性」、图片在最后一步，仍照原内容显示 */
    @Test
    void oldSnapshot_stillShows() throws Exception {
        approve(fillMissing(view()));
        jdbc.update("update listing_sheet set snapshot = replace(snapshot, '\"key\":\"category\",\"step\":\"basic\"', '\"key\":\"category\",\"step\":\"attrs\"') where task_id = ?", task);
        JsonNode s = view();
        assertEquals("attrs", field(s, "category").path("step").asText());
        ok(call(get(EXECUTE + "/" + task), worker));
    }

    @Test
    void template_groups_intros() throws Exception {
        long hmi = jdbc.queryForObject("select id from product_category where category_code = 'hmi_panel' and tenant_id = 0", Long.class);
        Map<String, Object> t = template();
        t.put("groupTree", List.of(Map.of("id", "a", "name", "Industrial", "children", List.of(Map.of("id", "a1", "name", "PLC")))));
        t.put("groupIds", Map.of(plc, "a1"));
        t.put("intros", List.of(Map.of("id", "x", "name", "通用介绍", "text", "General", "fallback", true),
                Map.of("id", "y", "name", "控制器介绍", "text", "Controllers", "categoryIds", List.of(plc))));
        ok(save(t));
        JsonNode s = view();
        assertEquals("Industrial / PLC", field(s, "group").path("values").get(0).asText());
        assertEquals("Controllers", field(s, "company").path("values").get(0).asText());
        assertEquals("y", s.path("introId").asText());
        // 改选、手改正文、再改选
        s = ok(edit("company.intro", List.of("x")));
        assertEquals("General", field(s, "company").path("values").get(0).asText());
        s = ok(edit("company", List.of("Mine")));
        assertEquals("Mine", field(s, "company").path("values").get(0).asText());
        s = ok(edit("company.intro", List.of("y")));
        assertEquals("Controllers", field(s, "company").path("values").get(0).asText(), "换模板后正文跟着换");
        assertEquals("公司介绍不存在，请刷新后重新选择", message(edit("company.intro", List.of("zz"))));
        s = ok(edit("company.intro", null));
        assertEquals("y", s.path("introId").asText());

        // 使用中的分组不能删；其他校验
        t.put("groupTree", List.of(Map.of("id", "a", "name", "Industrial")));
        assertTrue(message(save(t)).startsWith("正在使用的分组不能删除"));
        t.put("groupTree", List.of(Map.of("id", "a1", "name", "A"), Map.of("id", "a2", "name", "a")));
        assertTrue(message(save(t)).startsWith("同一级已经有分组"));
        t.put("groupTree", List.of(Map.of("id", "a1", "name", "A")));
        t.put("intros", List.of(Map.of("id", "x", "name", "通用介绍", "text", "General")));
        assertEquals("要有一份默认的公司介绍", message(save(t)));
        t.put("intros", List.of(Map.of("id", "x", "name", "通用介绍", "text", "General", "fallback", true, "categoryIds", List.of(hmi)),
                Map.of("id", "y", "name", "二", "text", "B", "categoryIds", List.of(hmi))));
        assertTrue(message(save(t)).startsWith("一个品类只能对应一份公司介绍"));
        t.put("intros", List.of(Map.of("id", "x", "name", "通用介绍", "text", "x".repeat(2001), "fallback", true)));
        assertTrue(message(save(t)).contains("最长 2000 个字符"));

        // 旧模板：分组是手写文字，公司介绍只有一份
        jdbc.update("update listing_store_template set content = ? where tenant_id = ? and platform = 'alibaba'",
                write(Map.of("storeName", "Old", "groups", Map.of(plc, "Old group/Sub"), "companyIntro", "Old intro")), A);
        s = view();
        assertEquals("Old group / Sub", field(s, "group").path("values").get(0).asText());
        assertEquals("Old intro", field(s, "company").path("values").get(0).asText());
        JsonNode p = ok(call(get(SETTINGS), ops)).path("platforms").get(0).path("template");
        assertEquals("Old group", p.path("groupTree").get(0).path("name").asText());
        assertTrue(p.path("intros").get(0).path("fallback").asBoolean());
    }

    @Test
    void ai_mic_similarThenOther_certificationNotBorrowed() throws Exception {
        seedAiConfig(A);
        long near = product("LS-1B", plc);
        product("ZZ-9", jdbc.queryForObject("select id from product_category where category_code = 'hmi_panel' and tenant_id = 0", Long.class));
        long nearSpec = jdbc.queryForObject("select id from product_specification where product_id = ?", Long.class, near);
        long far = jdbc.queryForObject("select id from product_specification where product_id = (select id from product where mpn_raw = 'ZZ-9' and brand_id = ?)", Long.class, brand);
        task = task(product, "mic");
        view();
        ok(edit("attr.material", List.of(option("attr.material", 0))));
        assertEquals(1, ok(call(json(post(SHEETS + "ai"), write(Map.of("ids", List.of(task)))), ops)).path("submitted").asInt());
        String input = mockingDetails(orchestrator).getInvocations().stream().flatMap(x -> Arrays.stream(x.getArguments())).map(String::valueOf)
                .filter(x -> x.contains("similar")).findFirst().orElseThrow();
        assertTrue(input.contains("LS-1B") && !input.contains("ZZ-9"), "只送同品牌同品类的");
        callback(List.of(
                Map.of("key", "structure", "options", List.of(option("attr.structure", 0)), "specIds", List.of(nearSpec)),
                Map.of("key", "signal", "options", List.of(option("attr.signal", 0)), "specIds", List.of(far)),
                Map.of("key", "certification", "options", List.of(option("attr.certification", 0)), "specIds", List.of(nearSpec)),
                Map.of("key", "material", "options", List.of(option("attr.material", 1)), "specIds", List.of(nearSpec))));
        JsonNode s = view();
        JsonNode f = field(s, "attr.structure");
        assertEquals("similar", f.path("fill").asText());
        assertEquals("LS-1B 的资料", f.path("source").asText());
        assertEquals("confirm", f.path("state").asText());
        f = field(s, "attr.signal");
        assertEquals("other", f.path("fill").asText(), "依据不是送出去的产品，不采用，按没有资料处理");
        assertEquals("Other", f.path("values").get(0).asText());
        assertEquals("confirm", f.path("state").asText());
        assertEquals("other", field(s, "attr.certification").path("fill").asText(), "认证不参考类似产品，填 Other");
        assertTrue(field(s, "attr.material").path("manual").asBoolean(), "人工值不覆盖");
        assertEquals("Other", field(s, "attr.packaging").path("values").get(0).asText(), "文本属性也填 Other");
        assertEquals("Other", field(s, "attr.trademark").path("values").get(0).asText());
        assertEquals("ok", field(s, "attr.trademark").path("state").asText(), "没有授权的商标不用确认");
        // 执行人看不到来源
        Map<String, Object> t = template();
        t.put("payments", List.of("T/T"));
        ok(call(json(put(SETTINGS + "/templates/mic"), write(t)), ops));
        image("LS-1", "it-ls/main.png", 900);
        ok(edit("title", List.of("LS-1 Controller")));
        approve(fillMissing(view()));
        assertNoInternal(ok(call(get(EXECUTE + "/" + task), other)));
        ok(call(post(SHEETS + task + "/withdraw"), ops));

        // 资料补齐后再填，用自己的换掉参考值
        long mine = jdbc.queryForObject("select id from product_specification where product_id = ?", Long.class, product);
        ok(call(json(post(SHEETS + "ai"), write(Map.of("ids", List.of(task)))), ops));
        callback(List.of(Map.of("key", "structure", "options", List.of(option("attr.structure", 1)), "specIds", List.of(mine))));
        f = field(view(), "attr.structure");
        assertFalse(f.hasNonNull("fill"), f.toString());
        assertEquals("资料：其他说明 Flash 存储", f.path("source").asText());
    }

    /** 自己和类似产品都没有规格：不用 AI，打开发品单就是 other */
    @Test
    void ai_noSpecsAtAll() throws Exception {
        jdbc.update("delete from product_specification where product_id = ?", product);
        view();
        assertEquals("商品没有可以作依据的规格", message(call(json(post(SHEETS + "ai"), write(Map.of("ids", List.of(task)))), ops)));
        task = task(product, "mic");
        assertEquals("商品和类似产品都没有可以作依据的规格", message(call(json(post(SHEETS + "ai"), write(Map.of("ids", List.of(task)))), ops)));
        JsonNode s = view();
        assertEquals("other", field(s, "attr.task").path("fill").asText());
        assertEquals("other", field(s, "attr.certification").path("fill").asText());
    }

    /** 没有依据填 other；有资料但对不上、没有原产地的不填 */
    @Test
    void other_onlyWithoutData() throws Exception {
        JsonNode f = field(view(), "attr.operating_voltage");
        assertEquals("other", f.path("values").get(0).asText());
        assertEquals("没有资料", f.path("source").asText());
        assertEquals("confirm", f.path("state").asText());
        jdbc.update("update product_specification set spec_label = '工作电压', spec_value = '110 V / 220 V' where product_id = ?", product);
        f = field(view(), "attr.operating_voltage");
        assertTrue(f.path("values").isEmpty(), "资料有多个值，人工判断");
        assertEquals("missing", f.path("state").asText());
        jdbc.update("update product_customs set origin_country = '' where product_id = ?", product);
        assertEquals("missing", field(view(), "attr.origin").path("state").asText(), "原产地仍要补");
        assertEquals("50", field(ok(edit("stock", List.of("50"))), "stock").path("values").get(0).asText());
        assertEquals("50", field(view(), "stock").path("values").get(0).asText(), "改过的库存不覆盖");
    }

    /** 一级品类兜底：类目、包装、分组、公司介绍都先看自己的，再看上级 */
    @Test
    void parentCategory_fallback() throws Exception {
        long parent = jdbc.queryForObject("select parent_id from product_category where id = ?", Long.class, plc);
        long sibling = jdbc.queryForObject("select min(id) from product_category where parent_id = ? and id <> ? and tenant_id = 0 and deleted_at is null", Long.class, parent, plc);
        JsonNode s = view();
        long own = s.path("categoryId").asLong();
        long up = StreamSupport.stream(s.path("categories").spliterator(), false).map(c -> c.path("id").asLong()).filter(id -> id != own).findFirst().orElseThrow();
        jdbc.update("update product set category_id = ? where id = ?", sibling, product);
        assertEquals("none", view().path("mode").asText());
        ok(call(json(put(SETTINGS + "/mappings"), write(Map.of("platform", "alibaba", "erpCategoryId", parent, "categoryId", up))), ops));
        ok(call(json(put(SETTINGS + "/packages/" + parent), "{\"weightKg\":3,\"lengthCm\":20,\"widthCm\":15,\"heightCm\":10}"), ops));
        Map<String, Object> t = template();
        t.put("groups", Map.of(plc, "PLC", parent, "Control"));
        t.put("intros", List.of(Map.of("id", "x", "name", "通用介绍", "text", "General", "fallback", true),
                Map.of("id", "y", "name", "控制器介绍", "text", "Controllers", "categoryIds", List.of(parent))));
        ok(save(t));
        for (long category : new long[] {sibling, parent}) {
            jdbc.update("update product set category_id = ? where id = ?", category, product);
            s = view();
            assertEquals(up, s.path("categoryId").asLong());
            assertEquals("3", s.path("pack").path("weightKg").asText());
            assertEquals("Control", field(s, "group").path("values").get(0).asText());
            assertEquals("Controllers", field(s, "company").path("values").get(0).asText());
            assertEquals(1, sheetRows("ready"));
        }
        // 自己设置过的不看上级；自己的类目待补时也不越过
        jdbc.update("update product set category_id = ? where id = ?", plc, product);
        s = view();
        assertEquals(own, s.path("categoryId").asLong());
        assertEquals("1.2", s.path("pack").path("weightKg").asText());
        assertEquals("PLC", field(s, "group").path("values").get(0).asText());
        jdbc.update("update listing_platform_category set status = 0 where id = ?", own);
        assertEquals("pending", view().path("mode").asText());
        assertEquals(0, sheetRows("ready"));
        jdbc.update("update listing_platform_category set status = 1 where id = ?", own);

        // 设置页：二级紧跟在一级后面；缺默认包装的二级有上级的可用，不算缺
        JsonNode set = ok(call(get(SETTINGS), ops));
        List<Long> ids = StreamSupport.stream(set.path("platforms").get(0).path("mappings").spliterator(), false).map(m -> m.path("erpCategoryId").asLong()).toList();
        assertEquals(ids.indexOf(parent) + 1, ids.indexOf(plc));
        jdbc.update("update listing_package_default set deleted_at = now() where tenant_id = ? and erp_category_id = ?", A, plc);
        assertFalse(ok(call(get(SETTINGS), ops)).path("gaps").toString().contains("\"tab\":\"package\",\"platform\":null,\"erpCategoryId\":" + plc + "}"));
        assertEquals("请选择品类", message(call(json(put(SETTINGS + "/mappings"), write(Map.of("platform", "alibaba", "erpCategoryId", 999999999L))), ops)));
    }

    /** 兼职第 9 步的套模板步骤；公司描述手改过、旧快照没有模板名时用通用说法 */
    @Test
    void execute_guide() throws Exception {
        approve(fillMissing(view()));
        JsonNode e = ok(call(get(EXECUTE + "/" + task), worker));
        JsonNode g = guide(e, "company");
        assertEquals(5, g.path("steps").size());
        assertEquals("公司介绍：模板选「通用介绍」，点「确认」", g.path("steps").get(4).asText());
        assertNoInternal(e);
        ok(call(post(SHEETS + task + "/withdraw"), ops));
        ok(edit("company", List.of("Mine")));
        approve(view());
        g = guide(ok(call(get(EXECUTE + "/" + task), worker)), "company");
        assertEquals("公司介绍：模板选和公司描述对应的那份，点「确认」", g.path("steps").get(4).asText());

        task = task(product, "mic");
        Map<String, Object> t = template();
        t.put("payments", List.of("T/T"));
        ok(call(json(put(SETTINGS + "/templates/mic"), write(t)), ops));
        image("LS-1", "it-ls/main.png", 900);
        ok(edit("title", List.of("LS-1 Controller")));
        approve(fillMissing(view()));
        g = guide(ok(call(get(EXECUTE + "/" + task), worker)), "detail");
        assertEquals(3, g.path("steps").size(), "没有详情正文也显示步骤");
    }

    private static JsonNode guide(JsonNode e, String key) {
        for (JsonNode step : e.path("steps")) {
            for (JsonNode f : step.path("fields")) {
                if (f.path("key").asText().equals(key)) {
                    return f.path("guide");
                }
            }
        }
        throw new AssertionError("没有字段 " + key);
    }

    private String option(String key, int i) throws Exception {
        return field(view(), key).path("options").get(i).asText();
    }

    private void callback(List<Map<String, Object>> fields) {
        AiTaskCallbackRequest req = new AiTaskCallbackRequest();
        req.setStatus("success");
        req.setOutput(Map.of("items", List.of(Map.of("taskId", task, "fields", fields))));
        aiTaskService.handleCallback(jdbc.queryForObject("select ai_task_id from listing_sheet where task_id = ?", Long.class, task), req);
    }

    private JsonNode gallery(List<Map<String, String>> items) throws Exception {
        Map<String, Object> body = new HashMap<>();
        body.put("items", items);
        return call(json(put(SHEETS + task + "/gallery"), write(body)), ops);
    }

    private static List<String> keys(JsonNode s, String step) {
        return StreamSupport.stream(s.path("fields").spliterator(), false).filter(f -> f.path("step").asText().equals(step)).map(f -> f.path("key").asText()).toList();
    }

    private static JsonNode media(JsonNode s, long id) {
        return StreamSupport.stream(s.path("media").spliterator(), false).filter(m -> m.path("key").asText().equals("i" + id)).findFirst().orElseThrow();
    }

    private JsonNode save(Map<String, Object> t) throws Exception {
        return call(json(put(SETTINGS + "/templates/alibaba"), write(t)), ops);
    }

    private static List<String> stepTitles(JsonNode s) {
        return StreamSupport.stream(s.path("steps").spliterator(), false).map(x -> x.path("title").asText()).toList();
    }

    /** 噪点图压不小，用来造超过 5 MB 的图片 */
    private void noise(String key, int size) throws Exception {
        long id = image("LS-1", key, 700);
        BufferedImage img = new BufferedImage(size, size, BufferedImage.TYPE_INT_RGB);
        Random random = new Random(1);
        for (int x = 0; x < size; x++) {
            for (int y = 0; y < size; y++) {
                img.setRGB(x, y, random.nextInt(0xFFFFFF));
            }
        }
        Path tmp = Files.createTempFile("it-ls", ".png");
        ImageIO.write(img, "png", tmp.toFile());
        assertTrue(Files.size(tmp) > 5 * 1024 * 1024);
        files.storages().local().put(false, key, tmp, "image/png");
        Files.deleteIfExists(tmp);
        assertTrue(id > 0);
    }

    // ================================================================ 工具

    private JsonNode view() throws Exception {
        return ok(call(get(SHEETS + task), ops));
    }

    private JsonNode edit(String key, List<String> values) throws Exception {
        Map<String, Object> body = new HashMap<>();
        body.put("key", key);
        body.put("values", values);
        return call(json(put(SHEETS + task + "/field"), write(body)), ops);
    }

    private JsonNode submit(String action, Map<String, Object> body) throws Exception {
        return call(json(post(EXECUTE + "/" + task + "/" + action), write(body)), worker);
    }

    private static String message(JsonNode res) {
        return fail(res).path("message").asText();
    }

    private List<JsonNode> batch(List<Long> ids) throws Exception {
        List<JsonNode> out = new ArrayList<>();
        ok(call(json(post(SHEETS + "batch-review"), write(Map.of("ids", ids))), ops)).forEach(out::add);
        return out;
    }

    /** 缺的单选、多选取第一个选项，文本填 X */
    private JsonNode fillMissing(JsonNode s) throws Exception {
        JsonNode now = s;
        for (JsonNode f : s.path("fields")) {
            if ("missing".equals(f.path("state").asText())) {
                String v = f.path("options").isArray() && !f.path("options").isEmpty() ? f.path("options").get(0).asText() : "10";
                now = ok(edit(f.path("key").asText(), List.of(v)));
            }
        }
        return now;
    }

    private static String missing(JsonNode s) {
        List<String> out = new ArrayList<>();
        s.path("fields").forEach(f -> {
            if (List.of("missing", "error").contains(f.path("state").asText())) {
                out.add(f.path("key").asText() + ":" + f.path("message").asText());
            }
        });
        return out.toString();
    }

    private JsonNode approve(JsonNode s) throws Exception {
        Map<String, String> confirms = new LinkedHashMap<>();
        s.path("fields").forEach(f -> {
            if ("confirm".equals(f.path("state").asText())) {
                confirms.put(f.path("key").asText(), f.path("signature").asText());
            }
        });
        return ok(call(json(post(SHEETS + task + "/review"), write(Map.of("confirms", confirms))), ops));
    }

    private static JsonNode field(JsonNode s, String key) {
        return StreamSupport.stream(s.path("fields").spliterator(), false).filter(f -> f.path("key").asText().equals(key)).findFirst()
                .orElse(com.fasterxml.jackson.databind.node.MissingNode.getInstance());
    }

    private JsonNode rows(String tab, String token) throws Exception {
        return ok(call(get(EXECUTE).param("tab", tab), token)).path("records");
    }

    /** 兼职拿到的内容里不能有成本、毛利率、来源和确认说明 */
    private static void assertNoInternal(JsonNode e) {
        String text = e.toString();
        for (String word : List.of("cost", "margin", "source", "message", "signature", "reference", "参考价", "估算", "毛利")) {
            assertFalse(text.contains(word), "执行页不应包含 " + word);
        }
    }

    private Long claimedBy() {
        return jdbc.queryForObject("select claimed_by from listing_sheet where task_id = ?", Long.class, task);
    }

    private int status(long id) {
        return jdbc.queryForObject("select status from listing_task where id = ?", Integer.class, id);
    }

    private HttpResponse<byte[]> download(String path, String token) throws Exception {
        return HttpClient.newHttpClient().send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                .header("Authorization", "Bearer " + token).GET().build(), HttpResponse.BodyHandlers.ofByteArray());
    }

    private static List<String> names(byte[] zip) throws Exception {
        List<String> out = new ArrayList<>();
        try (ZipInputStream in = new ZipInputStream(new ByteArrayInputStream(zip))) {
            for (ZipEntry e = in.getNextEntry(); e != null; e = in.getNextEntry()) {
                out.add(e.getName());
            }
        }
        return out;
    }

    private void settings() throws Exception {
        JsonNode s = ok(call(get(SETTINGS), ops));
        assertEquals(2, s.path("platforms").size());
        assertFalse(s.path("gaps").isEmpty(), "伺服缺属性表、模板没填都列出来");
        ok(save(template()));
        ok(call(json(put(SETTINGS + "/packages/" + plc), "{\"weightKg\":1.2,\"lengthCm\":20,\"widthCm\":15,\"heightCm\":10}"), ops));
    }

    private Map<String, Object> template() {
        Map<String, Object> t = new LinkedHashMap<>();
        t.put("storeName", "IT Store");
        t.put("unit", "Piece/Pieces");
        t.put("saleMode", "按件卖");
        t.put("freightTemplate", "IT freight");
        t.put("shipFrom", "China");
        t.put("samples", "否");
        t.put("companyIntro", "IT company");
        t.put("leads", List.of(Map.of("maxQty", 10, "days", 3)));
        t.put("tiers", List.of(Map.of("minQty", 1, "discount", 0), Map.of("minQty", 10, "discount", 5)));
        t.put("itemCondition", 1);
        t.put("groups", Map.of(plc, "PLC"));
        return t;
    }

    private long product(String mpn, long category) {
        jdbc.update("insert into product (tenant_id, brand_id, category_id, mpn_raw, mpn_normalized, product_name) values (0, ?, ?, ?, ?, ?)",
                brand, category, mpn, mpn.replace("-", "").toLowerCase(), BRAND + " " + mpn);
        long id = jdbc.queryForObject("select id from product where brand_id = ? and mpn_raw = ?", Long.class, brand, mpn);
        jdbc.update("insert into product_specification (tenant_id, product_id, lang, spec_key, spec_label, spec_value) values (0, ?, 'zh', 'x', '其他说明', 'Flash 存储')", id);
        jdbc.update("insert into product_customs (tenant_id, product_id, origin_country) values (0, ?, 'JP')", id);
        jdbc.update("insert into product_reference_price (tenant_id, product_id, price_original, currency_code, price_source) values (0, ?, 100, 'USD', 'IT')", id);
        jdbc.update("insert ignore into exchange_rate (tenant_id, currency_code, rate) values (?, 'USD', 7.000000)", A);
        return id;
    }

    private long task(long productId, String platform) {
        jdbc.update("insert into listing_task (tenant_id, product_id, platform, asset_key, status) values (?, ?, ?, ?, 1)", A, productId, platform, (BRAND + " LS-1").toLowerCase());
        return jdbc.queryForObject("select id from listing_task where tenant_id = ? and product_id = ? and platform = ?", Long.class, A, productId, platform);
    }

    private void content(long productId) throws Exception {
        String md = "---\ntype: marketing\nplatform: alibaba\nbrand: " + BRAND + "\nmodel: LS-1\nlang: en\n---\n\n## 标题\nLS-1 Controller Genuine\n\n## 卖点\n- **Genuine** part\n";
        assertEquals(1, ok(call(json(post(CONTENT + "/marketing/confirm"), write(Map.of("files", List.of(Map.of("fileName", "x.md", "content", md))))), ops))
                .path("succeeded").asInt());
    }

    private long image(String model, String key, int size) throws Exception {
        Path tmp = Files.createTempFile("it-ls", ".png");
        ImageIO.write(new BufferedImage(size, size, BufferedImage.TYPE_INT_RGB), "png", tmp.toFile());
        long bytes = Files.size(tmp);
        files.storages().local().put(false, key, tmp, "image/png");
        Files.deleteIfExists(tmp);
        jdbc.update("insert into biz_attachment (tenant_id, owner_type, owner_id, kind, storage, file_key, url, file_name, file_size, content_type, uploaded_by) "
                + "values (?, 'SHOOT', 1, 1, 'LOCAL', ?, '', ?, ?, 'image/png', 0)", A, key, key.substring(key.indexOf('/') + 1), bytes);
        long att = jdbc.queryForObject("select max(id) from biz_attachment where tenant_id = ?", Long.class, A);
        jdbc.update("insert into media_item (tenant_id, asset_key, brand, model, category, kind, source_table, source_id, can_send, for_listing) "
                + "values (?, ?, ?, ?, 9, 1, 'biz_attachment', ?, 1, 1)", A, (BRAND + " " + model).toLowerCase(), BRAND, model, att);
        return jdbc.queryForObject("select max(id) from media_item where tenant_id = ?", Long.class, A);
    }
}
