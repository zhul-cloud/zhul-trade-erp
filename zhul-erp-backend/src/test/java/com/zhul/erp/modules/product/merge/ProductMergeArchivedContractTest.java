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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** openspec product-merge-archived：已建档商品合并前检查与合并（资料搬移、规格冲突、独立站冲突、其他公司引用只给条数） */
class ProductMergeArchivedContractTest extends SalesContractSupport {

    private static final String P = "/api/v1/product/products";
    private long brand;
    private long a;
    private long b;
    private long site;
    @org.springframework.beans.factory.annotation.Autowired
    private com.zhul.erp.modules.media.support.MediaRekey rekey;
    @org.springframework.beans.factory.annotation.Autowired
    private com.zhul.erp.modules.media.support.MediaKeys keys;
    @org.springframework.beans.factory.annotation.Autowired
    private com.zhul.erp.modules.product.merge.service.ProductMergeService mergeService;
    @org.springframework.beans.factory.annotation.Autowired
    private com.zhul.erp.modules.product.service.BrandService brandService;
    @org.springframework.beans.factory.annotation.Autowired
    private org.springframework.transaction.support.TransactionTemplate tx;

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
        jdbc.update("delete from product_candidate where mpn_normalized like 'mrg%'");
        jdbc.update("delete from media_item where asset_key like 'mrgbrand %'");
        jdbc.update("delete from product_brand_alias where alias_key like 'mrgbrand%'");
        jdbc.update("delete from product where mpn_normalized like 'mrg%'");
        jdbc.update("delete from product_brand where brand_name = 'MRGBrand'");
        jdbc.update("delete from website_site where url = 'https://mrg.example'");
        jdbc.update("delete from sys_log where operation = 'Others 改为真实品牌' and content like '%MRGA-1%'");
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

    private void mediaRow(int tenant, String model, long sourceId) {
        jdbc.update("insert into media_item (tenant_id, asset_key, brand, model, source_table, source_id) values (?, ?, 'MRGBrand', ?, 'biz_attachment', ?)",
                tenant, MediaIndexer.key("MRGBrand", model), model, sourceId);
    }

    private int alive(String model) {
        return jdbc.queryForObject("select count(*) from media_item where asset_key = ? and deleted_at is null", Integer.class,
                MediaIndexer.key("MRGBrand", model));
    }

    /** BUS-125：同一商品的不同写法归成一个型号；合并后原商品各种写法的素材都改归保留的型号，同一份素材两边都有时不撞唯一键 */
    @Test
    void media_variantsRekeyed_andMergeMovesAllVariantsWithoutConflict() throws Exception {
        mediaRow(9, "MRGB-1", 901);
        mediaRow(9, "mrgb 1", 902);
        mediaRow(9, "MRGB 1", 901);
        mediaRow(9, "MRGA-1", 901);
        mediaRow(9, "MRGX-9", 903);

        rekey.rekeyAll();
        assertEquals(2, alive("MRGB-1"), "MRGB-1 的几种写法归成一个型号，同一份素材只留一行");
        assertEquals(0, alive("mrgb 1"));
        assertEquals(1, alive("MRGX-9"), "对应不上商品的保留原文");
        assertEquals("MRGB-1", jdbc.queryForObject("select model from media_item where source_id = 902 and deleted_at is null", String.class));
        assertEquals(0, rekey.rekeyAll(), "重复执行无副作用");

        ok(merge("同型号重复建档"));
        assertEquals(0, alive("MRGB-1"));
        assertEquals(2, alive("MRGA-1"), "并入后素材都归保留的型号，901 两边都有只留一行");
        assertEquals(1, jdbc.queryForObject("select count(*) from media_item where tenant_id = 9 and source_id = 901 and deleted_at is null", Integer.class));

        // 合并之后，单据上还写着原商品型号的新素材也直接归到保留的型号
        assertEquals(MediaIndexer.key("MRGBrand", "MRGA-1"), keys.key("mrgbrand", "MRGB 1"));
    }

    private long candidate(String brandText, String model) {
        String key = com.zhul.erp.modules.product.support.MpnNormalizer.normalize(model);
        jdbc.update("insert into product (tenant_id, brand_id, brand_key, mpn_raw, mpn_normalized, mpn_display, product_name, status, archive_status) "
                + "values (0, 0, ?, ?, ?, ?, ?, 1, 1)", brandText, model, key, model, model);
        return jdbc.queryForObject("select id from product where brand_key = ? and mpn_normalized = ?", Long.class, brandText, key);
    }

    private void textRow(String brandText, String model, long sourceId) {
        jdbc.update("insert into media_item (tenant_id, asset_key, brand, model, source_table, source_id) values (9, ?, ?, ?, 'biz_attachment', ?)",
                MediaIndexer.key(brandText, model), brandText, model, sourceId);
    }

    private int aliveText(String brandText, String model) {
        return jdbc.queryForObject("select count(*) from media_item where asset_key = ? and deleted_at is null", Integer.class,
                MediaIndexer.key(brandText, model));
    }

