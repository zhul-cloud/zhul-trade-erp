package com.zhul.erp.modules.product.service.impl;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.modules.product.constants.LifecycleStatus;
import com.zhul.erp.modules.product.constants.ProductConstants;
import com.zhul.erp.modules.product.constants.ProductErrorCodes;
import com.zhul.erp.modules.product.constants.RelationshipType;
import com.zhul.erp.modules.product.dto.CompletenessSummaryVO;
import com.zhul.erp.modules.product.dto.CompletenessVO;
import com.zhul.erp.modules.product.dto.ProductQuery;
import com.zhul.erp.modules.product.dto.ProductVO;
import com.zhul.erp.modules.product.dto.SaveProductRequest;
import com.zhul.erp.modules.product.entity.ProductBrandDO;
import com.zhul.erp.modules.product.entity.ProductCategoryDO;
import com.zhul.erp.modules.product.entity.ProductDO;
import com.zhul.erp.modules.product.entity.ProductRelationshipDO;
import com.zhul.erp.modules.product.entity.ProductSeriesDO;
import com.zhul.erp.modules.product.repository.CompletenessSql;
import com.zhul.erp.modules.product.repository.ProductBrandMapper;
import com.zhul.erp.modules.product.repository.ProductCategoryMapper;
import com.zhul.erp.modules.product.repository.ProductMapper;
import com.zhul.erp.modules.product.repository.ProductRelationshipMapper;
import com.zhul.erp.modules.product.repository.ProductSeriesMapper;
import com.zhul.erp.modules.product.service.ProductCompletenessService;
import com.zhul.erp.modules.product.service.ProductService;
import com.zhul.erp.modules.product.support.LikeUtils;
import com.zhul.erp.modules.product.support.MpnNormalizer;
import com.zhul.erp.modules.product.support.ProductCategoryChangedEvent;
import com.zhul.erp.modules.product.support.ProductOrderCodes;
import com.zhul.erp.modules.product.support.IndustryScope;
import com.zhul.erp.modules.product.support.OthersRebrand;
import com.zhul.erp.modules.product.support.PlatformScopeGuard;
import com.zhul.erp.modules.product.support.ProductWriteGuard;
import com.zhul.erp.modules.product.support.ProductFinder;
import com.zhul.erp.modules.product.support.ProductNames;
import com.zhul.erp.modules.product.support.ProductUsageChecker;
import com.zhul.erp.modules.product.support.TextRules;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import com.zhul.erp.modules.product.content.support.MarketingChangedEvent;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.Objects;

@Slf4j
@Service
public class ProductServiceImpl implements ProductService {

    private static final int MPN_MAX = 128;
    private static final String MISSING_REFINE = "refine";
    /** 关键字按订货号最多带出的商品数 */
    private static final int KEYWORD_CODE_LIMIT = 200;
    private static final String WARN_OBSOLETE_WITH_REPLACEMENT =
            "该商品存在替代型号记录，请确认生命周期是否应为「已停产」而不是「停产无替代」";

    private final com.zhul.erp.modules.product.candidate.repository.ProductHeatMapper heatMapper;
    private final ProductMapper productMapper;
    /** 合并记录（合并服务间接依赖商品服务，延迟取用） */
    private final org.springframework.beans.factory.ObjectProvider<com.zhul.erp.modules.product.merge.service.ProductMergeService> mergeInfo;
    private final ProductBrandMapper brandMapper;
    private final ProductCategoryMapper categoryMapper;
    private final ProductSeriesMapper seriesMapper;
    private final ProductRelationshipMapper relationshipMapper;
    private final ProductFinder productFinder;
    private final ProductNames productNames;
    private final ProductCompletenessService completenessService;
    private final PlatformScopeGuard platformScopeGuard;
    private final IndustryScope industryScope;
    private final ProductWriteGuard productWriteGuard;
    private final ProductOrderCodes orderCodes;
    private final ObjectProvider<ProductUsageChecker> usageCheckers;
    private final ApplicationEventPublisher events;
    /** 延迟取：候选建档逻辑依赖商品服务，避免构造时循环依赖 */
    private final ObjectProvider<com.zhul.erp.modules.product.candidate.service.ProductArchiver> candidateLinks;
    private final com.zhul.erp.modules.product.repository.ProductMediaMapper mediaMapper;
    private final OthersRebrand othersRebrand;

