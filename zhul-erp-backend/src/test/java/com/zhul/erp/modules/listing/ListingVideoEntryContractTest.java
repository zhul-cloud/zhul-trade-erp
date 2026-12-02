package com.zhul.erp.modules.listing;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.modules.listing.service.ListingTaskBackfill;
import com.zhul.erp.modules.product.content.support.MarketingChangedEvent;
import com.zhul.erp.support.TenantContractSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * openspec listing-video-entry：视频审核通过进入发品任务（资料待补）、补齐后转待发布、不重复、
 * 取消与恢复、候选建档与并入、启动补齐、列表的发品方式与资料待补、资料待补不能发布
 */
class ListingVideoEntryContractTest extends TenantContractSupport {

    private static final int A = 99791;
    private static final String API = "/api/v1/listing-tasks";
    private static final String TASKS = "/api/v1/product/content-tasks";
    private static final String VIDEO = "/api/v1/video-tasks";
    private static final String BRAND = "IVEBrand";

    @Autowired
    private ApplicationEventPublisher events;
    @Autowired
    private ListingTaskBackfill backfill;

    private long brand;
    private String a;

    @BeforeEach
    void seed() throws Exception {
        cleanup();
        jdbc.update("insert into product_brand (tenant_id, brand_name, status) values (0, ?, 1)", BRAND);
        brand = jdbc.queryForObject("select id from product_brand where brand_name = ?", Long.class, BRAND);
        loginAsAdmin("it_video_entry");
        a = token("it_video_entry", A);
        ok(call(json(put(TASKS + "/platforms"), write(Map.of("platforms", List.of("alibaba", "site")))), a));
    }

    @AfterEach
    void cleanup() {
        String products = "(select id from product where brand_id in (select id from product_brand where brand_name = '" + BRAND + "'))";
        for (String t : new String[] {"listing_task", "product_content_import", "product_content_task", "product_fact_task",
                "product_platform_content", "product_platform_keyword", "product_marketing_skip", "product_keyword",
                "product_keyword_use", "product_seo", "product_seo_faq", "product_locale"}) {
            jdbc.update("delete from " + t + " where product_id in " + products);
        }
        jdbc.update("delete from product_video_output where tenant_id = ?", A);
        jdbc.update("delete from product_video_log where tenant_id = ?", A);
        jdbc.update("delete from product_video_task where tenant_id = ?", A);
        jdbc.update("delete from media_item where tenant_id = ?", A);
        jdbc.update("update product set merged_into_id = null where brand_id in (select id from product_brand where brand_name = ?)", BRAND);
        jdbc.update("delete from product where brand_id in (select id from product_brand where brand_name = ?)", BRAND);
        jdbc.update("delete from product_brand where brand_name = ?", BRAND);
        jdbc.update("delete from sys_config where config_key = 'product.content.platforms' and tenant_id = ?", A);
    }

