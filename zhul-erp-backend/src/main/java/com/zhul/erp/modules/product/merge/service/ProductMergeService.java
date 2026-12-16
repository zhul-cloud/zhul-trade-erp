package com.zhul.erp.modules.product.merge.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.inquiry.support.CurrentUserResolver;
import com.zhul.erp.modules.product.constants.ProductConstants;
import com.zhul.erp.modules.product.entity.ProductDO;
import com.zhul.erp.modules.product.merge.entity.ProductMergeDO;
import com.zhul.erp.modules.product.merge.repository.ProductMergeMapper;
import com.zhul.erp.modules.product.repository.ProductMapper;
import com.zhul.erp.modules.product.support.DocumentProductTables;
import com.zhul.erp.modules.product.support.ProductOrderCodes;
import com.zhul.erp.modules.product.content.support.MarketingChangedEvent;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

import com.zhul.erp.modules.product.merge.dto.ProductMergeCheckVO;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * 商品合并与单据引用统计（spec product/product「商品合并」、product/product-candidate「候选审核」）。
 * 单据明细表按 {@link DocumentProductTables} 登记的清单处理。商品是平台共享数据，合并要把各家公司单据上的引用一起改掉，
 * 所以这里的 SQL 有意不带租户条件（JdbcTemplate 不经租户拦截器），只按 product_id 定位。
 * 须在调用方事务内执行。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ProductMergeService {

    private final com.zhul.erp.modules.inventory.service.InventoryMerge inventoryMerge;
    private final NamedParameterJdbcTemplate jdbc;
    private final com.zhul.erp.modules.media.support.MediaRekey mediaRekey;
    private final ProductMapper productMapper;
    private final ProductMergeMapper mergeMapper;
    private final ProductOrderCodes orderCodes;
    private final CurrentUserResolver currentUser;
    private final ObjectMapper objectMapper;
    private final ApplicationEventPublisher events;
    private final com.zhul.erp.modules.product.merge.ProductMasterMerge master;
    private final com.zhul.erp.modules.inquiry.support.InquiryLookups lookups;

    /** 一个商品被各类单据明细引用的条数（按登记顺序，只列大于 0 的），键为单据类型名称 */
    public Map<String, Long> references(Long productId) {
        return references(List.of(productId)).getOrDefault(productId, Map.of());
    }

    /** 批量统计：商品 ID → (单据类型名称 → 条数) */
    public Map<Long, Map<String, Long>> references(Collection<Long> productIds) {
        List<Long> ids = productIds.stream().filter(Objects::nonNull).distinct().toList();
        Map<Long, Map<String, Long>> out = new HashMap<>();
        if (ids.isEmpty()) {
            return out;
        }
        for (DocumentProductTables.Entry e : DocumentProductTables.ENTRIES) {
            jdbc.query("SELECT product_id, COUNT(*) AS n FROM `" + e.table() + "` WHERE product_id IN (:ids) AND deleted_at IS NULL"
                            + " GROUP BY product_id", new MapSqlParameterSource("ids", ids),
                    rs -> {
                        out.computeIfAbsent(rs.getLong("product_id"), k -> new LinkedHashMap<>())
                                .put(e.label(), rs.getLong("n"));
                    });
        }
        return out;
    }

    /** 是否已被销售订单及之后的单据引用（这时候选不能驳回） */
    public boolean usedByOrders(Long productId) {
        for (DocumentProductTables.Entry e : DocumentProductTables.ENTRIES) {
            if (!e.afterOrder()) {
                continue;
            }
            Long n = jdbc.queryForObject("SELECT COUNT(*) FROM `" + e.table() + "` WHERE product_id = :id AND deleted_at IS NULL",
                    new MapSqlParameterSource("id", productId), Long.class);
            if (n != null && n > 0) {
                return true;
            }
        }
        return false;
    }

    /**
     * 把 fromId 并入 toId：各明细表改指向主商品，原商品标已并入（品牌键改为 ~ID 让出唯一键），订货号补到主商品，
     * 写合并记录。主商品必须已建档，原商品必须是候选；合并不能撤销。返回各单据类型改指向的条数。
     */
    public Map<String, Long> merge(Long fromId, Long toId, String reason) {
        if (fromId == null || toId == null || fromId.equals(toId)) {
            throw new BizException("请选择要并入的商品");
        }
        // 固定按 ID 顺序加锁，避免两个合并互相等待
        ProductDO first = lock(Math.min(fromId, toId));
        ProductDO second = lock(Math.max(fromId, toId));
        ProductDO from = first.getId().equals(fromId) ? first : second;
        ProductDO to = first.getId().equals(toId) ? first : second;
        if (to.getDeletedAt() != null || !Objects.equals(to.getArchiveStatus(), ProductConstants.ARCHIVE_DONE)) {
            throw new BizException("只能并入已建档的商品");
        }
        if (!Objects.equals(from.getArchiveStatus(), ProductConstants.ARCHIVE_CANDIDATE)) {
            throw new BizException("只有候选商品可以并入其他商品");
        }
        return mergeCore(from, to, reason, ProductConstants.MERGE_CANDIDATE, null);
    }

    /** 单据引用改指向、库存转移、订货号补到主商品、原商品标已并入、写合并记录（两种合并共用；调用方已锁两个商品） */
    private Map<String, Long> mergeCore(ProductDO from, ProductDO to, String reason, int mergeType, String masterMoved) {
        Long fromId = from.getId();
        Long toId = to.getId();
        Map<String, Long> affected = new LinkedHashMap<>();
        Map<String, Integer> byTable = new LinkedHashMap<>();
        MapSqlParameterSource p = new MapSqlParameterSource().addValue("from", fromId).addValue("to", toId);
        for (DocumentProductTables.Entry e : DocumentProductTables.ENTRIES) {
            int n = jdbc.update("UPDATE `" + e.table() + "` SET product_id = :to WHERE product_id = :from", p);
            if (n > 0) {
                affected.merge(e.label(), (long) n, Long::sum);
                byTable.put(e.table(), n);
            }
        }
        // 库存：各租户在原商品上的余额转到主商品（同批次，预占一起转），写「商品合并」流水
        inventoryMerge.merge(fromId, toId, cut(label(from), 100));
        orderCodes.addAll(to.getId(), to.getBrandId(), orderCodes.codesOf(fromId));
        productMapper.update(null, new LambdaUpdateWrapper<ProductDO>()
                .eq(ProductDO::getId, fromId)
                .set(ProductDO::getArchiveStatus, ProductConstants.ARCHIVE_MERGED)
                .set(ProductDO::getMergedIntoId, toId)
                .set(ProductDO::getBrandKey, "~" + fromId)
                .set(ProductDO::getUpdateTime, LocalDateTime.now()));
        ProductMergeDO m = new ProductMergeDO();
        m.setTenantId(ProductConstants.PLATFORM_TENANT_ID);
        m.setFromProductId(fromId);
        m.setToProductId(toId);
        m.setMergeType(mergeType);
        m.setMasterMoved(masterMoved);
        m.setFromLabel(cut(label(from), 200));
        m.setAffected(json(byTable));
        m.setReason(cut(reason == null ? "" : reason.trim(), 200));
        Long operator = currentUser.resolve();
        m.setOperatorId(operator == null ? "sys" : String.valueOf(operator));
        Integer tenant = TenantContext.getTenantId();
        m.setOperatorTenantId(tenant == null ? 0 : tenant);
        mergeMapper.insert(m);
        // 素材：原商品的各种写法改归主商品（BUS-125），与合并在同一事务内；要用到上面这条合并记录里的原品牌写法
        mediaRekey.rekeyAll();
        log.info("商品合并，fromId={}, toId={}, affected={}", fromId, toId, byTable);
        // 候选的视频任务按主商品进入发品任务（openspec listing-video-entry）
        events.publishEvent(new MarketingChangedEvent(null, List.of(toId)));
        return affected;
    }

    // ---------------------------------------------------------------- 已建档商品合并（openspec product-merge-archived）

    /** 合并前检查：两边单据引用、库存、资料与处理方式、规格差异、不能合并的原因（只读） */
    public ProductMergeCheckVO check(Long fromId, Long toId) {
        ProductDO from = active(fromId);
        ProductDO to = active(toId);
        ProductMergeCheckVO vo = new ProductMergeCheckVO();
        Map<Long, ProductMergeCheckVO.Brief> briefs = briefs(List.of(fromId, toId));
        vo.setFrom(briefs.get(fromId));
        vo.setTo(briefs.get(toId));
        int tenant = currentTenant();
        MapSqlParameterSource p = new MapSqlParameterSource("from", fromId).addValue("to", toId).addValue("t", tenant);
        List<ProductMergeCheckVO.DocLine> docs = new ArrayList<>();
        for (DocumentProductTables.Entry e : DocumentProductTables.ENTRIES) {
            Map<String, Object> r = jdbc.queryForMap("SELECT"
                    + " COALESCE(SUM(product_id = :from AND tenant_id = :t), 0) AS fo, COALESCE(SUM(product_id = :from AND tenant_id <> :t), 0) AS fx,"
                    + " COALESCE(SUM(product_id = :to AND tenant_id = :t), 0) AS tob, COALESCE(SUM(product_id = :to AND tenant_id <> :t), 0) AS tx"
                    + " FROM `" + e.table() + "` WHERE product_id IN (:from, :to) AND deleted_at IS NULL", p);
            ProductMergeCheckVO.DocLine d = new ProductMergeCheckVO.DocLine();
            d.setLabel(e.label());
            d.setFromOwn(((Number) r.get("fo")).longValue());
            d.setFromOther(((Number) r.get("fx")).longValue());
            d.setToOwn(((Number) r.get("tob")).longValue());
            d.setToOther(((Number) r.get("tx")).longValue());
            if (d.getFromOwn() + d.getFromOther() + d.getToOwn() + d.getToOther() > 0) {
                docs.add(d);
            }
        }
        vo.setDocs(docs);
        String stock = "SELECT COALESCE(SUM(on_hand), 0) FROM inv_balance WHERE tenant_id = :t AND product_id = :id";
        vo.setFromStock(jdbc.queryForObject(stock, new MapSqlParameterSource("t", tenant).addValue("id", fromId), java.math.BigDecimal.class));
        vo.setToStock(jdbc.queryForObject(stock, new MapSqlParameterSource("t", tenant).addValue("id", toId), java.math.BigDecimal.class));
        List<ProductMergeCheckVO.MasterLine> lines = new ArrayList<>();
        for (var l : master.preview(fromId, toId)) {
            if (l.fromCount() == 0 && l.toCount() == 0) {
                continue;
            }
            lines.add(masterLine(l.label(), l.fromCount(), l.toCount(), l.moving()));
        }
        long[] media = master.media(com.zhul.erp.modules.media.service.MediaIndexer.key(vo.getFrom().getBrandName(), from.getMpnRaw()),
                com.zhul.erp.modules.media.service.MediaIndexer.key(vo.getTo().getBrandName(), to.getMpnRaw()), tenant);
        if (media[0] + media[1] > 0) {
            ProductMergeCheckVO.MasterLine m = new ProductMergeCheckVO.MasterLine();
            m.setLabel("本公司素材");
            m.setFromCount(media[0]);
            m.setToCount(media[1]);
            m.setMoving(media[0]);
            m.setAction(media[0] > 0 ? "改归到保留的型号" : "—");
            lines.add(m);
        }
        vo.setMaster(lines);
        vo.setSpecDiffs(master.specDiffs(fromId, toId).stream().map(x -> {
            ProductMergeCheckVO.SpecDiff d = new ProductMergeCheckVO.SpecDiff();
            d.setLabel(x.label());
            d.setFromValue(x.fromValue());
            d.setToValue(x.toValue());
            return d;
        }).toList());
        vo.setBlocks(blocks(from, to));
        return vo;
    }

    /**
     * 已建档商品并入另一个已建档商品：单据引用、库存、订货号同候选并入；资料按 ProductMasterTables 搬到主商品，素材库改归，
     * 冲突的发品任务与独立站页面关闭原商品的。事务边界：以上全部与合并记录在同一本地事务内；按 ID 顺序锁两个商品。
     */
    @org.springframework.transaction.annotation.Transactional(rollbackFor = Exception.class)
    public Map<String, Long> mergeArchived(Long fromId, Long toId, String reason) {
        if (fromId == null || toId == null || fromId.equals(toId)) {
            throw new BizException("请选择另一个商品作为保留的商品");
        }
        ProductDO first = lock(Math.min(fromId, toId));
        ProductDO second = lock(Math.max(fromId, toId));
        ProductDO from = first.getId().equals(fromId) ? first : second;
        ProductDO to = first.getId().equals(toId) ? first : second;
        List<String> blocks = blocks(from, to);
        if (!blocks.isEmpty()) {
            throw new BizException(String.join("；", blocks));
        }
        Map<Long, ProductMergeCheckVO.Brief> briefs = briefs(List.of(fromId, toId));
        ProductMergeCheckVO.Brief fb = briefs.get(fromId);
        ProductMergeCheckVO.Brief tb = briefs.get(toId);
        var diffs = master.specDiffs(fromId, toId);
        Map<String, Integer> moved = master.apply(fromId, toId, fb.getBrandName(), from.getMpnRaw(), tb.getBrandName(), to.getMpnRaw());
        Map<String, Object> masterMoved = new LinkedHashMap<>();
        masterMoved.put("moved", moved);
        masterMoved.put("specDiffs", diffs);
        return mergeCore(from, to, reason, ProductConstants.MERGE_ARCHIVED, json(masterMoved));
    }

    /** 已并入商品的合并记录（最近一次），没有时为 null */
    public com.zhul.erp.modules.product.merge.dto.ProductMergeInfoVO info(ProductDO p) {
        if (!Objects.equals(p.getArchiveStatus(), ProductConstants.ARCHIVE_MERGED) || p.getMergedIntoId() == null) {
            return null;
        }
        ProductMergeDO m = mergeMapper.selectOne(new LambdaQueryWrapper<ProductMergeDO>()
                .eq(ProductMergeDO::getFromProductId, p.getId())
                .isNull(ProductMergeDO::getDeletedAt)
                .orderByDesc(ProductMergeDO::getId)
                .last("LIMIT 1"));
        com.zhul.erp.modules.product.merge.dto.ProductMergeInfoVO vo = new com.zhul.erp.modules.product.merge.dto.ProductMergeInfoVO();
        vo.setIntoId(p.getMergedIntoId());
        ProductMergeCheckVO.Brief into = briefs(List.of(p.getMergedIntoId())).get(p.getMergedIntoId());
        vo.setIntoModel(into == null ? null : into.getModel());
        if (m == null) {
            return vo;
        }
        vo.setMergedAt(m.getCreateTime());
        vo.setReason(m.getReason());
        if (m.getOperatorId() != null && m.getOperatorId().matches("\\d+")) {
            Long uid = Long.valueOf(m.getOperatorId());
            vo.setOperatorName(lookups.userNames(List.of(uid)).get(uid));
        }
        try {
            Map<String, Long> docs = new LinkedHashMap<>();
            Map<String, Number> byTable = objectMapper.readValue(Objects.requireNonNullElse(m.getAffected(), "{}"),
                    new com.fasterxml.jackson.core.type.TypeReference<Map<String, Number>>() { });
            byTable.forEach((t, n) -> docs.merge(DocumentProductTables.find(t).map(DocumentProductTables.Entry::label).orElse(t),
                    n.longValue(), Long::sum));
            vo.setDocs(docs);
            if (m.getMasterMoved() != null) {
                com.fasterxml.jackson.databind.JsonNode node = objectMapper.readTree(m.getMasterMoved());
                Map<String, Integer> moved = objectMapper.convertValue(node.path("moved"),
                        new com.fasterxml.jackson.core.type.TypeReference<Map<String, Integer>>() { });
                vo.setMaster(com.zhul.erp.modules.product.merge.ProductMasterMerge.byLabel(moved == null ? Map.of() : moved));
                vo.setSpecDiffs(objectMapper.convertValue(node.path("specDiffs"),
                        new com.fasterxml.jackson.core.type.TypeReference<List<ProductMergeCheckVO.SpecDiff>>() { }));
            }
        } catch (JsonProcessingException e) {
            log.warn("合并记录解析失败，mergeId={}", m.getId(), e);
        }
        return vo;
    }

    /** 不能合并的原因：只能合并两个已建档商品；两个都已在同一独立站上线 */
    private List<String> blocks(ProductDO from, ProductDO to) {
        List<String> out = new ArrayList<>();
        if (!Objects.equals(from.getArchiveStatus(), ProductConstants.ARCHIVE_DONE)) {
            out.add("只有已建档的商品可以合并到其他商品");
        }
        if (to.getDeletedAt() != null || !Objects.equals(to.getArchiveStatus(), ProductConstants.ARCHIVE_DONE)) {
            out.add("保留的商品要是已建档的商品");
        }
        for (String site : master.bothLive(from.getId(), to.getId())) {
            out.add("两个商品都已在 " + site + " 上线，请先下架其中一个");
        }
        return out;
    }

    private static ProductMergeCheckVO.MasterLine masterLine(String label, long from, long to, long moving) {
        ProductMergeCheckVO.MasterLine m = new ProductMergeCheckVO.MasterLine();
        m.setLabel(label);
        m.setFromCount(from);
        m.setToCount(to);
        m.setMoving(moving);
        boolean task = com.zhul.erp.modules.product.merge.ProductMasterTables.LISTING.equals(label)
                || com.zhul.erp.modules.product.merge.ProductMasterTables.WEBSITE.equals(label);
        if (from == 0) {
            m.setAction("—");
        } else if (moving == from) {
            m.setAction(task ? "转给保留的商品" : to > 0 ? "搬过去，共 " + (from + to) : "搬过去");
        } else if (moving == 0) {
            m.setAction(task ? "以保留的为准，关闭并入商品的" : "以保留的为准");
        } else {
            // 规格的冲突项在检查结果的 specDiffs 里逐项列出，这里只说补进多少
            m.setAction(task ? "转 " + moving + " 个，其余关闭"
                    : com.zhul.erp.modules.product.merge.ProductMasterTables.SPEC.equals(label) ? "补进 " + moving + " 项"
                    : "补进 " + moving + " 条，其余以保留的为准");
        }
        return m;
    }

    private Map<Long, ProductMergeCheckVO.Brief> briefs(List<Long> ids) {
        Map<Long, ProductMergeCheckVO.Brief> out = new HashMap<>();
        jdbc.query("SELECT p.id, COALESCE(NULLIF(p.mpn_display, ''), p.mpn_raw) AS model, b.brand_name, c.category_name, p.archive_status"
                        + " FROM product p LEFT JOIN product_brand b ON b.id = p.brand_id LEFT JOIN product_category c ON c.id = p.category_id"
                        + " WHERE p.id IN (:ids)", new MapSqlParameterSource("ids", ids),
                rs -> {
                    ProductMergeCheckVO.Brief b = new ProductMergeCheckVO.Brief();
                    b.setId(rs.getLong("id"));
                    b.setModel(rs.getString("model"));
                    b.setBrandName(rs.getString("brand_name"));
                    b.setCategoryName(rs.getString("category_name"));
                    b.setArchiveStatus(rs.getInt("archive_status"));
                    out.put(b.getId(), b);
                });
        return out;
    }

    private ProductDO active(Long id) {
        ProductDO p = id == null ? null : productMapper.selectById(id);
        if (p == null || p.getDeletedAt() != null) {
            throw new BizException("商品不存在");
        }
        return p;
    }

    private static int currentTenant() {
        Integer t = TenantContext.getTenantId();
        return t == null ? 0 : t;
    }

    /** 已并入的商品换成主商品，其余原样返回 */
    public Map<Long, Long> effective(Collection<Long> productIds) {
        List<Long> ids = productIds.stream().filter(Objects::nonNull).distinct().toList();
        Map<Long, Long> out = new HashMap<>();
        if (ids.isEmpty()) {
            return out;
        }
        productMapper.selectList(new LambdaQueryWrapper<ProductDO>()
                        .select(ProductDO::getId, ProductDO::getMergedIntoId)
                        .in(ProductDO::getId, ids))
                .forEach(x -> out.put(x.getId(), x.getMergedIntoId() != null ? x.getMergedIntoId() : x.getId()));
        return out;
    }

    private ProductDO lock(Long id) {
        ProductDO p = productMapper.selectOne(new LambdaQueryWrapper<ProductDO>().eq(ProductDO::getId, id).last("FOR UPDATE"));
        if (p == null) {
            throw new BizException("商品不存在");
        }
        return p;
    }

    private String json(Object o) {
        try {
            return objectMapper.writeValueAsString(o);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("合并记录序列化失败", e);
        }
    }

    private static String label(ProductDO p) {
        return (p.getBrandKey() == null ? "" : p.getBrandKey() + " / ") + p.getMpnRaw();
    }

    private static String cut(String s, int max) {
        return s.length() > max ? s.substring(0, max) : s;
    }
}
