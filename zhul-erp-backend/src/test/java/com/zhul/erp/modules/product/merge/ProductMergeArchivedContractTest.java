package com.zhul.erp.modules.product.merge;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.modules.media.service.MediaIndexer;
import com.zhul.erp.modules.sales.SalesContractSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** openspec product-merge-archived：已建档商品合并前检查与合并（资料搬移、规格冲突、独立站冲突、其他公司引用只给条数） */
class ProductMergeArchivedContractTest extends SalesContractSupport {

    private static final String P = "/api/v1/product/products";
    private long brand;
    private long a;
    private long b;
    private long site;

    @BeforeEach
    void seed() {
        cleanup();
        jdbc.update("insert into product_brand (tenant_id, brand_name, status) values (0, 'MRGBrand', 1)");
        brand = jdbc.queryForObject("select id from product_brand where brand_name = 'MRGBrand'", Long.class);
        a = product("MRGA-1");
        b = product("MRGB-1");
        jdbc.update("insert into website_site (tenant_id, name, url) values (0, 'fouwell.com', 'https://mrg.example')");
        site = jdbc.queryForObject("select max(id) from website_site where url = 'https://mrg.example'", Long.class);
    }

    @AfterEach
    void cleanup() {
        String ids = "(select id from product where mpn_normalized like 'mrg%')";
        for (String t : new String[] {"product_media", "product_specification", "product_seo", "listing_task", "website_product",
                "inquiry_item", "product_order_code"}) {
            jdbc.update("delete from " + t + " where product_id in " + ids);
        }
        jdbc.update("delete from product_merge where from_product_id in " + ids);
        jdbc.update("delete from media_item where asset_key like 'mrgbrand %'");
        jdbc.update("delete from product where mpn_normalized like 'mrg%'");
        jdbc.update("delete from product_brand where brand_name = 'MRGBrand'");
        jdbc.update("delete from website_site where url = 'https://mrg.example'");
    }

    private long product(String model) {
        String key = com.zhul.erp.modules.product.support.MpnNormalizer.normalize(model);
        jdbc.update("insert into product (tenant_id, brand_id, brand_key, mpn_raw, mpn_normalized, mpn_display, product_name, status, archive_status) "
                + "values (0, ?, ?, ?, ?, ?, ?, 1, 2)", brand, "#" + brand, model, key, model, model);
        return jdbc.queryForObject("select id from product where brand_id = ? and mpn_normalized = ?", Long.class, brand, key);
    }

    private void media(long product, int main) {
        jdbc.update("insert into product_media (tenant_id, product_id, media_type, file_url, is_main) values (0, ?, 1, 'x.png', ?)", product, main);
    }

    private void spec(long product, String key, String value) {
        jdbc.update("insert into product_specification (tenant_id, product_id, lang, spec_key, spec_label, spec_value) values (0, ?, 'en', ?, ?, ?)",
                product, key, key, value);
    }

    private void website(long product, String liveUrls) {
        jdbc.update("insert into website_product (tenant_id, site_id, product_id, slug, live_urls) values (0, ?, ?, ?, ?)",
                site, product, "mrg-" + product, liveUrls);
    }

    /** B：2 张图（1 主图）、规格 2 项（电压与 A 不同）、SEO、发品任务、独立站页面（没上线）、询盘本公司 2 其他公司 1；A：1 张主图、规格电压、SEO、独立站页面 */
    private void data() {
        media(b, 1);
        media(b, 0);
        media(a, 1);
        spec(b, "voltage", "24V DC");
        spec(b, "weight", "1kg");
        spec(a, "voltage", "20.4-28.8V DC");
        jdbc.update("insert into product_seo (tenant_id, product_id, lang) values (0, ?, 'en'), (0, ?, 'en')", a, b);
        jdbc.update("insert into listing_task (tenant_id, product_id, platform, asset_key, status) values (0, ?, 'ALIBABA', ?, 1)",
                b, MediaIndexer.key("MRGBrand", "MRGB-1"));
        website(a, "{\"en\":\"https://mrg.example/a\"}");
        website(b, null);
        jdbc.update("insert into inquiry_item (tenant_id, product_id) values (0, ?), (0, ?), (7, ?), (0, ?)", b, b, b, a);
        jdbc.update("insert into media_item (tenant_id, asset_key, brand, model) values (0, ?, 'MRGBrand', 'MRGB-1')",
                MediaIndexer.key("MRGBrand", "MRGB-1"));
    }

    private JsonNode check() throws Exception {
        return ok(call(get(P + "/" + b + "/merge-check").param("into", String.valueOf(a)), admin));
    }

    private JsonNode merge(String reason) throws Exception {
        return call(json(post(P + "/" + b + "/merge"), write(Map.of("targetId", a, "reason", reason))), admin);
    }