    @Test
    void videoApproved_entersAllPlatforms_needContent_thenPending() throws Exception {
        long p = product("V-1", 2);
        approve(video(p, "V-1"));
        assertEquals(Map.of("alibaba", 6, "site", 6), tasks(p), "资料待核、没有内容：各启用平台资料待补");

        // 资料待补的任务列出缺少的项，不能发布
        long site = id(p, "site");
        JsonNode d = ok(call(get(API + "/" + site), a));
        assertEquals(List.of("资料待核", "英文营销内容未写入", "俄文营销内容未写入"), texts(d.path("missing")));
        assertEquals("资料待补，补齐后才能发布",
                fail(call(json(post(API + "/" + site + "/publish"), write(Map.of("listingUrl", "https://a.example/x"))), a))
                        .path("message").asText());

        // 列表：状态资料待补，实拍发品；发品方式筛选
        JsonNode page = ok(call(json(post(API + "/page"), "{\"tab\":\"need\"}"), a));
        assertEquals(1, page.path("total").asInt(), page.toString());
        assertEquals("need", page.path("records").get(0).path("status").asText());
        assertEquals("资料待补", page.path("records").get(0).path("statusName").asText());
        assertTrue(page.path("records").get(0).path("video").asBoolean());
        assertEquals(1, ok(call(json(post(API + "/page"), "{\"tab\":\"all\",\"mode\":\"video\"}"), a)).path("total").asInt());
        assertEquals(0, ok(call(json(post(API + "/page"), "{\"tab\":\"all\",\"mode\":\"model\"}"), a)).path("total").asInt());
        assertEquals(1, ok(call(json(post(API + "/counts"), "{}"), a)).path("need").asInt());
        assertEquals("发品方式无效", fail(call(json(post(API + "/page"), "{\"mode\":\"x\"}"), a)).path("message").asText());

        // 写完阿里国际站还不够：资料待核；核对后阿里国际站转待发布，独立站仍资料待补
        confirm(md("alibaba", "V-1", "en", "## 标题\nIVEBrand V-1 Drive\n"));
        assertEquals(6, tasks(p).get("alibaba"));
        ok(call(json(post(TASKS + "/products/" + p + "/verify-facts"), "{}"), a));
        assertEquals(Map.of("alibaba", 1, "site", 6), tasks(p));
        assertEquals(List.of("英文营销内容未写入", "俄文营销内容未写入"), texts(ok(call(get(API + "/" + site), a)).path("missing")));
        assertEquals("pending", ok(call(get(API + "/products/" + p), a)).path("status").asText(), "有待发布的平台时商品为待发布");

        // 标不发布：资料待补的也取消，撤销后回到资料待补
        ok(call(put(TASKS + "/products/" + p + "/skips/site"), a));
        assertEquals(3, tasks(p).get("site"));
        ok(call(delete(TASKS + "/products/" + p + "/skips/site"), a));
        assertEquals(6, tasks(p).get("site"));

        // 英文、俄文都写完后转待发布
        confirm(md("site", "V-1", "en", "## SEO 标题\nV-1 Drive\n"));
        assertEquals(6, tasks(p).get("site"));
        confirm(md("site", "V-1", "ru", "## SEO 标题\nПривод V-1\n"));
        assertEquals(Map.of("alibaba", 1, "site", 1), tasks(p));
    }

    @Test
    void existingTasks_notDuplicated_reapproveNoNewTask() throws Exception {
        long p = product("V-2", 2);
        ok(call(json(post(TASKS + "/products/" + p + "/verify-facts"), "{}"), a));
        confirm(md("alibaba", "V-2", "en", "## 标题\nIVEBrand V-2 Drive\n"));
        jdbc.update("update listing_task set status = 2 where tenant_id = ? and product_id = ?", A, p);

        long v = video(p, "V-2");
        approve(v);
        assertEquals(Map.of("alibaba", 2, "site", 6), tasks(p), "已发布的不变，其他启用平台生成资料待补");

        // 重新生成后再次通过：不新建
        jdbc.update("update product_video_task set status = 4, current_version = 2 where id = ?", v);
        jdbc.update("insert into product_video_output (tenant_id, task_id, version, aspect, status) values (?, ?, 2, '16:9', 1)", A, v);
        approve(v);
        assertEquals(2, jdbc.queryForObject("select count(*) from listing_task where tenant_id = ? and product_id = ?", Integer.class, A, p));
    }

