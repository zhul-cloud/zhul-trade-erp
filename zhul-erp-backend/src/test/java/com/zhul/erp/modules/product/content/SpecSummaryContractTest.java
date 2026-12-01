package com.zhul.erp.modules.product.content;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.modules.aitask.dto.AiTaskCallbackRequest;
import com.zhul.erp.modules.aitask.service.AiOrchestratorClient;
import com.zhul.erp.modules.aitask.service.AiTaskService;
import com.zhul.erp.modules.inquiry.InquiryContractSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.mock.mockito.MockBean;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * openspec spec-summary-ai：独立站一句话规格的手工保存、AI 补写与确认写入、导入时提醒缺少 Spec Summary。
 */
class SpecSummaryContractTest extends InquiryContractSupport {

    private static final String TASKS = "/api/v1/product/content-tasks";
    private static final String PRODUCTS = "/api/v1/product/products";
    private static final String BRAND = "ITSpecSum";
    private static final int MENU_OPS_PRODUCTS = 100102;

    @MockBean private AiOrchestratorClient orchestrator;
    @Autowired private AiTaskService aiTaskService;

    private String admin;
    private long product;
    private long product2;

    @BeforeEach
    void seed() throws Exception {
        cleanup();
        jdbc.update("insert into product_brand (tenant_id, brand_name, status) values (0, ?, 1)", BRAND);
        long brand = jdbc.queryForObject("select id from product_brand where brand_name = ?", Long.class, BRAND);
        jdbc.update("insert into product_category (tenant_id, category_code, category_name, category_name_zh, status) "
                + "values (0, 'itc-ss-servo', 'Servo', '伺服电机', 1)");
        long category = jdbc.queryForObject("select id from product_category where category_code = 'itc-ss-servo'", Long.class);
        loginAsAdmin("it_ss_admin");
        admin = token("it_ss_admin");
        product = ok(call(json(post(PRODUCTS), write(Map.of("brandId", brand, "categoryId", category,
                "mpnRaw", "SS-1FK7062"))), admin)).path("id").asLong();
        product2 = ok(call(json(post(PRODUCTS), write(Map.of("brandId", brand, "categoryId", category,
                "mpnRaw", "SS-6SL3210"))), admin)).path("id").asLong();
        jdbc.update("update product set spec_summary = '伺服电机，待核实' where id = ?", product);
        when(orchestrator.submit(any(), anyLong(), any(), any())).thenAnswer(inv -> new CompletableFuture<>());
    }

    @AfterEach
    void cleanup() {
        String products = "(select id from product where brand_id in (select id from product_brand where brand_name = '" + BRAND + "'))";
        for (String t : new String[] {"product_content_import", "product_content_task", "product_fact_task", "product_seo",
                "product_seo_faq", "product_locale", "product_specification"}) {
            jdbc.update("delete from " + t + " where product_id in " + products);
        }
        jdbc.update("delete from product where brand_id in (select id from product_brand where brand_name = ?)", BRAND);
        jdbc.update("delete from product_brand where brand_name = ?", BRAND);
        jdbc.update("delete from product_category where category_code = 'itc-ss-servo'");
        jdbc.update("delete from ai_task where skill_id = 'spec-summary'");
        jdbc.update("delete from sys_config where config_key = 'product.content.platforms' and tenant_id <> 0");
        jdbc.update("update sys_config set config_value = 'alibaba,mic,site,social' where tenant_id = 0 "
                + "and config_key = 'product.content.platforms'");
        removeAiConfig(0);
    }