    public ProductServiceImpl(ProductMapper productMapper, ProductBrandMapper brandMapper,
                              ProductCategoryMapper categoryMapper, ProductSeriesMapper seriesMapper,
                              ProductRelationshipMapper relationshipMapper, ProductFinder productFinder,
                              ProductNames productNames, ProductCompletenessService completenessService,
                              PlatformScopeGuard platformScopeGuard,
                              ObjectProvider<ProductUsageChecker> usageCheckers,
                              com.zhul.erp.modules.product.candidate.repository.ProductHeatMapper heatMapper,
                              IndustryScope industryScope, ProductWriteGuard productWriteGuard,
                              ProductOrderCodes orderCodes, ApplicationEventPublisher events,
                              ObjectProvider<com.zhul.erp.modules.product.candidate.service.ProductArchiver> candidateLinks,
                              com.zhul.erp.modules.product.repository.ProductMediaMapper mediaMapper,
                              org.springframework.beans.factory.ObjectProvider<com.zhul.erp.modules.product.merge.service.ProductMergeService> mergeInfo,
                              OthersRebrand othersRebrand) {
        this.othersRebrand = othersRebrand;
        this.mediaMapper = mediaMapper;
        this.mergeInfo = mergeInfo;
        this.events = events;
        this.candidateLinks = candidateLinks;
        this.heatMapper = heatMapper;
        this.orderCodes = orderCodes;
        this.industryScope = industryScope;
        this.productWriteGuard = productWriteGuard;
        this.productMapper = productMapper;
        this.brandMapper = brandMapper;
        this.categoryMapper = categoryMapper;
        this.seriesMapper = seriesMapper;
        this.relationshipMapper = relationshipMapper;
        this.productFinder = productFinder;
        this.productNames = productNames;
        this.completenessService = completenessService;
        this.platformScopeGuard = platformScopeGuard;
        this.usageCheckers = usageCheckers;
    }

    // ---------- 读取 ----------

    @Override
    public PageResult<ProductVO> page(ProductQuery query) {
        LambdaQueryWrapper<ProductDO> wrapper = listWrapper(query);
        if (wrapper == null) {
            return PageResult.of(0L, List.of());
        }
        Integer heatTenant = platformScopeGuard.isPlatform() ? null : com.zhul.erp.framework.tenant.TenantContext.getTenantId();
        String heatOrder = heatOrder(query.getSort(), heatTenant);
        // 默认按更新时间倒序（列表页统一规范）
        if (heatOrder == null) {
            wrapper.orderByDesc(ProductDO::getUpdateTime).orderByDesc(ProductDO::getId);
        } else {
            wrapper.last(heatOrder);
        }
        Page<ProductDO> page = productMapper.selectPage(
                new Page<>(query.pageOrDefault(), query.pageSizeOrDefault()), wrapper);
        Map<Long, Long> inquiryCounts = new java.util.HashMap<>();
        Map<Long, Long> dealCounts = new java.util.HashMap<>();
        if (!page.getRecords().isEmpty()) {
            List<Long> ids = page.getRecords().stream().map(ProductDO::getId).toList();
            heatMapper.inquiryCounts(ids, heatTenant).forEach(r -> inquiryCounts.put(r.getId(), r.getCnt()));
            heatMapper.dealCounts(ids, heatTenant).forEach(r -> dealCounts.put(r.getId(), r.getCnt()));
        }

        ProductNames.Lookup lookup = productNames.load(page.getRecords());
        // 完整度对平台与租户都返回；一页商品的完整度只发固定的一条查询
        Map<Long, CompletenessVO> completeness = completenessService.compute(page.getRecords());
        Map<Long, String> mainImages = mainImages(page.getRecords().stream().map(ProductDO::getId).toList());
        List<ProductVO> records = new ArrayList<>(page.getRecords().size());
        for (ProductDO product : page.getRecords()) {
            ProductVO vo = toVO(product, lookup);
            vo.setCompleteness(completeness.get(product.getId()));
            vo.setInquiryCount(inquiryCounts.getOrDefault(product.getId(), 0L));
            vo.setDealCount(dealCounts.getOrDefault(product.getId(), 0L));
            vo.setMainImageUrl(mainImages.get(product.getId()));
            records.add(vo);
        }
        return PageResult.of(page.getTotal(), records);
    }

