package com.zhul.erp.modules.website;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.website.constants.IndexConstants;
import com.zhul.erp.modules.website.constants.WebsiteConstants;
import com.zhul.erp.modules.website.entity.WebsiteSiteDO;
import com.zhul.erp.modules.website.repository.WebsiteSiteMapper;
import com.zhul.erp.modules.website.service.IndexCheckJob;
import com.zhul.erp.modules.website.service.IndexRecordService;
import com.zhul.erp.modules.website.service.SiteSecrets;
import com.zhul.erp.modules.website.support.GscClient;
import com.zhul.erp.modules.website.support.IndexNowClient;
import com.zhul.erp.support.TenantContractSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.mock.mockito.MockBean;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * openspec website-index-tracking tasks 4.1–4.6：收录设置（默认值、语言范围、服务账号不返回明文）、生成记录（新品牌 6 条、同步不新增）、
 * 状态操作与状态机、超期边界、Google 自动查询（模拟 Search Console）、导入 llm-wiki 的三张真实追踪表、权限。
 */
class IndexTrackingContractTest extends TenantContractSupport {

    private static final int A = 99781;
    private static final String SITE = "https://it-ix.example.com";
    private static final String API = "/api/v1/website-index";
    private static final String KEY_JSON = "{\"type\":\"service_account\",\"client_email\":\"erp@it.iam.gserviceaccount.com\","
            + "\"private_key\":\"-----BEGIN PRIVATE KEY-----\\nSECRETBODY\\n-----END PRIVATE KEY-----\\n\"}";

    @MockBean
    private GscClient gsc;
    @MockBean
    private IndexNowClient indexNow;
    @Autowired
    private IndexRecordService records;
    @Autowired
    private IndexCheckJob checkJob;
    @Autowired
    private SiteSecrets secrets;
    @Autowired
    private WebsiteSiteMapper siteMapper;

    private long siteId;
    private String a;

    @BeforeEach
    void seed() throws Exception {
        cleanup();
        reset(gsc, indexNow);
        loginAsAdmin("it_ix_admin");
        a = token("it_ix_admin", A);
        siteId = ok(call(json(post("/api/v1/websites"), write(Map.of("name", "IX", "url", SITE, "publishMode", 2,
                "pathTemplate", "/products/{slug}/",
                "languages", List.of(Map.of("code", "en", "prefix", ""), Map.of("code", "ru", "prefix", "/ru"))))), a))
                .path("id").asLong();
    }

    @AfterEach
    void cleanup() {
        for (String t : List.of("website_index_record", "website_index_setting", "website_site_secret", "website_product", "website_site")) {
            jdbc.update("delete from " + t + " where tenant_id = ?", A);
        }
    }

    private WebsiteSiteDO site() {
        WebsiteSiteDO[] out = new WebsiteSiteDO[1];
        TenantContext.runAs(A, () -> out[0] = siteMapper.selectById(siteId));
        return out[0];
    }

    private int count(String where, Object... args) {
        Object[] all = new Object[args.length + 1];
        all[0] = siteId;
        System.arraycopy(args, 0, all, 1, args.length);
        return jdbc.queryForObject("select count(*) from website_index_record where site_id = ? and " + where, Integer.class, all);
    }

    // ---------------------------------------------------------------- 4.1 收录设置

