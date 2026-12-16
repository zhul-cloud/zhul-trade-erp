package com.zhul.erp.modules.product;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.modules.inquiry.InquiryContractSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** openspec brand-category-dedupe：新建品牌、品类先查重，候选并入时确认品牌写法 */
class BrandCategoryDedupeContractTest extends InquiryContractSupport {

    private static final String BRANDS = "/api/v1/product/brands";
    private static final String CATEGORIES = "/api/v1/product/categories";
    private static final String CAND = "/api/v1/product/candidates";
    private static final String PENDING = "/api/v1/masterdata/pending-brands";
    private static final String OURS = "(select id from product_brand where brand_name like 'ZQ%')";

    private String admin;
    private long drive;
    private long fluid;

    @BeforeEach
    void seed() {
        cleanup();
        loginAsAdmin("it_dedupe_admin");
        admin = token("it_dedupe_admin");
        drive = category(null, "zq_drive", "ZQ Motion", "仝己运动");
        fluid = category(null, "zq_fluid", "ZQ Hydraulic", "仝己流体");
    }

    @AfterEach
    void cleanup() {
        jdbc.update("delete from product_order_code where brand_id in " + OURS);
        jdbc.update("delete from product_candidate_source");
        jdbc.update("delete from product_candidate");
        jdbc.update("delete from product_merge where from_label like 'zq%' or from_label like 'ZQ%'");
        jdbc.update("delete from product where brand_id in " + OURS + " or mpn_raw like 'ZQ%'");
        jdbc.update("delete from product_brand_alias where brand_id in " + OURS);
        jdbc.update("delete from product_brand where brand_name like 'ZQ%'");
        jdbc.update("delete from product_category where category_code like 'zq_%'");
        jdbc.update("delete from sys_log where operator_name = 'it_dedupe_admin'");
    }

    private long brand(String name) {
        jdbc.update("insert into product_brand (tenant_id, brand_name, status) values (0, ?, 1)", name);
        return jdbc.queryForObject("select id from product_brand where brand_name = ?", Long.class, name);
    }

    private long category(Long parent, String code, String en, String zh) {
        jdbc.update("insert into product_category (tenant_id, parent_id, category_code, category_name, category_name_zh, status)"
                + " values (0, ?, ?, ?, ?, 1)", parent, code, en, zh);
        return jdbc.queryForObject("select id from product_category where category_code = ?", Long.class, code);
    }

    private JsonNode createBrand(String name, String reason, List<String> aliases) throws Exception {
        Map<String, Object> b = new LinkedHashMap<>();
        b.put("brandName", name);
        b.put("distinctReason", reason);
        b.put("aliases", aliases);
        return call(json(post(BRANDS), write(b)), admin);
    }

    private JsonNode createCategory(Long parent, String code, String en, String zh, String reason) throws Exception {
        Map<String, Object> c = new LinkedHashMap<>();
        c.put("parentId", parent);
        c.put("categoryCode", code);
        c.put("categoryName", en);
        c.put("categoryNameZh", zh);
        c.put("distinctReason", reason);
        return call(json(post(CATEGORIES), write(c)), admin);
    }

    private static String code(JsonNode r) {
        return r.path("data").path("errorCode").asText();
    }

    // ---------------------------------------------------------------- 品牌

    @Test
    void brand_sameExceptSymbols_rejectedEvenWithReason() throws Exception {
        brand("ZQ Voltaron");
        JsonNode r = createBrand("ZQ-Voltaron", "我说不是", null);
        assertEquals("BRAND_DUPLICATE", code(r));
        assertTrue(r.path("message").asText().contains("ZQ Voltaron"), r.toString());

        // 与别名只差符号也算相同
        jdbc.update("insert into product_brand_alias (tenant_id, brand_id, alias, alias_key) select 0, id, 'ZQ Kappa Lux', 'zq kappa lux'"
                + " from product_brand where brand_name = 'ZQ Voltaron'");
        assertEquals("BRAND_DUPLICATE", code(createBrand("ZQKappaLux", "x", null)));
    }

