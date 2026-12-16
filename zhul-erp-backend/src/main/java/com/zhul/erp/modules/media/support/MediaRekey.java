package com.zhul.erp.modules.media.support;

import com.zhul.erp.modules.media.service.MediaIndexer;
import com.zhul.erp.modules.media.service.MediaIndexer.ModelRef;
import com.zhul.erp.modules.product.support.MpnNormalizer;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 把素材库已有的行改归到规范型号（BUS-125）：应用启动时、商品合并、品牌补别名后各跑一次，
 * 候选审核通过、并入后只处理那些型号；已是规范型号的不动，重复执行无副作用。
 * <p>
 * 规范型号只取决于共享商品库，各公司相同，所以按归并键跨租户处理；改键时按（租户、来源表、来源记录）对上同一份素材，
 * 不会把一家公司的素材并到另一家。同一份素材在规范型号下已有一行的（唯一键 uk_source_asset），保留那一行：
 * 它已移出而旧行还在用时先恢复它，旧行移出。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class MediaRekey {

    private final NamedParameterJdbcTemplate jdbc;
    private final MediaKeys keys;

    /** 返回改归的素材行数 */
    public int rekeyAll() {
        return rekey(refs());
    }

    /** 只处理这些型号（按归一化型号比较）的素材 */
    public int rekeyModels(Collection<String> models) {
        Set<String> mpns = models.stream().map(MpnNormalizer::normalize).collect(Collectors.toSet());
        return rekey(refs().stream().filter(r -> mpns.contains(MpnNormalizer.normalize(r.model()))).toList());
    }

    /** 一个商品改了品牌或型号：原品牌型号下的素材改归新的 */
    public int rekeyProduct(String fromBrand, String fromModel, String toBrand, String toModel) {
        return move(Map.of(MediaIndexer.key(fromBrand, fromModel), new ModelRef(toBrand.trim(), toModel.trim())));
    }

    private List<ModelRef> refs() {
        return jdbc.query("SELECT asset_key, MIN(brand) brand, MIN(model) model FROM media_item GROUP BY asset_key",
                (rs, i) -> new ModelRef(rs.getString("brand"), rs.getString("model")));
    }

    private int rekey(List<ModelRef> refs) {
        return move(keys.canonicalAll(refs));
    }

    /** 原归并键 → 目标型号，逐个改归 */
    private int move(Map<String, ModelRef> canonical) {
        LocalDateTime now = LocalDateTime.now();
        int moved = 0;
        for (Map.Entry<String, ModelRef> e : canonical.entrySet()) {
            String from = e.getKey();
            ModelRef to = e.getValue();
            if (from.equals(to.assetKey())) {
                continue;
            }
            MapSqlParameterSource p = new MapSqlParameterSource("from", from).addValue("to", to.assetKey())
                    .addValue("brand", to.brand()).addValue("model", to.model()).addValue("now", now);
            jdbc.update("UPDATE media_item d JOIN media_item s ON s.tenant_id = d.tenant_id AND s.source_table = d.source_table"
                    + " AND s.source_id = d.source_id AND s.asset_key = :from AND s.deleted_at IS NULL"
                    + " SET d.deleted_at = NULL, d.update_time = :now WHERE d.asset_key = :to AND d.deleted_at IS NOT NULL", p);
            moved += jdbc.update("UPDATE media_item s LEFT JOIN media_item d ON d.tenant_id = s.tenant_id AND d.source_table = s.source_table"
                    + " AND d.source_id = s.source_id AND d.asset_key = :to"
                    + " SET s.asset_key = :to, s.brand = :brand, s.model = :model, s.update_time = :now"
                    + " WHERE s.asset_key = :from AND d.id IS NULL", p);
            jdbc.update("UPDATE media_item SET deleted_at = :now, update_time = :now WHERE asset_key = :from AND deleted_at IS NULL", p);
        }
        if (moved > 0) {
            log.info("素材改归规范型号，rows={}", moved);
        }
        return moved;
    }
}