    private void mergeCandidate(long from, long to) {
        com.zhul.erp.framework.tenant.TenantContext.runAs(0,
                () -> tx.executeWithoutResult(s -> mergeService.merge(from, to, "审核时与已建档商品重复")));
    }

    /** BUS-125 生产复现：候选的品牌写法不在品牌库、别名里，并入后这种写法的素材也要归到保留的型号 */
    @Test
    void media_candidateWithUnknownBrandText_rekeyedAfterMerge() {
        long c = candidate("mrgbrand industrial", "MRGA-1");
        textRow("MRGBRAND INDUSTRIAL", "MRGA-1", 911);
        mediaRow(9, "MRGA-1", 912);
        rekey.rekeyAll();
        assertEquals(1, aliveText("MRGBRAND INDUSTRIAL", "MRGA-1"), "合并前认不出品牌，保留原文");

        mergeCandidate(c, a);
        assertEquals(0, aliveText("MRGBRAND INDUSTRIAL", "MRGA-1"));
        assertEquals(2, alive("MRGA-1"), "合并后两种写法归成一个型号");
        assertEquals(MediaIndexer.key("MRGBrand", "MRGA-1"), keys.key("MRGBrand Industrial", "MRGA-1"), "之后新进的素材也归过去");
        assertEquals("mrgbrand other mrga-1", keys.key("MRGBrand Other", "MRGA-1"), "没有合并过的写法不猜");
    }

    /** 并入 Others 的不改归，免得素材丢掉原来的品牌名 */
    @Test
    void media_candidateMergedIntoOthers_keepsBrandText() {
        long others = jdbc.queryForObject("select id from product_brand where tenant_id = 0 and brand_name = 'Others'", Long.class);
        jdbc.update("update product set brand_id = ?, brand_key = ? where id = ?", others, "#" + others, a);
        long c = candidate("mrgbrand industrial", "MRGA-1");
        textRow("MRGBRAND INDUSTRIAL", "MRGA-1", 913);

        mergeCandidate(c, a);
        assertEquals(1, aliveText("MRGBRAND INDUSTRIAL", "MRGA-1"));
    }

    /** 候选已审核：品牌原文 → 审核确认的品牌与建档后的商品 */
    private void approvedCandidate(String brandText, String model, Long brandId, long product) {
        jdbc.update("insert into product_candidate (tenant_id, brand_id, brand_text, brand_key, mpn_raw, mpn_normalized, status, product_id) "
                        + "values (0, ?, ?, ?, ?, ?, 2, ?)", brandId, brandText, brandText.toLowerCase(), model,
                com.zhul.erp.modules.product.support.MpnNormalizer.normalize(model), product);
    }

    private long others() {
        return jdbc.queryForObject("select id from product_brand where tenant_id = 0 and brand_name = 'Others'", Long.class);
    }

    /** BUS-125 生产复现（TSXMRPC001M）：AI 认出品牌、候选直接建档，原写法没记成别名，这种写法的素材也要归到建档的商品 */
    @Test
    void media_candidateApprovedWithoutAlias_rekeyed() {
        approvedCandidate("MRGBrand MRGBrand", "MRGA-1", brand, a);
        textRow("MRGBRAND MRGBRAND", "MRGA 1", 921);
        mediaRow(9, "MRGA-1", 922);

        rekey.rekeyAll();
        assertEquals(2, alive("MRGA-1"));
        assertEquals(0, aliveText("MRGBRAND MRGBRAND", "MRGA 1"));
    }

    /** 候选确认的品牌与商品现在的品牌不一致（如「国产」兼容款记在 Others、后来并入正品）、或没有候选的，不按型号猜 */
    @Test
    void media_candidateBrandDiffers_orNoCandidate_keepsOwnRow() {
        approvedCandidate("MRGBrand Clone", "MRGA-1", others(), a);
        textRow("MRGBRAND CLONE", "MRGA-1", 923);
        textRow("MRGBRAND OTHER", "MRGA-1", 924);

        rekey.rekeyAll();
        assertEquals(1, aliveText("MRGBRAND CLONE", "MRGA-1"));
        assertEquals(1, aliveText("MRGBRAND OTHER", "MRGA-1"));
    }

    /** 品牌不在品牌库、商品在 Others 下：保留自己的品牌名，型号只差空格的归成一行；别的品牌同型号不动 */
    @Test
    void media_othersProduct_unifiesModelSpellingOnly() {
        long others = others();
        jdbc.update("update product set brand_id = ?, brand_key = ? where id = ?", others, "#" + others, a);
        approvedCandidate("MRGBrand Unitec", "MRGA-1", others, a);
        textRow("MRGBRAND UNITEC", "MRGA-1", 925);
        textRow("MRGBRAND UNITEC", "MRGA 1", 926);
        textRow("MRGBRAND OTHER", "MRGA 1", 927);

        rekey.rekeyAll();
        assertEquals(2, aliveText("MRGBRAND UNITEC", "MRGA-1"));
        assertEquals(0, aliveText("MRGBRAND UNITEC", "MRGA 1"));
        assertEquals(1, aliveText("MRGBRAND OTHER", "MRGA 1"));
    }