    @Test
    void brand_similar_needsReason_thenCreatedAndLogged() throws Exception {
        brand("ZQBaumer");
        JsonNode check = ok(call(get(BRANDS + "/similar").param("name", "ZQBauer"), admin));
        assertTrue(!check.hasNonNull("same"), check.toString());
        assertEquals("ZQBaumer", check.path("similar").get(0).path("name").asText());
        assertEquals("拼写接近", check.path("similar").get(0).path("reason").asText());

        assertEquals("BRAND_SIMILAR", code(createBrand("ZQBauer", " ", null)));
        assertEquals(0, jdbc.queryForObject("select count(*) from product_brand where brand_name = 'ZQBauer'", Integer.class));
        ok(createBrand("ZQBauer", "减速电机厂家", null));
        assertEquals(1, jdbc.queryForObject("select count(*) from product_brand where brand_name = 'ZQBauer'", Integer.class));
        String log = jdbc.queryForObject("select content from sys_log where operator_name = 'it_dedupe_admin' and operation = '确认不是同一品牌'",
                String.class);
        assertTrue(log.contains("减速电机厂家") && log.contains("ZQBaumer"), log);
    }

    @Test
    void brand_updateOtherFields_notBlocked_renameIs() throws Exception {
        brand("ZQBaumer");
        long bauer = brand("ZQBauer");
        ok(call(json(put(BRANDS + "/" + bauer), write(Map.of("brandName", "ZQBauer", "descriptionZh", "减速电机"))), admin));
        long other = brand("ZQ Xylotek");
        assertEquals("BRAND_SIMILAR", code(call(json(put(BRANDS + "/" + other), write(Map.of("brandName", "ZQBaumerr"))), admin)));
        assertEquals("BRAND_DUPLICATE", code(call(json(put(BRANDS + "/" + other),
                write(Map.of("brandName", "ZQ-Baumer", "distinctReason", "x"))), admin)));
    }

    @Test
    void brand_newAliasSameAsOtherBrand_rejected_oldAliasKept() throws Exception {
        brand("ZQ Voltaron");
        long other = brand("ZQ Xylotek");
        Map<String, Object> req = Map.of("brandName", "ZQ Xylotek", "aliases", List.of("ZQ-Voltaron"));
        assertEquals("BRAND_ALIAS_CONFLICT", code(call(json(put(BRANDS + "/" + other), write(req)), admin)));
        // 已经存在的老别名不拦，照常编辑
        jdbc.update("insert into product_brand_alias (tenant_id, brand_id, alias, alias_key) values (0, ?, 'ZQ-Voltaron', 'zq-voltaron')", other);
        ok(call(json(put(BRANDS + "/" + other), write(req)), admin));
    }

    // ---------------------------------------------------------------- 品类

    @Test
    void category_sameUnderSameParent_rejected_otherParentAllowed() throws Exception {
        category(drive, "zq_servo", "ZQ Servo Motors", "仝己伺服电机");
        JsonNode zh = createCategory(drive, "zq_servo2", "ZQ Totally Else", "仝己伺服电机", "x");
        assertEquals("CATEGORY_DUPLICATE", code(zh));
        assertTrue(zh.path("message").asText().contains("仝己运动"), zh.toString());
        assertEquals("CATEGORY_DUPLICATE", code(createCategory(drive, "zq_servo2", "ZQ Servo-Motors", "仝己别的", "x")));
        ok(createCategory(fluid, "zq_servo2", "ZQ Servo Motors", "仝己伺服电机", null));
    }

    @Test
    void category_similar_needsReason() throws Exception {
        category(drive, "zq_servo", "ZQ Servo Motors", "仝己伺服电机");
        JsonNode check = ok(call(get(CATEGORIES + "/similar").param("nameZh", "交流仝己伺服电机")
                .param("parentId", String.valueOf(drive)), admin));
        assertEquals("中文名包含", check.path("similar").get(0).path("reason").asText());
        assertEquals("CATEGORY_SIMILAR", code(createCategory(drive, "zq_ac", "Brushless AC Unit", "交流仝己伺服电机", null)));
        ok(createCategory(drive, "zq_ac", "Brushless AC Unit", "交流仝己伺服电机", "只放交流的"));
    }