    @Test
    void setting_defaults_langRange_secretNeverReturned() throws Exception {
        JsonNode s = ok(call(get(API + "/sites/" + siteId + "/setting"), a));
        assertEquals("[\"en\"]", s.path("engines").get(0).path("langs").toString());
        assertEquals("[\"en\"]", s.path("engines").get(1).path("langs").toString());
        assertEquals("[\"ru\"]", s.path("engines").get(2).path("langs").toString());
        assertEquals("sc-domain:it-ix.example.com", s.path("engines").get(0).path("gscProperty").asText());

        Map<String, Object> bad = Map.of("engines", List.of(Map.of("engine", "google", "enabled", true, "langs", List.of("de"))));
        fail(call(json(put(API + "/sites/" + siteId + "/setting"), write(bad)), a));

        when(gsc.accountEmail(anyString())).thenReturn(null);
        Map<String, Object> req = Map.of("engines", List.of(Map.of("engine", "google", "enabled", true, "langs", List.of("en"),
                "gscProperty", "sc-domain:it-ix.example.com")), "gscKey", KEY_JSON);
        fail(call(json(put(API + "/sites/" + siteId + "/setting"), write(req)), a));

        when(gsc.accountEmail(anyString())).thenReturn("erp@it.iam.gserviceaccount.com");
        String body = perform(json(put(API + "/sites/" + siteId + "/setting"), write(req)), a).getContentAsString(StandardCharsets.UTF_8);
        assertFalse(body.contains("SECRETBODY"), "保存后不返回密钥");
        JsonNode v = ok(objectMapper.readTree(body));
        assertTrue(v.path("gscConfigured").asBoolean());
        assertEquals("erp@it.iam.gserviceaccount.com", v.path("gscAccount").asText());
        String again = perform(get(API + "/sites/" + siteId + "/setting"), a).getContentAsString(StandardCharsets.UTF_8);
        assertFalse(again.contains("SECRETBODY"));
        String cipher = jdbc.queryForObject("select cipher_text from website_site_secret where site_id = ? and secret_type = 'gsc_account'",
                String.class, siteId);
        assertFalse(cipher.contains("SECRETBODY"), "密文入库");
    }

    // ---------------------------------------------------------------- 4.2 生成记录

    @Test
    void release_newBrand_sixRecords_andSyncAddsNone() throws Exception {
        jdbc.update("insert into website_product (tenant_id, site_id, product_id, listing_task_id, slug, slug_locked, live_urls) "
                        + "values (?, ?, 1, 0, 'delta-x1', 1, ?)", A, siteId,
                "{\"en\":\"" + SITE + "/products/delta-x1/\",\"ru\":\"" + SITE + "/ru/products/delta-x1/\"}");
        List<String> added = List.of(SITE + "/products/delta-x1/", SITE + "/ru/products/delta-x1/", SITE + "/brands/delta/", SITE + "/ru/brands/delta/");
        String result = write(Map.of("urls", Map.of("all", List.of(), "added", List.of(
                        Map.of("url", added.get(0), "lang", "en", "type", "product"),
                        Map.of("url", added.get(1), "lang", "ru", "type", "product"),
                        Map.of("url", added.get(2), "lang", "en", "type", "brand"),
                        Map.of("url", added.get(3), "lang", "ru", "type", "brand"))),
                "indexNow", Map.of("urls", added)));
        WebsiteSiteDO site = site();
        TenantContext.runAs(A, () -> {
            try {
                assertEquals(6, records.onRelease(site, objectMapper.readTree(result), List.of(), LocalDateTime.now()));
            } catch (IOException e) {
                throw new IllegalStateException(e);
            }
        });
        assertEquals(2, count("engine = 'google' and status = 1 and lang = 'en'"));
        assertEquals(2, count("engine = 'bing' and status = 3 and push_time is not null"));
        assertEquals(2, count("engine = 'yandex' and status = 3 and lang = 'ru'"));
        assertEquals(3, count("page_type = 'product' and website_product_id > 0"));

        // 改了售价再同步：没有新增页面
        String sync = write(Map.of("urls", Map.of("all", List.of(), "added", List.of())));
        TenantContext.runAs(A, () -> {
            try {
                assertEquals(0, records.onRelease(site, objectMapper.readTree(sync), List.of(), LocalDateTime.now()));
                // 没有清单的旧站点：全部页面里只补没有记录的
                assertEquals(0, records.onRelease(site, objectMapper.readTree("{}"), added, LocalDateTime.now()));
            } catch (IOException e) {
                throw new IllegalStateException(e);
            }
        });
        assertEquals(6, count("1 = 1"));
    }

