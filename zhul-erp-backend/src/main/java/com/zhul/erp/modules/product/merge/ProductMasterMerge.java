package com.zhul.erp.modules.product.merge;

import com.zhul.erp.modules.media.service.MediaIndexer;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * 已建档商品合并时搬资料（openspec product-merge-archived D1–D3）。商品是平台共享数据，各公司的资料一起搬，
 * SQL 有意不带租户条件（与改单据引用一致）；在调用方事务内执行，调用方已锁两个商品。
 */
@Component
@RequiredArgsConstructor
public class ProductMasterMerge {

    private final NamedParameterJdbcTemplate jdbc;

    /** 一类资料：两边条数、会搬过去的条数（按类别合计） */
    public record Line(String label, long fromCount, long toCount, long moving) {
    }

    /** 规格以主商品为准的差异 */
    public record SpecDiff(String label, String fromValue, String toValue) {
    }

    /** 独立站上两边都已上线的站点名称（不能合并） */
    public List<String> bothLive(Long from, Long to) {
        return jdbc.queryForList("SELECT DISTINCT COALESCE(NULLIF(s.name, ''), s.url) FROM website_product a"
                + " JOIN website_product b ON b.site_id = a.site_id AND b.product_id = :to AND b.deleted_at IS NULL"
                + " LEFT JOIN website_site s ON s.id = a.site_id"
                + " WHERE a.product_id = :from AND a.deleted_at IS NULL AND " + live("a") + " AND " + live("b"), p(from, to), String.class);
    }

    /** 合并检查：各类资料的条数与会搬过去的条数 */
    public List<Line> preview(Long from, Long to) {
        Map<String, long[]> sum = new LinkedHashMap<>();
        for (ProductMasterTables.Entry e : ProductMasterTables.ENTRIES) {
            long[] x = sum.computeIfAbsent(e.label(), k -> new long[3]);
            x[0] += count(e, from);
            x[1] += count(e, to);
            x[2] += e.mode() == ProductMasterTables.ALL ? count(e, from)
                    : jdbc.queryForObject("SELECT COUNT(*) FROM `" + e.table() + "` s WHERE s.product_id = :from" + liveCond(e, "s")
                    + " AND NOT EXISTS (SELECT 1 FROM `" + e.table() + "` d WHERE " + match(e) + ")", p(from, to), Long.class);
        }
        return sum.entrySet().stream().map(x -> new Line(x.getKey(), x.getValue()[0], x.getValue()[1], x.getValue()[2])).toList();
    }

    /** 两边都有、值不同的规格项（以主商品为准） */
    public List<SpecDiff> specDiffs(Long from, Long to) {
        return jdbc.query("SELECT COALESCE(NULLIF(s.spec_label, ''), s.spec_key) AS label, s.spec_value AS fv, d.spec_value AS tv"
                        + " FROM product_specification s JOIN product_specification d ON d.product_id = :to AND d.tenant_id = s.tenant_id"
                        + " AND d.lang <=> s.lang AND d.spec_key = s.spec_key AND d.deleted_at IS NULL"
                        + " WHERE s.product_id = :from AND s.deleted_at IS NULL AND NOT (s.spec_value <=> d.spec_value)"
                        + " ORDER BY s.sort_order, s.id", p(from, to),
                (rs, i) -> new SpecDiff(rs.getString("label"), rs.getString("fv"), rs.getString("tv")));
    }

    /** 本公司素材库里两个型号的素材条数 */
    public long[] media(String fromKey, String toKey, int tenantId) {
        String sql = "SELECT COUNT(*) FROM media_item WHERE tenant_id = :t AND asset_key = :k AND deleted_at IS NULL";
        return new long[] {
                jdbc.queryForObject(sql, new MapSqlParameterSource("t", tenantId).addValue("k", fromKey), Long.class),
                jdbc.queryForObject(sql, new MapSqlParameterSource("t", tenantId).addValue("k", toKey), Long.class)};
    }