    @Test
    void category_disabledCounts_deletedDoesNot_moveIsChecked() throws Exception {
        long servo = category(drive, "zq_servo", "ZQ Servo Motors", "仝己伺服电机");
        long elsewhere = category(fluid, "zq_servo3", "ZQ Servo Motors", "仝己伺服电机");
        Map<String, Object> move = Map.of("parentId", drive, "categoryCode", "zq_servo3", "categoryName", "ZQ Servo Motors",
                "categoryNameZh", "仝己伺服电机");
        assertEquals("CATEGORY_DUPLICATE", code(call(json(put(CATEGORIES + "/" + elsewhere), write(move)), admin)), "换上级也查");

        jdbc.update("update product_category set status = 0 where id = ?", servo);
        JsonNode r = createCategory(drive, "zq_servo2", "ZQ Servo Motors", "仝己伺服电机", null);
        assertEquals("CATEGORY_DUPLICATE", code(r));
        assertTrue(r.path("message").asText().contains("已停用"), r.toString());

        jdbc.update("update product_category set deleted_at = now() where id = ?", servo);
        ok(createCategory(drive, "zq_servo2", "ZQ Servo Motors", "仝己伺服电机", null));
    }

    // ---------------------------------------------------------------- 候选审核、并入

    private long candidate(String brandText, String mpn) throws Exception {
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("brand", brandText);
        r.put("category", "仝己运动");
        r.put("confirmedModel", mpn);
        r.put("quantity", 1);
        r.put("unit", "个");
        r.put("description", mpn);
        r.put("descriptionEn", mpn);
        long c = customer("Dedupe Buyer", "Brazil");
        long id = ok(call(json(post(INQ), "{\"customerId\":" + c + ",\"source\":1,\"rawContent\":\"rfq\"}"), admin)).path("id").asLong();
        ok(call(json(post(INQ + "/" + id + "/confirm"), write(Map.of("rows", List.of(r)))), admin));
        return jdbc.queryForObject("select id from product_candidate where mpn_raw = ? and deleted_at is null", Long.class, mpn);
    }

    private long product(long brandId, String mpn) throws Exception {
        return ok(call(json(post("/api/v1/product/products"),
                write(Map.of("brandId", brandId, "categoryId", drive, "mpnRaw", mpn))), admin)).path("id").asLong();
    }

    private int aliasCount(long brandId) {
        return jdbc.queryForObject("select count(*) from product_brand_alias where brand_id = ?", Integer.class, brandId);
    }

    private JsonNode merge(long candidate, long product, Boolean brandAlias) throws Exception {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("productId", product);
        m.put("brandAlias", brandAlias);
        return call(json(post(CAND + "/" + candidate + "/merge"), write(m)), admin);
    }

    @Test
    void approve_newSimilarBrand_needsReason() throws Exception {
        brand("ZQ Schneidex Electric");
        long c = candidate("ZQ Schneidex", "ZQM-100");
        Map<String, Object> body = new LinkedHashMap<>(Map.of("brandMode", "NEW", "brandName", "ZQ Schneidex", "categoryId", drive));
        assertEquals("BRAND_SIMILAR", code(call(json(post(CAND + "/" + c + "/approve"), write(body)), admin)));
        assertEquals(1, jdbc.queryForObject("select status from product_candidate where id = ?", Integer.class, c), "仍待审核");
        body.put("brandDistinctReason", "两家公司");
        ok(call(json(post(CAND + "/" + c + "/approve"), write(body)), admin));
    }

    /** BUS-125：候选建档后，它的品牌写法的素材马上归到商品，不用等重启 */
    @Test
    void approve_rekeysMediaOfCandidateBrandText() throws Exception {
        long brand = brand("ZQRekey");
        long c = candidate("ZQRekey ZQRekey", "ZQR-100");
        jdbc.update("update product_candidate set brand_id = ?, ai_brand = 1 where id = ?", brand, c);
        jdbc.update("insert into media_item (tenant_id, asset_key, brand, model, source_table, source_id) "
                + "values (9, 'zqrekey zqrekey zqr-100', 'ZQRekey ZQRekey', 'ZQR-100', 'biz_attachment', 931)");
        try {
            ok(call(json(post(CAND + "/" + c + "/approve"), write(Map.of("brandMode", "EXISTING", "brandId", brand, "categoryId", drive,
                    "lifecycleStatus", 1))), admin));
            assertEquals("zqrekey zqr-100", jdbc.queryForObject("select asset_key from media_item where source_id = 931 and deleted_at is null", String.class));
        } finally {
            jdbc.update("delete from media_item where source_id = 931 and tenant_id = 9");
        }
    }