    @Test
    void release_indexNowFailed_isPushFailed_noKey_isPending() throws Exception {
        String url = SITE + "/brands/abb/";
        String failed = write(Map.of("urls", Map.of("added", List.of(Map.of("url", url, "lang", "en", "type", "brand"))),
                "indexNow", Map.of("urls", List.of(url), "error", "IndexNow 返回 429")));
        String noPush = write(Map.of("urls", Map.of("added", List.of(Map.of("url", SITE + "/brands/omron/", "lang", "en", "type", "brand")))));
        WebsiteSiteDO site = site();
        TenantContext.runAs(A, () -> {
            try {
                records.onRelease(site, objectMapper.readTree(failed), List.of(), LocalDateTime.now());
                records.onRelease(site, objectMapper.readTree(noPush), List.of(), LocalDateTime.now());
            } catch (IOException e) {
                throw new IllegalStateException(e);
            }
        });
        assertEquals(1, count("engine = 'bing' and status = 4 and push_error = 'IndexNow 返回 429'"));
        assertEquals(1, count("engine = 'bing' and status = 1 and url like '%omron%'"));
    }

    // ---------------------------------------------------------------- 4.3 状态操作

    @Test
    void actions_stateMachine_todayCount_repush() throws Exception {
        long g = insert("google", 1, SITE + "/products/a/");
        long b = insert("bing", 4, SITE + "/products/a/");

        assertEquals(0, ok(call(json(post(API + "/counts"), write(Map.of("siteId", siteId))), a)).path("today").asInt());
        ok(call(json(post(API + "/submit"), write(Map.of("ids", List.of(g)))), a));
        assertEquals(1, ok(call(json(post(API + "/counts"), write(Map.of("siteId", siteId))), a)).path("today").asInt());
        fail(call(json(post(API + "/submit"), write(Map.of("ids", List.of(g)))), a));
        fail(call(json(post(API + "/submit"), write(Map.of("ids", List.of(b)))), a));

        ok(call(post(API + "/" + g + "/undo"), a));
        assertEquals(1, count("id = ? and status = 1 and submit_time is null and submit_by = ''", g));
        assertEquals(0, ok(call(json(post(API + "/counts"), write(Map.of("siteId", siteId))), a)).path("today").asInt());
        fail(call(post(API + "/" + g + "/undo"), a));

        ok(call(json(post(API + "/submit"), write(Map.of("ids", List.of(g)))), a));
        ok(call(json(post(API + "/indexed"), write(Map.of("ids", List.of(g)))), a));
        assertEquals(1, count("id = ? and status = 5 and indexed_by = 'it_ix_admin'", g));
        fail(call(json(post(API + "/indexed"), write(Map.of("ids", List.of(g)))), a));
        ok(call(post(API + "/" + g + "/undo"), a));
        assertEquals(1, count("id = ? and status = 2", g), "撤销收录回到已提交");

        // 重新推送：Google 不行；没有 IndexNow 密钥报错；有密钥时成功变已推送
        fail(call(json(post(API + "/repush"), write(Map.of("ids", List.of(g)))), a));
        fail(call(json(post(API + "/repush"), write(Map.of("ids", List.of(b)))), a));
        verify(indexNow, never()).push(anyString(), anyString(), anyList());
        TenantContext.runAs(A, () -> secrets.save(A, siteId, WebsiteConstants.SECRET_INDEXNOW_KEY, "abcdef0123456789abcdef0123456789"));
        when(indexNow.push(anyString(), anyString(), anyList())).thenReturn(null);
        JsonNode r = ok(call(json(post(API + "/repush"), write(Map.of("ids", List.of(b, g)))), a));
        assertEquals(1, r.path("done").asInt());
        assertEquals(1, r.path("skipped").asInt());
        assertEquals(1, count("id = ? and status = 3 and push_time is not null and push_error = ''", b));

        String long300 = "备".repeat(301);
        fail(call(json(put(API + "/" + g + "/remark"), write(Map.of("remark", long300))), a));
        ok(call(json(put(API + "/" + g + "/remark"), write(Map.of("remark", "人工确认过"))), a));
        JsonNode page = ok(call(json(post(API + "/page"), write(Map.of("siteId", siteId, "tab", "confirm"))), a));
        assertEquals(2, page.path("total").asInt());
        JsonNode first = page.path("records").get(0);
        assertTrue(first.path("inspectUrl").asText().startsWith("https://"), first.toString());
    }