    @Test
    void candidate_entersAfterArchive_mergedCountsForMain() throws Exception {
        // 候选上的视频通过：不生成；建档后生成
        long c = product("V-3", 1);
        approve(video(c, "V-3"));
        assertEquals(Map.of(), tasks(c));
        jdbc.update("update product set archive_status = 2 where id = ?", c);
        events.publishEvent(new MarketingChangedEvent(null, List.of(c)));
        assertEquals(Map.of("alibaba", 6, "site", 6), tasks(c));

        // 候选并入已建档的商品：按主商品生成，不为候选生成
        long main = product("V-4", 2);
        long c2 = product("V-4X", 1);
        approve(video(c2, "V-4X"));
        jdbc.update("update product set archive_status = 3, merged_into_id = ? where id = ?", main, c2);
        events.publishEvent(new MarketingChangedEvent(null, List.of(main)));
        assertEquals(Map.of("alibaba", 6, "site", 6), tasks(main));
        assertEquals(Map.of(), tasks(c2));
        assertTrue(ok(call(get(API + "/products/" + main), a)).path("video").asBoolean(), "并入的候选有通过视频，主商品算实拍发品");
    }

    @Test
    void backfill_createsTasksForApprovedVideos_once() throws Exception {
        long p = product("V-5", 2);
        long v = video(p, "V-5");
        // 上线前就通过的视频：直接改数据，不经过审核接口
        jdbc.update("update product_video_task set status = 5 where id = ?", v);
        jdbc.update("update product_video_output set status = 2 where task_id = ?", v);
        backfill.run(null);
        assertEquals(Map.of("alibaba", 6, "site", 6), tasks(p));
        backfill.run(null);
        assertEquals(2, tasks(p).size());
    }

    private long product(String mpn, int archiveStatus) {
        jdbc.update("insert into product (tenant_id, brand_id, mpn_raw, mpn_normalized, product_name, archive_status) values (0, ?, ?, ?, ?, ?)",
                brand, mpn, mpn.replace("-", "").toLowerCase(), BRAND + " " + mpn, archiveStatus);
        return jdbc.queryForObject("select id from product where brand_id = ? and mpn_raw = ?", Long.class, brand, mpn);
    }

    /** 一个待审核的视频任务，带一个待审核的成片 */
    private long video(long productId, String model) {
        jdbc.update("insert into product_video_task (tenant_id, product_id, brand, model, asset_key, status, current_version) "
                + "values (?, ?, ?, ?, ?, 4, 1)", A, productId, BRAND, model, (BRAND + " " + model).toLowerCase());
        long id = jdbc.queryForObject("select id from product_video_task where tenant_id = ? and product_id = ?", Long.class, A, productId);
        jdbc.update("insert into product_video_output (tenant_id, task_id, version, aspect, status) values (?, ?, 1, '16:9', 1)", A, id);
        return id;
    }

    private void approve(long videoTaskId) throws Exception {
        ok(call(post(VIDEO + "/" + videoTaskId + "/approve"), a));
    }

    private static String md(String platform, String model, String lang, String body) {
        return "---\ntype: marketing\nplatform: " + platform + "\nbrand: " + BRAND + "\nmodel: " + model + "\nlang: " + lang
                + "\n---\n\n" + body;
    }

    private void confirm(String content) throws Exception {
        Map<String, Object> f = new LinkedHashMap<>();
        f.put("fileName", "x.md");
        f.put("content", content);
        JsonNode res = ok(call(json(post(TASKS + "/marketing/confirm"), write(Map.of("files", List.of(f)))), a));
        assertEquals(1, res.path("succeeded").asInt(), res.toString());
    }

    /** 公司 A 这个商品的发品任务：平台 → 状态 */
    private Map<String, Integer> tasks(long productId) {
        Map<String, Integer> out = new LinkedHashMap<>();
        jdbc.queryForList("select platform, status from listing_task where tenant_id = ? and product_id = ? order by platform", A, productId)
                .forEach(r -> out.put((String) r.get("platform"), ((Number) r.get("status")).intValue()));
        return out;
    }

    private long id(long productId, String platform) {
        return jdbc.queryForObject("select id from listing_task where tenant_id = ? and product_id = ? and platform = ?",
                Long.class, A, productId, platform);
    }

    private static List<String> texts(JsonNode arr) {
        List<String> out = new java.util.ArrayList<>();
        arr.forEach(n -> out.add(n.asText()));
        return out;
    }
}