    /**
     * 搬资料：发品任务与独立站页面先关掉冲突的原商品行，再按清单改指向；图片主图只留主商品的；关联型号指向原商品的改指主商品；
     * 素材库按品牌型号改归。返回 表名 → 搬过去的条数（写进合并记录）。
     */
    public Map<String, Integer> apply(Long from, Long to, String fromBrand, String fromModel, String toBrand, String toModel) {
        MapSqlParameterSource p = p(from, to);
        LocalDateTime now = LocalDateTime.now();
        Map<String, Integer> moved = new LinkedHashMap<>();
        // 发品任务：两边同平台同站点都有的，原商品的取消
        int closedTasks = jdbc.update("UPDATE listing_task s JOIN listing_task d ON d.product_id = :to AND d.tenant_id = s.tenant_id"
                + " AND d.platform = s.platform AND d.site_id <=> s.site_id"
                + " SET s.status = 3, s.cancel_reason = '商品已合并', s.update_time = :now"
                + " WHERE s.product_id = :from AND s.status <> 3", p.addValue("now", now));
        // 独立站页面：两边同站点都有的，原商品的关闭（都已上线的在检查阶段已拒绝）
        int closedPages = jdbc.update("UPDATE website_product s JOIN website_product d ON d.product_id = :to AND d.site_id = s.site_id"
                + " SET s.deleted_at = :now, s.update_time = :now WHERE s.product_id = :from AND s.deleted_at IS NULL", p);
        // 图片：主商品已有主图时，搬过去的不再是主图
        jdbc.update("UPDATE product_media s JOIN product_media d ON d.product_id = :to AND d.tenant_id = s.tenant_id"
                + " AND d.is_main = 1 AND d.deleted_at IS NULL SET s.is_main = 0 WHERE s.product_id = :from AND s.is_main = 1", p);
        for (ProductMasterTables.Entry e : ProductMasterTables.ENTRIES) {
            int n = e.mode() == ProductMasterTables.ALL
                    ? jdbc.update("UPDATE `" + e.table() + "` SET product_id = :to WHERE product_id = :from", p)
                    : jdbc.update("UPDATE `" + e.table() + "` s LEFT JOIN `" + e.table() + "` d ON " + match(e)
                    + " SET s.product_id = :to WHERE s.product_id = :from AND d.id IS NULL", p);
            if (n > 0) {
                moved.merge(e.table(), n, Integer::sum);
            }
        }
        int related = jdbc.update("UPDATE product_relationship SET related_product_id = :to WHERE related_product_id = :from", p);
        if (related > 0) {
            moved.put("product_relationship.related_product_id", related);
        }
        if (closedTasks > 0) {
            moved.put("listing_task.closed", closedTasks);
        }
        if (closedPages > 0) {
            moved.put("website_product.closed", closedPages);
        }
        // 搬过来的发品任务按主商品的品牌型号归素材
        jdbc.update("UPDATE listing_task SET asset_key = :toKey WHERE product_id = :to AND asset_key = :fromKey",
                p.addValue("toKey", MediaIndexer.key(toBrand, toModel)).addValue("fromKey", MediaIndexer.key(fromBrand, fromModel)));
        // 素材：同一份素材两边都有的（唯一键 uk_source_asset）留主商品那行，原商品那行移出（BUS-125：原先整条更新会撞唯一键）；
        // 原商品的其他写法由合并后的 MediaRekey 改归
        MapSqlParameterSource mp = new MapSqlParameterSource("toKey", MediaIndexer.key(toBrand, toModel)).addValue("brand", toBrand)
                .addValue("model", toModel).addValue("now", now).addValue("fromKey", MediaIndexer.key(fromBrand, fromModel));
        int media = jdbc.update("UPDATE media_item s LEFT JOIN media_item d ON d.tenant_id = s.tenant_id AND d.source_table = s.source_table"
                + " AND d.source_id = s.source_id AND d.asset_key = :toKey"
                + " SET s.asset_key = :toKey, s.brand = :brand, s.model = :model, s.update_time = :now"
                + " WHERE s.asset_key = :fromKey AND d.id IS NULL", mp);
        jdbc.update("UPDATE media_item SET deleted_at = :now, update_time = :now WHERE asset_key = :fromKey AND deleted_at IS NULL", mp);
        if (media > 0) {
            moved.put("media_item", media);
        }
        return moved;
    }

    /** 按类别合计搬过去的条数（合并记录展示用） */
    public static Map<String, Integer> byLabel(Map<String, Integer> moved) {
        Map<String, String> labels = ProductMasterTables.ENTRIES.stream()
                .collect(Collectors.toMap(ProductMasterTables.Entry::table, ProductMasterTables.Entry::label, (a, b) -> a));
        Map<String, Integer> out = new LinkedHashMap<>();
        moved.forEach((t, n) -> {
            if (labels.containsKey(t)) {
                out.merge(labels.get(t), n, Integer::sum);
            } else if ("media_item".equals(t)) {
                out.merge("素材", n, Integer::sum);
            }
        });
        return out;
    }

    private long count(ProductMasterTables.Entry e, Long id) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM `" + e.table() + "` s WHERE s.product_id = :id" + liveCond(e, "s"),
                new MapSqlParameterSource("id", id), Long.class);
    }

    /** 目标行 d 与原商品行 s 同组：唯一键连已删除的也算，其余只算未删除的 */
    private static String match(ProductMasterTables.Entry e) {
        List<String> parts = new ArrayList<>();
        parts.add("d.product_id = :to");
        e.keys().forEach(k -> parts.add("d.`" + k + "` <=> s.`" + k + "`"));
        if (!e.unique() && e.soft()) {
            parts.add("d.deleted_at IS NULL");
        }
        return String.join(" AND ", parts);
    }

    private static String liveCond(ProductMasterTables.Entry e, String alias) {
        return e.soft() ? " AND " + alias + ".deleted_at IS NULL" : "";
    }

    /** 已上线：有上线链接 */
    private static String live(String alias) {
        return alias + ".live_urls IS NOT NULL AND JSON_LENGTH(" + alias + ".live_urls) > 0";
    }

    private static MapSqlParameterSource p(Long from, Long to) {
        return new MapSqlParameterSource("from", from).addValue("to", to);
    }
}