    /** UI-141：Search Console 网址检查不支持按网址深链接（404），Google 只打开资源首页 */
    @Test
    void googleInspectOpensPropertyHome() {
        assertEquals("https://search.google.com/search-console?resource_id=sc-domain%3Afouwell.com",
                IndexRecordService.inspectUrl("google", "https://fouwell.com", "sc-domain:fouwell.com",
                        "https://fouwell.com/products/x/"));
    }

    // ---------------------------------------------------------------- 4.4 超期

    @Test
    void overdue_boundary_13_14_15_days() throws Exception {
        for (int days : List.of(13, 14, 15)) {
            long id = insert("google", 2, SITE + "/products/d" + days + "/");
            jdbc.update("update website_index_record set submit_time = date_sub(curdate(), interval ? day) + interval 10 hour where id = ?", days, id);
        }
        JsonNode counts = ok(call(json(post(API + "/counts"), write(Map.of("siteId", siteId))), a));
        assertEquals(1, counts.path("overdue").asInt());
        JsonNode page = ok(call(json(post(API + "/page"), write(Map.of("siteId", siteId, "tab", "overdue"))), a));
        assertEquals(15, page.path("records").get(0).path("overdueDays").asInt());
        assertTrue(page.path("records").get(0).path("url").asText().endsWith("/d15/"));
    }

    // ---------------------------------------------------------------- 4.5 Google 自动查询

    @Test
    void autoCheck_marksIndexed_recordsNote_stopsOnPermissionError() throws Exception {
        long g1 = insert("google", 2, SITE + "/products/x/");
        long g2 = insert("google", 1, SITE + "/products/y/");
        insert("bing", 3, SITE + "/products/x/");
        TenantContext.runAs(A, () -> secrets.save(A, siteId, IndexConstants.SECRET_GSC, KEY_JSON));
        when(gsc.token(anyString())).thenReturn("tok");
        when(gsc.inspect(anyString(), anyString(), any())).thenAnswer(i -> i.<String>getArgument(2).endsWith("/x/")
                ? new GscClient.Inspection(true, "已提交并编入索引") : new GscClient.Inspection(false, "已发现，尚未编入索引"));
        checkJob.run();
        assertEquals(1, count("id = ? and status = 5 and indexed_by = '自动检查'", g1));
        assertEquals(1, count("id = ? and status = 1 and last_check_note = '已发现，尚未编入索引' and last_check_time is not null", g2));
        assertEquals("查了 2 条，新收录 1 条", jdbc.queryForObject(
                "select last_run_note from website_index_setting where site_id = ? and engine = 'google'", String.class, siteId));

        doThrow(new GscClient.GscException(403, "服务账号没有这个资源的权限")).when(gsc).inspect(anyString(), anyString(), any());
        checkJob.run();
        assertEquals("服务账号没有这个资源的权限", jdbc.queryForObject(
                "select last_error from website_index_setting where site_id = ? and engine = 'google'", String.class, siteId));
        JsonNode s = ok(call(get(API + "/sites/" + siteId + "/setting"), a));
        assertEquals("服务账号没有这个资源的权限", s.path("lastError").asText());
    }

    // ---------------------------------------------------------------- 4.6 导入追踪表