    /** 列表的筛选条件（不含排序）；租户行业范围为空时返回 null，表示没有可见商品 */
    private LambdaQueryWrapper<ProductDO> listWrapper(ProductQuery query) {
        // includeDeleted 只对平台账号生效，租户账号传了也当没传
        boolean includeDeleted = Boolean.TRUE.equals(query.getIncludeDeleted()) && platformScopeGuard.isPlatform();
        LambdaQueryWrapper<ProductDO> wrapper = new LambdaQueryWrapper<ProductDO>()
                .eq(ProductDO::getArchiveStatus, ProductConstants.ARCHIVE_DONE)
                .eq(ProductDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                .isNull(!includeDeleted, ProductDO::getDeletedAt)
                .eq(query.getBrandId() != null, ProductDO::getBrandId, query.getBrandId())
                .in(query.getCategoryId() != null, ProductDO::getCategoryId, categoryWithChildren(query.getCategoryId()))
                .eq(query.getSeriesId() != null, ProductDO::getSeriesId, query.getSeriesId())
                .eq(query.getLifecycleStatus() != null, ProductDO::getLifecycleStatus, query.getLifecycleStatus())
                .eq(query.getStatus() != null, ProductDO::getStatus, query.getStatus());
        // 只看本租户维护的商品
        if (Boolean.TRUE.equals(query.getMine()) && !platformScopeGuard.isPlatform()) {
            wrapper.eq(ProductDO::getOwnerTenantId, com.zhul.erp.framework.tenant.TenantContext.getTenantId());
        }
        // 租户只看到本行业的商品（按所属品类的一级品类）
        java.util.Set<Long> visibleCategories = industryScope.visibleCategoryIds();
        if (visibleCategories != null) {
            if (visibleCategories.isEmpty()) {
                return null;
            }
            wrapper.in(ProductDO::getCategoryId, visibleCategories);
        }
        // 有图片（已设主图）、有视频，可与缺项筛选组合（openspec product-list-media-code）
        if (Boolean.TRUE.equals(query.getHasImage())) {
            wrapper.exists(CompletenessSql.MISSING_MEDIA);
        }
        if (Boolean.TRUE.equals(query.getHasVideo())) {
            wrapper.exists(CompletenessSql.HAS_VIDEO);
        }
        // 缺项筛选对平台与租户都生效（租户的范围已按行业过滤）
        if (StringUtils.hasText(query.getMissing())) {
            applyMissing(wrapper, query.getMissing().trim(), query.getRefineState());
        }
        if (StringUtils.hasText(query.getKeyword())) {
            String keyword = LikeUtils.escape(query.getKeyword().trim());
            String normalized = MpnNormalizer.normalize(query.getKeyword());
            wrapper.and(w -> {
                w.like(ProductDO::getProductName, keyword).or().like(ProductDO::getMpnRaw, keyword);
                if (!normalized.isEmpty()) {
                    w.or().like(ProductDO::getMpnNormalized, normalized);
                }
                List<Long> byCode = orderCodes.productsMatching(query.getKeyword(), KEYWORD_CODE_LIMIT);
                if (!byCode.isEmpty()) {
                    w.or().in(ProductDO::getId, byCode);
                }
            });
        }
        return wrapper;
    }

    @Override
    public List<Long> idsMatching(ProductQuery query, int limit) {
        LambdaQueryWrapper<ProductDO> wrapper = listWrapper(query);
        if (wrapper == null) {
            return List.of();
        }
        wrapper.select(ProductDO::getId);
        // 待 AI 细分：没跑过的（ai_category_at 为空，MySQL 升序时排最前）在前，AI 判断不出的按判断时间排后（audit BUS-066）
        if ("todo".equals(query.getRefineState())) {
            wrapper.orderByAsc(ProductDO::getAiCategoryAt);
        }
        wrapper.orderByDesc(ProductDO::getUpdateTime).orderByDesc(ProductDO::getId)
                .last("LIMIT " + Math.max(1, limit));
        return productMapper.selectList(wrapper).stream().map(ProductDO::getId).toList();
    }

    /** 一页商品的主图地址（一次查询） */
    private Map<Long, String> mainImages(List<Long> ids) {
        Map<Long, String> out = new java.util.HashMap<>();
        if (ids.isEmpty()) {
            return out;
        }
        mediaMapper.selectList(new LambdaQueryWrapper<com.zhul.erp.modules.product.entity.ProductMediaDO>()
                        .select(com.zhul.erp.modules.product.entity.ProductMediaDO::getProductId,
                                com.zhul.erp.modules.product.entity.ProductMediaDO::getFileUrl)
                        .in(com.zhul.erp.modules.product.entity.ProductMediaDO::getProductId, ids)
                        .eq(com.zhul.erp.modules.product.entity.ProductMediaDO::getMediaType, 1)
                        .eq(com.zhul.erp.modules.product.entity.ProductMediaDO::getIsMain, 1)
                        .isNull(com.zhul.erp.modules.product.entity.ProductMediaDO::getDeletedAt))
                .forEach(m -> out.putIfAbsent(m.getProductId(), m.getFileUrl()));
        return out;
    }

    /** 热度排序的 ORDER BY；租户 ID 来自登录上下文（整数），不是用户输入 */
    private static String heatOrder(String sort, Integer tenantId) {
        String tenant = tenantId == null ? "" : " AND x.tenant_id = " + tenantId.intValue();
        if ("inquiryCount".equals(sort)) {
            return "ORDER BY (SELECT COUNT(*) FROM inquiry_item x WHERE x.product_id = product.id AND x.deleted_at IS NULL" + tenant
                    + ") DESC, update_time DESC, id DESC";
        }
        // 完整度在全部商品范围排序，表达式只含固定的 SQL 片段（openspec product-list-media-code）
        if ("completenessAsc".equals(sort) || "completenessDesc".equals(sort)) {
            return "ORDER BY " + CompletenessSql.SCORE + ("completenessAsc".equals(sort) ? " ASC" : " DESC")
                    + ", update_time DESC, id DESC";
        }
        if ("dealCount".equals(sort)) {
            return "ORDER BY (SELECT COUNT(DISTINCT soi.so_id) FROM sales_order_item soi JOIN inquiry_item ii ON ii.id = soi.inquiry_item_id "
                    + "JOIN sales_order x ON x.id = soi.so_id WHERE ii.product_id = product.id AND soi.deleted_at IS NULL "
                    + "AND x.deleted_at IS NULL AND x.status = 1" + tenant + ") DESC, update_time DESC, id DESC";
        }
        return null;
    }

    @Override
    public ProductVO getById(Long id) {
        ProductDO product = productFinder.active(id);
        ProductVO vo = toVO(product, productNames.load(List.of(product)));
        vo.setUsageCount(usageCount(id));
        vo.setCompleteness(completenessService.compute(List.of(product)).get(id));
        vo.setOrderCodes(orderCodes.codesOf(id));
        var merges = mergeInfo.getIfAvailable();
        vo.setMerge(merges == null ? null : merges.info(product));
        return vo;
    }

    // ---------- 创建 ----------

    @Override
    @Transactional(rollbackFor = Exception.class)
    public ProductVO create(SaveProductRequest req) {
        ProductDO product = buildFields(req, null);
        // 租户新建（候选审核建档另有校验）：品牌、品类必须属于本租户行业
        if (!platformScopeGuard.isPlatform() && !platformScopeGuard.inCandidateReview()) {
            Set<Long> categories = industryScope.visibleCategoryIds();
            if (!industryScope.brandVisible(product.getBrandId())
                    || categories != null && !categories.contains(product.getCategoryId())) {
                throw BizException.of(ProductErrorCodes.PARAM_INVALID, "品牌或品类不属于本公司行业");
            }
        }
        product.setOwnerTenantId(productWriteGuard.ownerForCreate());
        // 同品牌同型号已是候选商品（询盘里出现过）：沿用它的 ID 建档，不另建（spec product/product「商品建档状态」）
        ProductDO candidate = candidateProduct(product.getBrandId(), product.getMpnNormalized());
        if (candidate != null && (Objects.equals(candidate.getArchiveStatus(), ProductConstants.ARCHIVE_CANDIDATE)
                || Objects.equals(candidate.getArchiveStatus(), ProductConstants.ARCHIVE_REJECTED))) {
            productMapper.update(null, new LambdaUpdateWrapper<ProductDO>()
                    .eq(ProductDO::getId, candidate.getId())
                    .set(ProductDO::getArchiveStatus, ProductConstants.ARCHIVE_DONE));
            ProductVO promoted = platformScopeGuard.asCandidateReview(() -> update(candidate.getId(), req));
            candidateLinks.getObject().archived(candidate.getId());
            // 候选上已通过的视频任务，建档后进入发品任务（openspec listing-video-entry）
            events.publishEvent(new MarketingChangedEvent(null, List.of(candidate.getId())));
            return promoted;
        }
        assertMpnFree(product.getBrandId(), product.getMpnNormalized(), null);
        product.setStatus(ProductConstants.STATUS_ENABLED);
        product.setArchiveStatus(ProductConstants.ARCHIVE_DONE);
        product.setBrandKey(ProductConstants.brandKeyOf(product.getBrandId()));
        try {
            productMapper.insert(product);
        } catch (DuplicateKeyException e) {
            // 并发创建同一型号：唯一键兜底，只成功一个，另一个走到这里
            throw duplicate(findByMpnLocking(product.getBrandId(), product.getMpnNormalized()), e);
        }
        log.info("商品创建，productId={}, brandId={}, mpn={}", product.getId(), product.getBrandId(),
                product.getMpnNormalized());
        if (req.getOrderCodes() != null) {
            orderCodes.replace(product.getId(), product.getBrandId(), req.getOrderCodes());
        }
        ProductVO created = toVO(product, productNames.load(List.of(product)));
        created.setOrderCodes(orderCodes.codesOf(product.getId()));
        return created;
    }

    // ---------- 修改 ----------

    @Override
    @Transactional(rollbackFor = Exception.class)
    public ProductVO update(Long id, SaveProductRequest req) {
        productWriteGuard.require(id);
        ProductDO current = productFinder.lockActive(id);
        long usage = usageCount(id);
        ProductDO change = buildFields(req, current);

        boolean brandChanged = !Objects.equals(change.getBrandId(), current.getBrandId());
        boolean mpnChanged = !change.getMpnRaw().equals(current.getMpnRaw());
        // 品牌记在 Others 的是还没认出品牌，被引用后也可以改到真实品牌；型号照旧不能改
        boolean leavingOthers = brandChanged && othersRebrand.isOthers(current.getBrandId());
        // 候选审核建档就是来确认品牌和型号的，候选几乎都已被询盘引用，不受锁定限制
        boolean locked = usage > 0 && !platformScopeGuard.inCandidateReview();
        if (brandChanged || mpnChanged) {
            if (locked && (mpnChanged || !leavingOthers)) {
                throw BizException.of(ProductErrorCodes.PRODUCT_MPN_IMMUTABLE,
                        "商品已被 " + usage + " 处引用，不可修改品牌和型号", Map.of("usageCount", usage));
            }
            assertMpnFree(change.getBrandId(), change.getMpnNormalized(), id);
        }

        // series_id 可能要清空为 NULL，实体更新会跳过 null，所以单独用 set 写；
        // 其余字段放在实体里，才能触发 update_time / update_by 的自动填充
        Long seriesId = change.getSeriesId();
        change.setSeriesId(null);
        // 手动改了品类：AI 建议和忽略标记一并清除，过期的建议不会再被采纳（spec product/category-refine）
        boolean categoryChanged = !Objects.equals(change.getCategoryId(), current.getCategoryId());
        try {
            productMapper.update(change, new LambdaUpdateWrapper<ProductDO>()
                    .eq(ProductDO::getId, id)
                    .set(ProductDO::getSeriesId, seriesId)
                    .set(Objects.equals(current.getArchiveStatus(), ProductConstants.ARCHIVE_DONE), ProductDO::getBrandKey,
                            ProductConstants.brandKeyOf(change.getBrandId()))
                    .set(categoryChanged, ProductDO::getAiCategoryId, 0L)
                    .set(categoryChanged, ProductDO::getAiCategoryState, ProductConstants.AI_CATEGORY_NONE)
                    .set(categoryChanged, ProductDO::getAiCategoryAt, null));
        } catch (DuplicateKeyException e) {
            throw duplicate(findByMpnLocking(change.getBrandId(), change.getMpnNormalized()), e);
        }

        // 品牌改了时订货号跟着换到新品牌下（同品牌唯一按新品牌校验）
        if (req.getOrderCodes() != null || brandChanged) {
            orderCodes.replace(id, change.getBrandId(),
                    req.getOrderCodes() != null ? req.getOrderCodes() : orderCodes.codesOf(id));
        }
        if (categoryChanged) {
            events.publishEvent(new ProductCategoryChangedEvent(List.of(id)));
        }
        ProductDO saved = productFinder.active(id);
        if (leavingOthers) {
            othersRebrand.sync(current, saved);
        }
        ProductVO vo = toVO(saved, productNames.load(List.of(saved)));
        vo.setOrderCodes(orderCodes.codesOf(id));
        vo.setUsageCount(usage);
        vo.setWarnings(warningsFor(saved));
        return vo;
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void updateStatus(Long id, Integer status) {
        productWriteGuard.require(id);
        int value = TextRules.status(status);
        productFinder.active(id);
        ProductDO change = new ProductDO();
        change.setId(id);
        change.setStatus(value);
        productMapper.updateById(change);
    }

    // ---------- 删除与恢复 ----------

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void delete(Long id) {
        productWriteGuard.require(id);
        // 先锁商品行再汇总引用次数，业务模块关联商品时对同一行加共享锁，避免"刚检查完无引用就被关联"
        productFinder.lockActive(id);
        long usage = usageCount(id);
        if (usage > 0) {
            throw BizException.of(ProductErrorCodes.PRODUCT_IN_USE,
                    "商品已被 " + usage + " 处引用，请改为停用", Map.of("usageCount", usage));
        }
        ProductDO change = new ProductDO();
        change.setId(id);
        change.setDeletedAt(LocalDateTime.now());
        productMapper.updateById(change);
        log.info("商品软删除，productId={}", id);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public ProductVO restore(Long id) {
        productWriteGuard.require(id);
        ProductDO deleted = id == null ? null : productMapper.selectOne(new LambdaQueryWrapper<ProductDO>()
                .eq(ProductDO::getId, id)
                .eq(ProductDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                .isNotNull(ProductDO::getDeletedAt)
                .last("FOR UPDATE"));
        if (deleted == null) {
            throw BizException.of(ProductErrorCodes.PRODUCT_NOT_FOUND, "商品不存在或未被删除");
        }
        // 品牌、品类被删除后商品挂在已删除的记录上，恢复出来会显示不全，所以要求它们仍然存在
        if (brandMapper.selectCount(new LambdaQueryWrapper<ProductBrandDO>()
                .eq(ProductBrandDO::getId, deleted.getBrandId()).isNull(ProductBrandDO::getDeletedAt)) == 0) {
            throw BizException.of(ProductErrorCodes.BRAND_NOT_FOUND, "该商品所属品牌已被删除，无法恢复");
        }
        if (categoryMapper.selectCount(new LambdaQueryWrapper<ProductCategoryDO>()
                .eq(ProductCategoryDO::getId, deleted.getCategoryId()).isNull(ProductCategoryDO::getDeletedAt)) == 0) {
            throw BizException.of(ProductErrorCodes.CATEGORY_NOT_FOUND, "该商品所属品类已被删除，无法恢复");
        }
        // deleted_at 要写回 NULL：用空实体触发审计字段填充，再由 set 写入 NULL
        productMapper.update(new ProductDO(), new LambdaUpdateWrapper<ProductDO>()
                .eq(ProductDO::getId, id)
                .set(ProductDO::getDeletedAt, null));
        log.info("商品恢复，productId={}", id);
        ProductDO restored = productFinder.active(id);
        return toVO(restored, productNames.load(List.of(restored)));
    }

    @Override
    public CompletenessSummaryVO completenessSummary() {
        CompletenessSummaryVO summary = new CompletenessSummaryVO();
        summary.setTotal(countUndeleted(null));
        summary.setMissingMedia(countUndeleted(CompletenessSql.MISSING_MEDIA));
        summary.setMissingLogistics(countUndeleted(CompletenessSql.MISSING_LOGISTICS));
        summary.setMissingCustoms(countUndeleted(CompletenessSql.MISSING_CUSTOMS));
        summary.setMissingPrice(countUndeleted(CompletenessSql.MISSING_PRICE));
        summary.setMissingRefine(countWhere(w -> applyMissing(w, MISSING_REFINE, null)));
        summary.setRefineTodo(countWhere(w -> applyMissing(w, MISSING_REFINE, "todo")));
        summary.setRefinePending(countWhere(w -> applyMissing(w, MISSING_REFINE, "pending")));
        summary.setRefineIgnored(countWhere(w -> applyMissing(w, MISSING_REFINE, "ignored")));
        return summary;
    }

    private long countUndeleted(String notExistsSql) {
        return countWhere(notExistsSql == null ? w -> { } : w -> w.notExists(notExistsSql));
    }

    /** 与列表的缺项筛选使用同一组条件，统计数量与筛选结果条数才一致 */
    private long countWhere(java.util.function.Consumer<LambdaQueryWrapper<ProductDO>> condition) {
        LambdaQueryWrapper<ProductDO> wrapper = new LambdaQueryWrapper<ProductDO>()
                .eq(ProductDO::getArchiveStatus, ProductConstants.ARCHIVE_DONE)
                .eq(ProductDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                .isNull(ProductDO::getDeletedAt);
        // 租户只统计本行业的商品，与列表的范围一致
        Set<Long> visibleCategories = industryScope.visibleCategoryIds();
        if (visibleCategories != null) {
            if (visibleCategories.isEmpty()) {
                return 0;
            }
            wrapper.in(ProductDO::getCategoryId, visibleCategories);
        }
        condition.accept(wrapper);
        return productMapper.selectCount(wrapper);
    }

    /**
     * 缺项筛选。refine（品类未细分）= 品类是一级品类（含「其他」），可再按 AI 建议状态分档：
     * todo-待 AI 细分、pending-待确认建议、ignored-已忽略（spec product/category-refine）。
     */
    private static void applyMissing(LambdaQueryWrapper<ProductDO> wrapper, String missing, String refineState) {
        if (!MISSING_REFINE.equals(missing)) {
            wrapper.notExists(missingSql(missing));
            return;
        }
        wrapper.inSql(ProductDO::getCategoryId, CompletenessSql.TOP_CATEGORIES);
        if (StringUtils.hasText(refineState)) {
            wrapper.eq(ProductDO::getAiCategoryState, switch (refineState.trim()) {
                case "todo" -> ProductConstants.AI_CATEGORY_NONE;
                case "pending" -> ProductConstants.AI_CATEGORY_PENDING;
                case "ignored" -> ProductConstants.AI_CATEGORY_IGNORED;
                default -> throw BizException.of(ProductErrorCodes.PARAM_INVALID, "品类未细分只支持 todo、pending、ignored");
            });
        }
    }

    private static String missingSql(String missing) {
        return switch (missing) {
            case "media" -> CompletenessSql.MISSING_MEDIA;
            case "logistics" -> CompletenessSql.MISSING_LOGISTICS;
            case "customs" -> CompletenessSql.MISSING_CUSTOMS;
            case "price" -> CompletenessSql.MISSING_PRICE;
            default -> throw BizException.of(ProductErrorCodes.PARAM_INVALID,
                    "缺项筛选只支持 media、logistics、customs、price、refine");
        };
    }

    // ---------- 校验与组装 ----------

    /**
     * 校验入参并组装要写入的字段。current 为 null 表示创建；修改时未改动的品牌、品类即使已被停用也照常通过。
     */
    private ProductDO buildFields(SaveProductRequest req, ProductDO current) {
        String raw = TextRules.required(req.getMpnRaw(), "原始型号", MPN_MAX);
        String normalized = MpnNormalizer.normalize(raw);
        if (normalized.isEmpty()) {
            throw BizException.of(ProductErrorCodes.PRODUCT_MPN_INVALID, "型号至少包含一个字母或数字");
        }
        String display = TextRules.optional(req.getMpnDisplay(), "展示型号", MPN_MAX);

        Long brandId = req.getBrandId();
        boolean brandChanged = current == null || !Objects.equals(brandId, current.getBrandId());
        ProductBrandDO brand = activeBrand(brandId);
        if (brandChanged && !Objects.equals(brand.getStatus(), ProductConstants.STATUS_ENABLED)) {
            throw BizException.of(ProductErrorCodes.PARAM_INVALID, "品牌已停用，不能用于新商品");
        }
        Long categoryId = req.getCategoryId();
        ProductCategoryDO category = activeCategory(categoryId);
        if ((current == null || !Objects.equals(categoryId, current.getCategoryId()))
                && !Objects.equals(category.getStatus(), ProductConstants.STATUS_ENABLED)) {
            throw BizException.of(ProductErrorCodes.PARAM_INVALID, "品类已停用，不能用于新商品");
        }
        Long seriesId = req.getSeriesId();
        if (seriesId != null) {
            ProductSeriesDO series = seriesMapper.selectOne(new LambdaQueryWrapper<ProductSeriesDO>()
                    .eq(ProductSeriesDO::getId, seriesId)
                    .eq(ProductSeriesDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                    .isNull(ProductSeriesDO::getDeletedAt));
            if (series == null) {
                throw BizException.of(ProductErrorCodes.SERIES_NOT_FOUND, "系列不存在");
            }
            if (!series.getBrandId().equals(brand.getId())) {
                throw BizException.of(ProductErrorCodes.PRODUCT_SERIES_MISMATCH, "所选系列不属于该品牌");
            }
        }

        int lifecycle = lifecycle(req.getLifecycleStatus(), current);
        String source = req.getLifecycleSource() != null
                ? TextRules.optional(req.getLifecycleSource(), "生命周期依据", 128)
                : (current == null ? "" : current.getLifecycleSource());
        if (LifecycleStatus.requiresSource(lifecycle) && !StringUtils.hasText(source)) {
            throw BizException.of(ProductErrorCodes.PRODUCT_LIFECYCLE_SOURCE_REQUIRED, "已停产或停产无替代必须填写生命周期依据");
        }

        ProductDO product = new ProductDO();
        product.setTenantId(ProductConstants.PLATFORM_TENANT_ID);
        product.setBrandId(brand.getId());
        product.setCategoryId(category.getId());
        product.setSeriesId(seriesId);
        product.setMpnRaw(raw);
        product.setMpnNormalized(normalized);
        product.setMpnDisplay(display.isEmpty() ? raw : display);
        product.setProductName(TextRules.optional(req.getProductName(), "产品名称", 128));
        product.setShortDescription(TextRules.optional(req.getShortDescription(), "简介", 500));
        product.setSpecSummary(TextRules.optional(req.getSpecSummary(), "规格摘要", 300));
        product.setLifecycleStatus(lifecycle);
        product.setLifecycleSource(source);
        return product;
    }

    private static int lifecycle(Integer requested, ProductDO current) {
        if (requested == null) {
            return current == null ? LifecycleStatus.UNKNOWN : current.getLifecycleStatus();
        }
        if (!LifecycleStatus.isValid(requested)) {
            throw BizException.of(ProductErrorCodes.PARAM_INVALID, "生命周期取值不合法");
        }
        return requested;
    }

    private ProductBrandDO activeBrand(Long brandId) {
        ProductBrandDO brand = brandId == null ? null : brandMapper.selectOne(new LambdaQueryWrapper<ProductBrandDO>()
                .eq(ProductBrandDO::getId, brandId)
                .eq(ProductBrandDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                .isNull(ProductBrandDO::getDeletedAt));
        if (brand == null) {
            throw BizException.of(ProductErrorCodes.BRAND_NOT_FOUND, "品牌不存在");
        }
        return brand;
    }

    /** 按品类筛选：一级品类包含其下细分品类的商品 */
    private List<Long> categoryWithChildren(Long categoryId) {
        if (categoryId == null) {
            return List.of();
        }
        List<Long> ids = new ArrayList<>(16);
        ids.add(categoryId);
        categoryMapper.selectList(new LambdaQueryWrapper<ProductCategoryDO>()
                        .select(ProductCategoryDO::getId)
                        .eq(ProductCategoryDO::getParentId, categoryId)
                        .isNull(ProductCategoryDO::getDeletedAt))
                .forEach(c -> ids.add(c.getId()));
        return ids;
    }

    private ProductCategoryDO activeCategory(Long categoryId) {
        ProductCategoryDO category = categoryId == null ? null : categoryMapper.selectOne(
                new LambdaQueryWrapper<ProductCategoryDO>()
                        .eq(ProductCategoryDO::getId, categoryId)
                        .eq(ProductCategoryDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                        .isNull(ProductCategoryDO::getDeletedAt));
        if (category == null) {
            throw BizException.of(ProductErrorCodes.CATEGORY_NOT_FOUND, "品类不存在");
        }
        return category;
    }

    /** 同品牌下归一化型号唯一，包含已软删除的商品；excludeId 用于修改时排除自己 */
    private void assertMpnFree(Long brandId, String normalized, Long excludeId) {
        ProductDO existing = productMapper.selectOne(new LambdaQueryWrapper<ProductDO>()
                .eq(ProductDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                .eq(ProductDO::getBrandId, brandId)
                .eq(ProductDO::getMpnNormalized, normalized)
                .ne(ProductDO::getArchiveStatus, ProductConstants.ARCHIVE_MERGED)
                .ne(excludeId != null, ProductDO::getId, excludeId)
                .last("LIMIT 1"));
        if (existing != null) {
            throw duplicate(existing, null);
        }
    }

    /** 同品牌同归一化型号、还在候选（或已驳回）状态的商品 */
    private ProductDO candidateProduct(Long brandId, String normalized) {
        return productMapper.selectOne(new LambdaQueryWrapper<ProductDO>()
                .eq(ProductDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                .and(w -> w.eq(ProductDO::getBrandId, brandId).or().eq(ProductDO::getBrandKey, ProductConstants.brandKeyOf(brandId)))
                .eq(ProductDO::getMpnNormalized, normalized)
                .in(ProductDO::getArchiveStatus, ProductConstants.ARCHIVE_CANDIDATE, ProductConstants.ARCHIVE_REJECTED)
                .isNull(ProductDO::getDeletedAt)
                .orderByAsc(ProductDO::getId)
                .last("LIMIT 1"));
    }

    /** 加锁读取（读最新已提交数据）：并发冲突后当前事务的一致性快照里还看不到对方刚提交的行 */
    private ProductDO findByMpnLocking(Long brandId, String normalized) {
        return productMapper.selectOne(new LambdaQueryWrapper<ProductDO>()
                .eq(ProductDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                .eq(ProductDO::getBrandId, brandId)
                .eq(ProductDO::getMpnNormalized, normalized)
                .last("LIMIT 1 FOR SHARE"));
    }

    private BizException duplicate(ProductDO existing, Throwable cause) {
        Map<String, Object> detail = new HashMap<>(8);
        boolean deleted = existing != null && existing.getDeletedAt() != null;
        if (existing != null) {
            detail.put("existingId", existing.getId());
            detail.put("mpnDisplay", existing.getMpnDisplay());
        }
        detail.put("deleted", deleted);
        BizException e = BizException.of(ProductErrorCodes.PRODUCT_DUPLICATE,
                deleted ? "该型号曾被删除，可以恢复原商品" : "该型号已存在", detail);
        if (cause != null) {
            e.initCause(cause);
        }
        return e;
    }

    private long usageCount(Long productId) {
        return usageCheckers.orderedStream().mapToLong(checker -> checker.countUsage(productId)).sum();
    }

    /** 生命周期为"停产无替代"却存在替代类关系时，保存仍成功，只是给出提醒 */
    private List<String> warningsFor(ProductDO product) {
        List<String> warnings = new ArrayList<>(2);
        if (Objects.equals(product.getLifecycleStatus(), LifecycleStatus.OBSOLETE)) {
            Long replacements = relationshipMapper.selectCount(new LambdaQueryWrapper<ProductRelationshipDO>()
                    .eq(ProductRelationshipDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                    .eq(ProductRelationshipDO::getProductId, product.getId())
                    .isNull(ProductRelationshipDO::getDeletedAt)
                    .in(ProductRelationshipDO::getRelationshipType, RelationshipType.OFFICIAL_REPLACEMENT,
                            RelationshipType.SUCCESSOR, RelationshipType.FUNCTIONAL_REPLACEMENT));
            if (replacements > 0) {
                warnings.add(WARN_OBSOLETE_WITH_REPLACEMENT);
            }
        }
        return warnings;
    }

    private ProductVO toVO(ProductDO product, ProductNames.Lookup lookup) {
        ProductVO vo = new ProductVO();
        vo.setId(product.getId());
        vo.setBrandId(product.getBrandId());
        ProductBrandDO brand = lookup.brands().get(product.getBrandId());
        if (brand != null) {
            vo.setBrandName(brand.getBrandName());
            vo.setBrandIsGenuine(brand.getIsGenuine());
        }
        vo.setCategoryId(product.getCategoryId());
        ProductCategoryDO category = lookup.categories().get(product.getCategoryId());
        if (category != null) {
            vo.setCategoryCode(category.getCategoryCode());
            vo.setCategoryName(category.getCategoryName());
            vo.setCategoryNameZh(category.getCategoryNameZh());
        }
        vo.setSeriesId(product.getSeriesId());
        if (product.getSeriesId() != null) {
            ProductSeriesDO series = lookup.series().get(product.getSeriesId());
            vo.setSeriesName(series == null ? null : series.getSeriesName());
        }
        vo.setMpnRaw(product.getMpnRaw());
        vo.setMpnNormalized(product.getMpnNormalized());
        vo.setMpnDisplay(product.getMpnDisplay());
        vo.setProductName(product.getProductName());
        vo.setShortDescription(product.getShortDescription());
        vo.setSpecSummary(product.getSpecSummary());
        vo.setLifecycleStatus(product.getLifecycleStatus());
        vo.setLifecycleSource(product.getLifecycleSource());
        vo.setStatus(product.getStatus());
        vo.setArchiveStatus(product.getArchiveStatus());
        vo.setDeleted(product.getDeletedAt() != null);
        vo.setCreateTime(product.getCreateTime());
        vo.setCreateBy(product.getCreateBy());
        vo.setUpdateTime(product.getUpdateTime());
        vo.setUpdateBy(product.getUpdateBy());
        vo.setOwnerTenantId(product.getOwnerTenantId());
        vo.setEditable(productWriteGuard.canWrite(product));
        vo.setAiCategoryState(product.getAiCategoryState());
        vo.setAiCategoryAt(product.getAiCategoryAt());
        ProductCategoryDO suggested = product.getAiCategoryId() == null ? null : lookup.categories().get(product.getAiCategoryId());
        if (suggested != null && Objects.equals(product.getAiCategoryState(), ProductConstants.AI_CATEGORY_PENDING)) {
            vo.setAiCategoryId(suggested.getId());
            vo.setAiCategoryName(StringUtils.hasText(suggested.getCategoryNameZh()) ? suggested.getCategoryNameZh() : suggested.getCategoryName());
            vo.setAiCategoryCross(!Objects.equals(suggested.getParentId(), product.getCategoryId())
                    && (category == null || !ProductConstants.CATEGORY_OTHER_CODE.equals(category.getCategoryCode())));
        }
        return vo;
    }
}