    @Test
    void pendingBrand_createSimilar_needsReason() throws Exception {
        brand("ZQ Schneidex Electric");
        candidate("ZQ Schneidex", "ZQM-101");
        assertEquals("BRAND_SIMILAR", code(call(json(post(PENDING + "/brand"),
                write(Map.of("pendingKey", "zq schneidex", "brand", Map.of("brandName", "ZQ Schneidex")))), admin)));
        ok(call(json(post(PENDING + "/brand"), write(Map.of("pendingKey", "zq schneidex",
                "brand", Map.of("brandName", "ZQ Schneidex", "distinctReason", "两家公司")))), admin));
    }

    @Test
    void merge_unknownBrandText_mustAnswer_yesAddsAlias() throws Exception {
        long ls = brand("ZQ Electric");
        long target = product(ls, "ZQM-200");
        long c = candidate("ZQ INDUSTRIAL SYSTEMS", "ZQM-200A");
        assertEquals("CANDIDATE_BRAND_CONFIRM_REQUIRED", code(merge(c, target, null)));
        assertEquals(1, jdbc.queryForObject("select status from product_candidate where id = ?", Integer.class, c), "仍待审核");
        ok(merge(c, target, true));
        assertEquals("ZQ INDUSTRIAL SYSTEMS",
                jdbc.queryForObject("select alias from product_brand_alias where brand_id = ?", String.class, ls));
    }

    @Test
    void merge_candidateMarkedOthersByAi_isAskedToo() throws Exception {
        long ls = brand("ZQ Electric");
        long target = product(ls, "ZQM-200");
        long c = candidate("ZQ INDUSTRIAL SYSTEMS", "ZQM-200E");
        jdbc.update("update product_candidate set brand_id = (select id from product_brand where brand_name = 'Others' and deleted_at is null)"
                + " where id = ?", c);
        assertEquals("CANDIDATE_BRAND_CONFIRM_REQUIRED", code(merge(c, target, null)));
        ok(merge(c, target, true));
        assertEquals(1, aliasCount(ls));
    }

    @Test
    void addAlias_toExistingBrand_rejectsOtherBrandsName() throws Exception {
        long b = brand("ZQ Electric");
        brand("ZQ Voltaron");
        ok(call(json(post(BRANDS + "/" + b + "/aliases"), write(Map.of("alias", "ZQ Elec"))), admin));
        assertEquals(1, aliasCount(b));
        assertEquals("BRAND_ALIAS_CONFLICT", code(call(json(post(BRANDS + "/" + b + "/aliases"), write(Map.of("alias", "ZQ-Voltaron"))), admin)));
    }

    @Test
    void merge_answerNo_addsNoAlias() throws Exception {
        long b = brand("ZQ Electric");
        long target = product(b, "ZQM-200");
        ok(merge(candidate("ZQ Wrongbrand", "ZQM-200B"), target, false));
        assertEquals(0, aliasCount(b));
    }

    @Test
    void merge_aliasConflict_rollsBack() throws Exception {
        brand("ZQ Voltaron");
        long b = brand("ZQ Electric");
        long target = product(b, "ZQM-200");
        long c = candidate("ZQ-Voltaron", "ZQM-200C");
        assertEquals("BRAND_ALIAS_CONFLICT", code(merge(c, target, true)));
        assertEquals(1, jdbc.queryForObject("select status from product_candidate where id = ?", Integer.class, c), "并入一起回滚");
    }

    @Test
    void merge_knownBrandOrOthers_notAsked() throws Exception {
        long b = brand("ZQ Electric");
        long target = product(b, "ZQM-200");
        ok(merge(candidate("ZQ Electric", "ZQM-200D"), target, null));

        Long others = jdbc.queryForObject("select id from product_brand where brand_name = 'Others' and deleted_at is null", Long.class);
        long inOthers = product(others, "ZQM-300");
        ok(merge(candidate("ZQ Nobody", "ZQM-300A"), inOthers, null));
        assertEquals(0, jdbc.queryForObject("select count(*) from product_brand_alias where alias = 'ZQ Nobody'", Integer.class));
    }
}