    private static Map<String, JsonNode> byLabel(JsonNode rows) {
        Map<String, JsonNode> out = new HashMap<>();
        rows.forEach(r -> out.put(r.path("label").asText(), r));
        return out;
    }

    @Test
    void check_listsDocsMasterAndSpecDiffs_otherTenantsOnlyCounted() throws Exception {
        data();
        JsonNode c = check();
        assertEquals("MRGB-1", c.path("from").path("model").asText());
        assertEquals(0, c.path("blocks").size());
        JsonNode inquiry = byLabel(c.path("docs")).get("询盘型号");
        assertEquals(2, inquiry.path("fromOwn").asInt());
        assertEquals(1, inquiry.path("fromOther").asInt(), "其他公司只给条数");
        assertEquals(1, inquiry.path("toOwn").asInt());
        Map<String, JsonNode> m = byLabel(c.path("master"));
        assertEquals("搬过去，共 3", m.get(ProductMasterTables.MEDIA).path("action").asText());
        assertEquals("补进 1 项", m.get(ProductMasterTables.SPEC).path("action").asText());
        assertEquals("以保留的为准", m.get("SEO、多语言").path("action").asText());
        assertEquals("转给保留的商品", m.get(ProductMasterTables.LISTING).path("action").asText());
        assertEquals("以保留的为准，关闭并入商品的", m.get(ProductMasterTables.WEBSITE).path("action").asText());
        assertEquals("改归到保留的型号", m.get("本公司素材").path("action").asText());
        assertEquals(1, c.path("specDiffs").size());
        assertEquals("24V DC", c.path("specDiffs").get(0).path("fromValue").asText());
        assertEquals("20.4-28.8V DC", c.path("specDiffs").get(0).path("toValue").asText());
    }

    @Test
    void merge_movesMasterDataAndDocs_keepsTargetOnConflict() throws Exception {
        data();
        JsonNode merged = ok(merge("同型号重复建档"));
        assertEquals(3, merged.path("archiveStatus").asInt());
        assertEquals(a, merged.path("merge").path("intoId").asLong());
        assertEquals("同型号重复建档", merged.path("merge").path("reason").asText());
        assertEquals(3, merged.path("merge").path("docs").path("询盘型号").asInt());
        assertEquals(2, merged.path("merge").path("master").path(ProductMasterTables.MEDIA).asInt());
        assertEquals("voltage", merged.path("merge").path("specDiffs").get(0).path("label").asText());

        assertEquals(a, jdbc.queryForObject("select merged_into_id from product where id = ?", Long.class, b));
        assertEquals(4, jdbc.queryForObject("select count(*) from inquiry_item where product_id = ?", Integer.class, a));
        assertEquals(3, jdbc.queryForObject("select count(*) from product_media where product_id = ?", Integer.class, a));
        assertEquals(1, jdbc.queryForObject("select count(*) from product_media where product_id = ? and is_main = 1", Integer.class, a),
                "主图只留保留商品的");
        assertEquals("20.4-28.8V DC", jdbc.queryForObject("select spec_value from product_specification where product_id = ? and spec_key = 'voltage'",
                String.class, a), "冲突以保留的为准");
        assertEquals(1, jdbc.queryForObject("select count(*) from product_specification where product_id = ? and spec_key = 'weight'", Integer.class, a));
        assertEquals(1, jdbc.queryForObject("select count(*) from product_seo where product_id = ?", Integer.class, a));
        assertEquals(MediaIndexer.key("MRGBrand", "MRGA-1"),
                jdbc.queryForObject("select asset_key from listing_task where product_id = ?", String.class, a), "发品任务转给保留的商品");
        assertTrue(jdbc.queryForObject("select deleted_at is not null from website_product where product_id = ?", Boolean.class, b),
                "原商品没上线的独立站页面关闭");
        assertEquals(1, jdbc.queryForObject("select count(*) from media_item where asset_key = ?", Integer.class,
                MediaIndexer.key("MRGBrand", "MRGA-1")), "素材改归保留的型号");
        assertEquals(2, jdbc.queryForObject("select merge_type from product_merge where from_product_id = ?", Integer.class, b));

        // 已并入的商品不能再合并
        assertEquals("只有已建档的商品可以合并到其他商品", fail(merge("再并一次")).path("message").asText());
    }

    @Test
    void bothLiveOnSameSite_blocked() throws Exception {
        data();
        jdbc.update("update website_product set live_urls = '{\"en\":\"https://mrg.example/b\"}' where product_id = ?", b);
        String msg = "两个商品都已在 fouwell.com 上线，请先下架其中一个";
        assertEquals(msg, check().path("blocks").get(0).asText());
        assertEquals(msg, fail(merge("重复")).path("message").asText());
        assertEquals(2, jdbc.queryForObject("select archive_status from product where id = ?", Integer.class, b), "没有合并");
    }
}