    private JsonNode save(String lang, String text, String token) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("lang", lang);
        body.put("text", text);
        return call(json(put(TASKS + "/products/" + product + "/spec-summary"), write(body)), token);
    }

    private String locale(long productId, String lang) {
        List<String> v = jdbc.queryForList("select spec_summary from product_locale where product_id = ? and lang = ?",
                String.class, productId, lang);
        return v.isEmpty() ? null : v.get(0);
    }

    private static JsonNode fail(JsonNode res) {
        assertTrue(res.path("code").asInt() != 0, "应当失败：" + res);
        return res;
    }

    @Test
    void manualSave_validates_deletes_andKeepsChineseSummary() throws Exception {
        ok(save("en", "  Siemens 1FK7 servo motor,\n rated values per nameplate ", admin));
        assertEquals("Siemens 1FK7 servo motor, rated values per nameplate", locale(product, "en"), "去掉换行和多余空白");
        JsonNode c = ok(call(get(TASKS + "/products/" + product), admin));
        assertEquals("Siemens 1FK7 servo motor, rated values per nameplate", c.path("langs").path("en").path("specSummary").asText());
        assertTrue(c.path("langs").path("en").hasNonNull("specSummaryAt"));
        assertFalse(c.path("langs").path("ru").hasNonNull("specSummary"));

        assertEquals("一句话规格不能含中文", fail(save("en", "伺服电机 servo motor", admin)).path("message").asText());
        assertTrue(fail(save("ru", "x".repeat(301), admin)).path("message").asText().contains("300"));
        assertEquals("Siemens 1FK7 servo motor, rated values per nameplate", locale(product, "en"), "被拒时原内容不变");
        assertTrue(fail(save("zh", "abc", admin)).path("message").asText().contains("英文或俄文"));

        ok(save("en", "  ", admin));
        assertEquals("", locale(product, "en"), "空文本删除这一句（列不允许 NULL，存空字符串）");
        assertEquals("伺服电机，待核实", jdbc.queryForObject("select spec_summary from product where id = ?", String.class, product),
                "中文摘要不受影响");

        // 只有商品运营菜单、没有「营销内容维护」不能改
        loginWithResources("it_ss_viewer", MENU_OPS_PRODUCTS);
        String viewer = token("it_ss_viewer");
        fail(save("en", "Servo motor", viewer));
        assertEquals("", locale(product, "en"));
    }

    @Test
    void importPreview_remindsMissingSpecSummary_onlyWhenProductHasNone() throws Exception {
        ok(call(json(put(TASKS + "/platforms"), write(Map.of("platforms", List.of("site")))), admin));
        String site = "---\nschema: 2\ntype: marketing\nbrand: " + BRAND + "\nmodel: SS-1FK7062\nlang: en\n---\n\n# X\n\n"
                + "## 独立站\n\n### SEO 字段\n\n| Field | English copy |\n| --- | --- |\n| SEO Title | Servo motor |\n\n"
                + "### 首屏定义块\n\nA servo motor.\n";
        JsonNode item = ok(call(json(post(TASKS + "/marketing/preview"),
                write(Map.of("files", List.of(Map.of("fileName", "m.md", "content", site))))), admin)).get(0);
        assertTrue(item.path("notes").toString().contains("没有写 Spec Summary，这个商品还没有英文一句话规格"), item.toString());
        assertTrue(item.path("confirmable").asBoolean(), "提醒不影响确认");

        ok(save("en", "Servo motor", admin));
        item = ok(call(json(post(TASKS + "/marketing/preview"),
                write(Map.of("files", List.of(Map.of("fileName", "m.md", "content", site))))), admin)).get(0);
        assertFalse(item.path("notes").toString().contains("Spec Summary"), "已有一句话规格不提醒");
    }

    @Test
    void ai_submitResultConfirm_partialRows_ownership_expiry() throws Exception {
        seedAiConfig(0);
        List<Long> tooMany = new ArrayList<>();
        for (long i = 1; i <= 21; i++) {
            tooMany.add(i);
        }
        fail(call(json(post(TASKS + "/spec-summary/ai"), write(Map.of("productIds", tooMany))), admin));
        fail(call(json(post(TASKS + "/spec-summary/ai"), write(Map.of("productIds", List.of(-1L)))), admin));

        long taskId = ok(call(json(post(TASKS + "/spec-summary/ai"), write(Map.of("productIds", List.of(product, product2)))), admin))
                .path("taskId").asLong();
        ArgumentCaptor<String> input = ArgumentCaptor.forClass(String.class);
        verify(orchestrator, timeout(5000)).submit(eq("spec-summary"), eq(taskId), input.capture(), any());
        assertTrue(input.getValue().contains("SS-1FK7062") && input.getValue().contains("伺服电机，待核实"), input.getValue());

        AiTaskCallbackRequest req = new AiTaskCallbackRequest();
        req.setStatus("success");
        req.setOutput(Map.of("items", List.of(
                Map.of("productId", product, "en", "Servo motor SS-1FK7062, ratings per nameplate",
                        "ru", "Серводвигатель SS-1FK7062", "basis", "资料没有参数"),
                Map.of("productId", product2, "en", "伺服 inverter", "ru", "", "basis", ""))));
        aiTaskService.handleCallback(taskId, req);

        JsonNode result = ok(call(get(TASKS + "/spec-summary/ai/" + taskId), admin));
        assertEquals(3, result.path("status").asInt());
        assertFalse(result.path("expired").asBoolean());
        assertEquals(2, result.path("items").size());
        assertEquals("SS-1FK7062", result.path("items").get(0).path("model").asText());
        assertEquals(BRAND, result.path("items").get(0).path("brand").asText());
        assertEquals("", result.path("items").get(1).path("en").asText(), "含中文的句子不可用");
        assertEquals(null, locale(product, "en"), "AI 结果确认前不写入");

        // 部分行被拒，其余照写；只写英文也可以
        JsonNode done = ok(call(json(post(TASKS + "/spec-summary/ai/" + taskId + "/confirm"), write(Map.of("items", List.of(
                Map.of("productId", product, "en", "Servo motor SS-1FK7062", "ru", "Серводвигатель SS-1FK7062"),
                Map.of("productId", product2, "en", "交流 inverter", "ru", ""))))), admin));
        assertEquals(1, done.path("written").asInt());
        assertTrue(done.path("rows").get(0).path("ok").asBoolean());
        assertEquals("一句话规格不能含中文", done.path("rows").get(1).path("message").asText());
        assertEquals("Servo motor SS-1FK7062", locale(product, "en"));
        assertEquals("Серводвигатель SS-1FK7062", locale(product, "ru"));
        assertEquals(null, locale(product2, "en"));
        done = ok(call(json(post(TASKS + "/spec-summary/ai/" + taskId + "/confirm"), write(Map.of("items", List.of(
                Map.of("productId", product2, "en", "SINAMICS inverter", "ru", ""))))), admin));
        assertEquals(1, done.path("written").asInt());
        assertEquals("SINAMICS inverter", locale(product2, "en"));
        assertEquals(null, locale(product2, "ru"), "只写英文");

        // 不在这次补写范围内的商品不写
        done = ok(call(json(post(TASKS + "/spec-summary/ai/" + taskId + "/confirm"), write(Map.of("items", List.of(
                Map.of("productId", 999999999L, "en", "X"))))), admin));
        assertEquals(0, done.path("written").asInt());

        // 超过 24 小时不能确认
        jdbc.update("update ai_task set completed_at = date_sub(now(), interval 25 hour) where id = ?", taskId);
        assertTrue(ok(call(get(TASKS + "/spec-summary/ai/" + taskId), admin)).path("expired").asBoolean());
        assertTrue(fail(call(json(post(TASKS + "/spec-summary/ai/" + taskId + "/confirm"), write(Map.of("items", List.of(
                Map.of("productId", product, "en", "X"))))), admin)).path("message").asText().contains("重新补写"));

        // 只能看自己提交的任务
        jdbc.update("update ai_task set requested_by = 1 where id = ?", taskId);
        assertEquals("AI_TASK_NOT_FOUND", fail(call(get(TASKS + "/spec-summary/ai/" + taskId), admin))
                .path("data").path("errorCode").asText());
    }
}