    private JsonNode changeBrand(long product, String model, long toBrand) throws Exception {
        return call(json(put(P + "/" + product), write(Map.of("brandId", toBrand, "mpnRaw", model,
                "categoryId", jdbc.queryForObject("select min(id) from product_category where tenant_id = 0 and status = 1 and deleted_at is null", Long.class),
                "lifecycleStatus", 1))), admin);
    }

    /** openspec others-product-rebrand：Others 商品改到真实品牌，候选、素材、发品任务一起跟过去，改完就锁定 */
    @Test
    void othersProduct_changeBrand_mediaAndTasksFollow() throws Exception {
        long others = others();
        jdbc.update("update product set brand_id = ?, brand_key = ? where id = ?", others, "#" + others, a);
        jdbc.update("insert into inquiry_item (tenant_id, product_id, brand, original_model) values (7, ?, 'MRGBrand Unitec', 'MRGA-1')", a);
        approvedCandidate("MRGBrand Unitec", "MRGA-1", others, a);
        textRow("MRGBRAND UNITEC", "MRGA-1", 931);
        textRow("Others", "MRGA-1", 932);
        textRow("MRGBRAND CLONE", "MRGA-1", 933);
        jdbc.update("insert into listing_task (tenant_id, product_id, platform, asset_key, status) values (0, ?, 'ALIBABA', ?, 1)",
                a, MediaIndexer.key("Others", "MRGA-1"));

        ok(changeBrand(a, "MRGA-1", brand));

        assertEquals(brand, jdbc.queryForObject("select brand_id from product where id = ?", Long.class, a));
        assertEquals(2, alive("MRGA-1"), "原品牌写法和 Others 下的素材都归到新品牌");
        assertEquals(1, aliveText("MRGBRAND CLONE", "MRGA-1"), "别的写法不猜");
        assertEquals(MediaIndexer.key("MRGBrand", "MRGA-1"),
                jdbc.queryForObject("select asset_key from listing_task where product_id = ?", String.class, a), "发品任务按新品牌取素材");
        assertEquals(0, rekey.rekeyAll(), "重启时不会再改归");
        assertEquals("MRGBrand Unitec", jdbc.queryForObject("select brand from inquiry_item where product_id = ?", String.class, a),
                "单据上的品牌文字不变");
        assertEquals(brand, jdbc.queryForObject("select brand_id from product_candidate where product_id = ?", Long.class, a), "来源候选的品牌一起改");
        assertEquals(1, jdbc.queryForObject("select count(*) from sys_log where operation = 'Others 改为真实品牌' and content like '%MRGA-1%'", Integer.class));

        JsonNode again = changeBrand(a, "MRGA-1", others);
        assertEquals("PRODUCT_MPN_IMMUTABLE", again.path("data").path("errorCode").asText(), again.toString());
    }

    /** audit BUS-127：引用次数按全部单据明细统计（含其他公司），被引用后不能删除、不能改型号；没有引用的不受影响 */
    @Test
    void referencedByDocuments_cannotDeleteOrChangeModel() throws Exception {
        data();
        assertEquals(3, ok(call(get(P + "/" + b), admin)).path("usageCount").asInt());
        JsonNode del = call(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete(P + "/" + b), admin);
        assertEquals("PRODUCT_IN_USE", del.path("data").path("errorCode").asText(), del.toString());
        JsonNode model = changeBrand(b, "MRGB-2", brand);
        assertEquals("PRODUCT_MPN_IMMUTABLE", model.path("data").path("errorCode").asText(), model.toString());
        ok(changeBrand(b, "MRGB-1", brand));

        jdbc.update("update inquiry_item set deleted_at = now() where product_id = ?", b);
        assertEquals(0, ok(call(get(P + "/" + b), admin)).path("usageCount").asInt(), "已删除的单据明细不算");
        ok(changeBrand(b, "MRGB-2", brand));
        ok(call(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete(P + "/" + b), admin));
    }

    /** 新品牌下已有同型号：拒绝改品牌，去合并 */
    @Test
    void othersProduct_sameModelInTargetBrand_rejected() throws Exception {
        long others = others();
        jdbc.update("update product set brand_id = ?, brand_key = ?, mpn_raw = 'MRGB 1', mpn_normalized = 'mrgb1' where id = ?", others, "#" + others, a);
        assertEquals("PRODUCT_DUPLICATE", changeBrand(a, "MRGB 1", brand).path("data").path("errorCode").asText());
        assertEquals(others, jdbc.queryForObject("select brand_id from product where id = ?", Long.class, a));
    }

    /** 给品牌补别名后，别名写法的素材马上归过去，不用等重启 */
    @Test
    void media_rekeyedWhenAliasAdded() {
        textRow("MRGBRAND INDUSTRIAL", "MRGA-1", 914);
        com.zhul.erp.framework.tenant.TenantContext.runAs(0, () -> brandService.addAlias(brand, "MRGBrand Industrial"));
        assertEquals(0, aliveText("MRGBRAND INDUSTRIAL", "MRGA-1"));
        assertEquals(1, alive("MRGA-1"));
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