    @Test
    void import_realTrackers_counts_repeatable_neverDowngrades() throws Exception {
        String gscTable = fixture("GSC.md");
        JsonNode p = ok(call(json(post(API + "/sites/" + siteId + "/import/preview"),
                write(Map.of("engine", "google", "content", withExtraRows(gscTable)))), a));
        assertEquals(217, p.path("create").asInt());
        assertEquals(2, p.path("skip").asInt());
        assertEquals("不是这个站点的网址", p.path("skipped").get(0).path("reason").asText());
        assertEquals("状态「待定」对应不上", p.path("skipped").get(1).path("reason").asText());
        ok(call(post(API + "/import/confirm").param("token", p.path("token").asText()), a));
        assertEquals(85, count("engine = 'google' and status = 1"), "未提交 20 + 待重新提交 65");
        assertEquals(55, count("engine = 'google' and status = 2 and submit_time is not null"));
        assertEquals(77, count("engine = 'google' and status = 5 and indexed_time is not null"));
        fail(call(post(API + "/import/confirm").param("token", p.path("token").asText()), a));

        // 重复导入：没有变化
        JsonNode again = ok(call(json(post(API + "/sites/" + siteId + "/import/preview"),
                write(Map.of("engine", "google", "content", gscTable))), a));
        assertEquals(0, again.path("update").asInt());
        assertEquals(0, again.path("create").asInt());
        assertEquals(217, again.path("unchanged").asInt());

        // 已收录的不会改回未收录
        JsonNode down = ok(call(json(post(API + "/sites/" + siteId + "/import/preview"),
                write(Map.of("engine", "google", "content", gscTable.replace("已确认收录", "未提交")))), a));
        assertEquals(0, down.path("update").asInt());

        for (String[] t : List.of(new String[]{"bing", "Bing.md"}, new String[]{"yandex", "Yandex.md"})) {
            JsonNode b = ok(call(json(post(API + "/sites/" + siteId + "/import/preview"),
                    write(Map.of("engine", t[0], "content", fixture(t[1])))), a));
            assertEquals(217, b.path("create").asInt(), t[0]);
            ok(call(post(API + "/import/confirm").param("token", b.path("token").asText()), a));
            assertEquals(217, count("engine = ? and status = 3 and push_time is not null", t[0]));
        }
        assertEquals(217, count("engine = 'yandex' and lang = 'ru'"));
    }

    // ---------------------------------------------------------------- 权限

    @Test
    void viewOnly_canListButNotAct() throws Exception {
        long g = insert("google", 1, SITE + "/products/v/");
        loginWithResources("it_ix_view", 100101, 100135);
        String view = token("it_ix_view", A);
        assertEquals(1, ok(call(json(post(API + "/page"), write(Map.of("siteId", siteId))), view)).path("total").asInt());
        fail(call(json(post(API + "/submit"), write(Map.of("ids", List.of(g)))), view));
        fail(call(json(post(API + "/indexed"), write(Map.of("ids", List.of(g)))), view));
        fail(call(json(put(API + "/" + g + "/remark"), write(Map.of("remark", "x"))), view));
        fail(call(get(API + "/sites/" + siteId + "/setting"), view));
        assertEquals(1, count("id = ? and status = 1", g));
    }

    // ---------------------------------------------------------------- 工具

    private long insert(String engine, int status, String url) {
        jdbc.update("insert into website_index_record (tenant_id, site_id, url, url_hash, lang, page_type, engine, status, online_time, push_time) "
                        + "values (?, ?, ?, sha2(?, 256), 'en', 'product', ?, ?, now(), case when ? = 3 then now() else null end)",
                A, siteId, url, url, engine, status, status);
        return jdbc.queryForObject("select id from website_index_record where site_id = ? and url = ? and engine = ?", Long.class,
                siteId, url, engine);
    }

    private String fixture(String name) throws IOException {
        try (InputStream in = getClass().getResourceAsStream("/index-tracker/" + name)) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8).replace("https://fouwell.com", SITE);
        }
    }

    /** 在表格第一行数据前补两行：别的站点的网址、对应不上的状态 */
    private static String withExtraRows(String table) {
        int at = table.indexOf("\n| " + SITE);
        String rows = "\n| https://other.example.com/products/x/ | 型号页 | 2026-11-26 20:29 | 2026-11-26 | 已提交 |  |  |  |"
                + "\n| " + SITE + "/brands/zzz/ | 品牌Hub | 2026-11-26 20:29 | 2026-11-26 | 待定 |  |  |  |";
        return table.substring(0, at) + rows + table.substring(at);
    }
}
