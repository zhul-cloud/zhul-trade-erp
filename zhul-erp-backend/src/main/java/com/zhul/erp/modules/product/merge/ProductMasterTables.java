package com.zhul.erp.modules.product.merge;

import java.util.List;
import java.util.Map;

/**
 * 商品资料表登记处（openspec product-merge-archived D1）：已建档商品合并时，带 product_id 的资料表按这里的方式搬到主商品。
 * 单据明细表登记在 {@link com.zhul.erp.modules.product.support.DocumentProductTables}；两边都没有登记、也不在
 * {@link #EXCLUDED} 写明理由的表，ProductMasterTablesContractTest 失败（做法同 TenantTables）。
 */
public final class ProductMasterTables {

    private ProductMasterTables() {
    }

    /** 全部搬到主商品 */
    public static final int ALL = 1;
    /** 按 keys 分组：主商品这一组没有就搬过去，有就以主商品为准（原商品的留在原商品上，随原商品失效） */
    public static final int GROUP = 2;

    /**
     * 一张资料表。
     *
     * @param label  合并检查里的资料类别（同类别的表合在一起显示）
     * @param mode   {@link #ALL} 或 {@link #GROUP}
     * @param keys   GROUP 时的分组列（不含 product_id）；空表示一个商品只有一组
     * @param unique 分组列 + product_id 是唯一键：判断主商品有没有时连已删除的行也算（否则撞唯一键）
     * @param soft   有 deleted_at 列：统计条数只算未删除的
     */
    public record Entry(String table, String label, int mode, List<String> keys, boolean unique, boolean soft) {
    }

    private static Entry all(String table, String label) {
        return new Entry(table, label, ALL, List.of(), false, true);
    }

    private static Entry group(String table, String label, boolean unique, String... keys) {
        return new Entry(table, label, GROUP, List.of(keys), unique, true);
    }

    public static final String MEDIA = "图片与视频";
    public static final String SPEC = "规格";
    public static final String LISTING = "发品任务";
    public static final String WEBSITE = "独立站页面";

    public static final List<Entry> ENTRIES = List.of(
            all("product_media", MEDIA),
            group("product_video_task", MEDIA, true, "tenant_id"),
            all("product_document", "文档"),
            all("product_faq", "FAQ"),
            all("product_keyword", "关键词"),
            all("product_keyword_use", "关键词"),
            all("product_platform_keyword", "关键词"),
            all("product_application", "应用场景"),
            all("product_relationship", "关联型号"),
            all("product_listing_price", "平台参考价"),
            group("product_specification", SPEC, false, "tenant_id", "lang", "spec_key"),
            group("product_seo", "SEO、多语言", true, "tenant_id", "lang"),
            group("product_seo_faq", "SEO、多语言", false, "tenant_id", "lang"),
            new Entry("product_locale", "SEO、多语言", GROUP, List.of("lang"), true, false),
            group("product_platform_content", "平台内容", true, "tenant_id", "platform", "lang"),
            group("product_logistics", "物流与报关", true, "tenant_id"),
            group("product_customs", "物流与报关", true, "tenant_id"),
            group("product_reference_price", "参考价", true, "tenant_id"),
            group("product_fact_task", "资料任务", true),
            group("product_fact_note", "资料任务", false, "tenant_id"),
            group("product_content_task", "资料任务", true, "tenant_id"),
            all("product_content_import", "资料记录"),
            all("product_content_ai_job", "资料记录"),
            group("product_marketing_skip", "发品设置", true, "tenant_id", "platform"),
            all("product_candidate", "候选记录"),
            // 两边都有的：发品任务关闭原商品的，独立站页面原商品的没上线就关闭、都上线不能合并（D3）
            group("listing_task", LISTING, true, "tenant_id", "platform", "site_id"),
            group("website_product", WEBSITE, true, "site_id"));

    /** 带 product_id 但合并时不按资料表搬的表 */
    public static final Map<String, String> EXCLUDED = Map.of(
            "product_order_code", "订货号：合并时由 ProductOrderCodes 补到主商品");

    /** 库存表由 InventoryMerge 处理（见 DocumentProductTables.NOT_DOCUMENT 中 inv_ 开头的表） */
    public static boolean inventory(String table) {
        return table.startsWith("inv_");
    }
}
