package com.zhul.erp.modules.product.service.impl;

import com.zhul.erp.modules.system.service.LogService;
import com.zhul.erp.modules.product.support.NameDedupe;
import com.zhul.erp.modules.product.dto.NameCheckVO;
import com.zhul.erp.modules.product.service.HsTariffService;
import com.zhul.erp.modules.product.support.CategoryHsCodes;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.modules.product.constants.ProductConstants;
import com.zhul.erp.modules.product.constants.ProductErrorCodes;
import com.zhul.erp.modules.product.dto.CategoryOptionVO;
import com.zhul.erp.modules.product.dto.CategoryQuery;
import com.zhul.erp.modules.product.dto.CategoryVO;
import com.zhul.erp.modules.product.dto.SaveCategoryRequest;
import com.zhul.erp.modules.product.entity.ProductCategoryDO;
import com.zhul.erp.modules.product.entity.ProductDO;
import com.zhul.erp.modules.product.repository.IdCount;
import com.zhul.erp.modules.product.repository.ProductCategoryMapper;
import com.zhul.erp.modules.product.repository.ProductMapper;
import com.zhul.erp.modules.product.service.CategoryService;
import com.zhul.erp.modules.product.support.LikeUtils;
import com.zhul.erp.modules.product.support.IndustryScope;
import com.zhul.erp.modules.product.support.OptionsCache;
import com.zhul.erp.modules.product.support.PlatformScopeGuard;
import com.zhul.erp.modules.product.support.TextRules;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;

@Service
@RequiredArgsConstructor
public class CategoryServiceImpl implements CategoryService {

    private static final int CODE_MAX = 32;
    private static final int NAME_MAX = 64;
    private static final int NAME_ZH_MAX = 32;
    private static final Pattern CODE_PATTERN = Pattern.compile("^[a-z][a-z0-9_]*$");

    private final ProductCategoryMapper categoryMapper;
    private final ProductMapper productMapper;
    private final PlatformScopeGuard platformScopeGuard;
    private final OptionsCache optionsCache;
    private final IndustryScope industryScope;
    private final HsTariffService tariffService;
    private final LogService logService;

    @Override
    public PageResult<CategoryVO> page(CategoryQuery query) {
        LambdaQueryWrapper<ProductCategoryDO> wrapper = new LambdaQueryWrapper<ProductCategoryDO>()
                .eq(ProductCategoryDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                .isNull(ProductCategoryDO::getDeletedAt)
                .eq(query.getStatus() != null, ProductCategoryDO::getStatus, query.getStatus())
                .isNull(query.getParentId() == null, ProductCategoryDO::getParentId)
                .eq(query.getParentId() != null, ProductCategoryDO::getParentId, query.getParentId())
                .orderByAsc(ProductCategoryDO::getSortOrder)
                .orderByAsc(ProductCategoryDO::getId);
        if (StringUtils.hasText(query.getKeyword())) {
            String keyword = LikeUtils.escape(query.getKeyword().trim());
            wrapper.and(w -> w.like(ProductCategoryDO::getCategoryCode, keyword)
                    .or().like(ProductCategoryDO::getCategoryName, keyword)
                    .or().like(ProductCategoryDO::getCategoryNameZh, keyword));
        }
        Set<Long> scope = scopeOf(query.getIndustryCode());
        if (scope != null) {
            if (scope.isEmpty()) {
                return PageResult.of(0L, List.of());
            }
            wrapper.in(ProductCategoryDO::getId, scope);
        }
        Page<ProductCategoryDO> page = categoryMapper.selectPage(
                new Page<>(query.pageOrDefault(), query.pageSizeOrDefault()), wrapper);

        Map<Long, Long> counts = productCounts(page.getRecords());
        List<CategoryVO> records = new ArrayList<>(page.getRecords().size());
        for (ProductCategoryDO category : page.getRecords()) {
            records.add(toVO(category, counts.getOrDefault(category.getId(), 0L)));
        }
        fillHs(records);
        return PageResult.of(page.getTotal(), records);
    }

    @Override
    public List<CategoryOptionVO> options(Integer level) {
        Set<Long> visible = industryScope.visibleCategoryIds();
        List<CategoryOptionVO> all = visible == null ? allOptions()
                : allOptions().stream().filter(o -> visible.contains(o.getId())).toList();
        if (level != null && level == 0) {
            return all;
        }
        boolean subLevel = level != null && level == 2;
        return all.stream().filter(o -> (o.getParentId() != null) == subLevel).toList();
    }

    /** 全部启用品类（两级都有），缓存整份清单，按层级在内存里过滤 */
    private List<CategoryOptionVO> allOptions() {
        List<CategoryOptionVO> cached = optionsCache.get(ProductConstants.CACHE_KEY_CATEGORY_OPTIONS,
                CategoryOptionVO.class);
        if (cached != null) {
            return cached;
        }
        List<ProductCategoryDO> categories = categoryMapper.selectList(new LambdaQueryWrapper<ProductCategoryDO>()
                .eq(ProductCategoryDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                .isNull(ProductCategoryDO::getDeletedAt)
                .eq(ProductCategoryDO::getStatus, ProductConstants.STATUS_ENABLED)
                .orderByAsc(ProductCategoryDO::getSortOrder)
                .orderByAsc(ProductCategoryDO::getId));
        List<CategoryOptionVO> options = new ArrayList<>(categories.size());
        for (ProductCategoryDO category : categories) {
            CategoryOptionVO vo = new CategoryOptionVO();
            vo.setId(category.getId());
            vo.setCategoryCode(category.getCategoryCode());
            vo.setCategoryName(category.getCategoryName());
            vo.setCategoryNameZh(category.getCategoryNameZh());
            vo.setParentId(category.getParentId());
            vo.setDescription(category.getDescription());
            vo.setDescriptionZh(category.getDescriptionZh());
            options.add(vo);
        }
        optionsCache.put(ProductConstants.CACHE_KEY_CATEGORY_OPTIONS, options);
        return options;
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public CategoryVO create(SaveCategoryRequest req) {
        platformScopeGuard.requirePlatform();
        String code = validCode(req.getCategoryCode());
        String name = TextRules.required(req.getCategoryName(), "品类名称", NAME_MAX);
        Long parentId = validParent(req.getParentId(), null);
        String nameZh = validNameZh(req.getCategoryNameZh(), parentId);
        assertCodeFree(code, null);
        List<NameCheckVO.Item> similar = requireDistinct(nameZh, name, parentId, null, req.getDistinctReason());

        ProductCategoryDO category = new ProductCategoryDO();
        category.setParentId(parentId);
        category.setCategoryNameZh(nameZh);
        category.setTenantId(ProductConstants.PLATFORM_TENANT_ID);
        category.setCategoryCode(code);
        category.setCategoryName(name);
        category.setDescription(TextRules.optional(req.getDescription(), "英文简介", ProductConstants.DESCRIPTION_MAX));
        category.setDescriptionZh(TextRules.optional(req.getDescriptionZh(), "中文简介", ProductConstants.DESCRIPTION_MAX));
        category.setSortOrder(req.getSortOrder() == null ? 0 : req.getSortOrder());
        category.setIndustryCode(parentId == null ? industryScope.industryOrDefault(req.getIndustryCode()) : "");
        category.setHsCode(CategoryHsCodes.normalize(req.getHsCode()));
        category.setStatus(ProductConstants.STATUS_ENABLED);
        try {
            categoryMapper.insert(category);
        } catch (DuplicateKeyException e) {
            throw duplicate(null, false, e);
        }
        logDistinct(name, similar, req.getDistinctReason());
        optionsCache.evictAfterCommit(ProductConstants.CACHE_KEY_CATEGORY_OPTIONS);
        return toVO(category, 0L);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public CategoryVO update(Long id, SaveCategoryRequest req) {
        platformScopeGuard.requirePlatform();
        ProductCategoryDO current = getActive(id);
        String code = validCode(req.getCategoryCode());
        String name = TextRules.required(req.getCategoryName(), "品类名称", NAME_MAX);
        long usage = countProducts(id);
        Long parentId = validParent(req.getParentId(), current);
        String nameZh = validNameZh(req.getCategoryNameZh(), parentId);
        if (!code.equals(current.getCategoryCode())) {
            if (usage > 0) {
                throw BizException.of(ProductErrorCodes.CATEGORY_CODE_IMMUTABLE,
                        "该品类下已有 " + usage + " 个商品，编码已被使用，不可修改", Map.of("usageCount", usage));
            }
            assertCodeFree(code, id);
        }
        // 只查改过的名称；换了上级时两个名称都查。都没变时不查，老数据照常编辑
        boolean moved = !Objects.equals(parentId, current.getParentId());
        String checkZh = moved || !NameDedupe.key(nameZh).equals(NameDedupe.key(current.getCategoryNameZh())) ? nameZh : "";
        String checkName = moved || !NameDedupe.same(name, current.getCategoryName()) ? name : "";
        List<NameCheckVO.Item> similar = requireDistinct(checkZh, checkName, parentId, id, req.getDistinctReason());

        ProductCategoryDO change = new ProductCategoryDO();
        change.setId(id);
        change.setCategoryCode(code);
        change.setCategoryName(name);
        change.setCategoryNameZh(nameZh);
        change.setDescription(TextRules.optional(req.getDescription(), "英文简介", ProductConstants.DESCRIPTION_MAX));
        change.setDescriptionZh(TextRules.optional(req.getDescriptionZh(), "中文简介", ProductConstants.DESCRIPTION_MAX));
        change.setSortOrder(req.getSortOrder() == null ? current.getSortOrder() : req.getSortOrder());
        change.setHsCode(req.getHsCode() == null ? current.getHsCode() : CategoryHsCodes.normalize(req.getHsCode()));
        change.setIndustryCode(parentId != null ? ""
                : StringUtils.hasText(req.getIndustryCode()) || !StringUtils.hasText(current.getIndustryCode())
                ? industryScope.industryOrDefault(req.getIndustryCode()) : current.getIndustryCode());
        try {
            categoryMapper.updateById(change);
            if (!Objects.equals(parentId, current.getParentId())) {
                // 只带部分字段的 updateById 不会把 null 写回，一级 / 细分之间切换时单独更新 parent_id
                categoryMapper.update(new ProductCategoryDO(), new LambdaUpdateWrapper<ProductCategoryDO>()
                        .set(ProductCategoryDO::getParentId, parentId)
                        .eq(ProductCategoryDO::getId, id));
            }
        } catch (DuplicateKeyException e) {
            throw duplicate(null, false, e);
        }
        logDistinct(name, similar, req.getDistinctReason());
        optionsCache.evictAfterCommit(ProductConstants.CACHE_KEY_CATEGORY_OPTIONS);
        return toVO(getActive(id), usage);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void updateStatus(Long id, Integer status) {
        platformScopeGuard.requirePlatform();
        int value = TextRules.status(status);
        getActive(id);
        ProductCategoryDO change = new ProductCategoryDO();
        change.setId(id);
        change.setStatus(value);
        categoryMapper.updateById(change);
        optionsCache.evictAfterCommit(ProductConstants.CACHE_KEY_CATEGORY_OPTIONS);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void delete(Long id) {
        platformScopeGuard.requirePlatform();
        getActive(id);
        long usage = countProducts(id);
        if (usage > 0) {
            throw BizException.of(ProductErrorCodes.CATEGORY_IN_USE,
                    "已有 " + usage + " 个商品使用该品类，请先停用", Map.of("usageCount", usage));
        }
        if (countChildren(id) > 0) {
            throw BizException.of(ProductErrorCodes.CATEGORY_HAS_CHILDREN, "该品类下还有细分品类，请先删除或移走细分品类");
        }
        long supplierUsage = categoryMapper.countSupplierScopes(id);
        if (supplierUsage > 0) {
            throw BizException.of(ProductErrorCodes.CATEGORY_IN_USE, "该品类已被供应商主营产品使用，可改为停用",
                    Map.of("supplierUsageCount", supplierUsage));
        }
        ProductCategoryDO change = new ProductCategoryDO();
        change.setId(id);
        change.setDeletedAt(LocalDateTime.now());
        categoryMapper.updateById(change);
        optionsCache.evictAfterCommit(ProductConstants.CACHE_KEY_CATEGORY_OPTIONS);
    }

    @Override
    public List<CategoryVO> tree(String industryCode) {
        Set<Long> scope = scopeOf(industryCode);
        if (scope != null && scope.isEmpty()) {
            return List.of();
        }
        List<ProductCategoryDO> all = categoryMapper.selectList(new LambdaQueryWrapper<ProductCategoryDO>()
                .eq(ProductCategoryDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                .isNull(ProductCategoryDO::getDeletedAt)
                .in(scope != null, ProductCategoryDO::getId, scope)
                .orderByAsc(ProductCategoryDO::getSortOrder)
                .orderByAsc(ProductCategoryDO::getId));
        Map<Long, Long> counts = productCounts(all);
        Map<Long, List<CategoryVO>> children = new HashMap<>(all.size() * 2);
        List<CategoryVO> roots = new ArrayList<>();
        List<CategoryVO> flat = new ArrayList<>(all.size());
        for (ProductCategoryDO c : all) {
            CategoryVO vo = toVO(c, counts.getOrDefault(c.getId(), 0L));
            flat.add(vo);
            if (c.getParentId() == null) {
                vo.setChildren(children.computeIfAbsent(c.getId(), k -> new ArrayList<>()));
                roots.add(vo);
            } else {
                children.computeIfAbsent(c.getParentId(), k -> new ArrayList<>()).add(vo);
            }
        }
        fillHs(flat);
        return roots;
    }

    /** 列表的品类范围：租户账号固定为本租户行业；平台账号按筛选的行业，不筛选时不限（null） */
    private Set<Long> scopeOf(String industryFilter) {
        Set<Long> visible = industryScope.visibleCategoryIds();
        if (visible != null) {
            return visible;
        }
        return StringUtils.hasText(industryFilter) ? industryScope.categoryIdsOf(industryFilter.trim()) : null;
    }

    /**
     * 上级品类校验：为空表示一级；否则上级必须是未删除的一级品类，且自己不能有细分品类（最多两级）。
     * current 为空表示新建。
     */
    private Long validParent(Long parentId, ProductCategoryDO current) {
        if (parentId == null) {
            return null;
        }
        if (current != null && parentId.equals(current.getId())) {
            throw BizException.of(ProductErrorCodes.CATEGORY_LEVEL_INVALID, "品类不能以自己为上级");
        }
        ProductCategoryDO parent = getActive(parentId);
        if (parent.getParentId() != null) {
            throw BizException.of(ProductErrorCodes.CATEGORY_LEVEL_INVALID, "品类最多两级，不能在细分品类下再建品类");
        }
        if (current != null && countChildren(current.getId()) > 0) {
            throw BizException.of(ProductErrorCodes.CATEGORY_LEVEL_INVALID, "该品类下还有细分品类，不能挂到其他品类下");
        }
        return parentId;
    }

    private static String validNameZh(String raw, Long parentId) {
        return parentId != null
                ? TextRules.required(raw, "中文名称", NAME_ZH_MAX)
                : TextRules.optional(raw, "中文名称", NAME_ZH_MAX);
    }

    @Override
    public NameCheckVO checkName(String nameZh, String name, Long parentId, Long excludeId) {
        if (!StringUtils.hasText(nameZh) && !StringUtils.hasText(name)) {
            return new NameCheckVO(null, List.of());
        }
        List<ProductCategoryDO> siblings = categoryMapper.selectList(new LambdaQueryWrapper<ProductCategoryDO>()
                .eq(ProductCategoryDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                .isNull(ProductCategoryDO::getDeletedAt)
                .isNull(parentId == null, ProductCategoryDO::getParentId)
                .eq(parentId != null, ProductCategoryDO::getParentId, parentId)
                .ne(excludeId != null, ProductCategoryDO::getId, excludeId)
                .orderByAsc(ProductCategoryDO::getSortOrder)
                .orderByAsc(ProductCategoryDO::getId));
        Map<Long, Long> counts = productCounts(siblings);
        List<NameCheckVO.Item> similar = new ArrayList<>();
        for (ProductCategoryDO c : siblings) {
            // 依据写明是中文名还是英文名，页面把提示放在对应的输入框下面
            boolean sameZh = NameDedupe.same(nameZh, c.getCategoryNameZh());
            if (sameZh || NameDedupe.same(name, c.getCategoryName())) {
                return new NameCheckVO(item(c, sameZh ? "中文名相同" : "英文名相同", counts), List.of());
            }
            String byZh = NameDedupe.similarZh(nameZh, c.getCategoryNameZh());
            String byEn = NameDedupe.similar(name, c.getCategoryName());
            if ((byZh != null || byEn != null) && similar.size() < ProductConstants.SIMILAR_MAX) {
                String why = byZh != null ? "中文名包含" : NameDedupe.SPELLING.equals(byEn) ? "英文名拼写接近" : "英文名包含";
                similar.add(item(c, why, counts));
            }
        }
        return new NameCheckVO(null, similar);
    }

    private static NameCheckVO.Item item(ProductCategoryDO c, String reason, Map<Long, Long> counts) {
        return new NameCheckVO.Item(c.getId(), label(c), reason, counts.getOrDefault(c.getId(), 0L), c.getStatus());
    }

    private String where(Long parentId) {
        return parentId == null ? "一级品类里" : "「" + label(getActive(parentId)) + "」下";
    }

    private static String label(ProductCategoryDO c) {
        return StringUtils.hasText(c.getCategoryNameZh()) ? c.getCategoryNameZh() + " " + c.getCategoryName() : c.getCategoryName();
    }

    /** 相同的拒绝；相似的没填区别说明时拒绝，填了返回相似的品类（记日志用） */
    private List<NameCheckVO.Item> requireDistinct(String nameZh, String name, Long parentId, Long excludeId, String rawReason) {
        NameCheckVO check = checkName(nameZh, name, parentId, excludeId);
        NameCheckVO.Item same = check.getSame();
        if (same != null) {
            throw BizException.of(ProductErrorCodes.CATEGORY_DUPLICATE, where(parentId) + "已有「" + same.getName() + "」，不能重复新建"
                    + (Objects.equals(same.getStatus(), ProductConstants.STATUS_ENABLED) ? "" : "；该品类已停用，可以启用"),
                    Map.of("existingId", same.getId(), "existingName", same.getName()));
        }
        String reason = TextRules.optional(rawReason, "区别说明", ProductConstants.DISTINCT_REASON_MAX);
        if (!check.getSimilar().isEmpty() && reason.isEmpty()) {
            throw BizException.of(ProductErrorCodes.CATEGORY_SIMILAR, where(parentId) + "有相似的品类："
                    + String.join("、", check.getSimilar().stream().map(NameCheckVO.Item::getName).toList())
                    + "。不是同一品类时请填写区别说明", Map.of("similar", check.getSimilar()));
        }
        return check.getSimilar();
    }

    private void logDistinct(String name, List<NameCheckVO.Item> similar, String reason) {
        if (!similar.isEmpty()) {
            logService.recordOperateLog("品类管理", "确认不是同一品类", null, Map.of("category", name,
                    "similar", similar.stream().map(NameCheckVO.Item::getName).toList(), "reason", reason.trim()));
        }
    }

    private long countChildren(Long id) {
        return categoryMapper.selectCount(new LambdaQueryWrapper<ProductCategoryDO>()
                .eq(ProductCategoryDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                .eq(ProductCategoryDO::getParentId, id)
                .isNull(ProductCategoryDO::getDeletedAt));
    }

    private ProductCategoryDO getActive(Long id) {
        ProductCategoryDO category = id == null ? null : categoryMapper.selectOne(
                new LambdaQueryWrapper<ProductCategoryDO>()
                        .eq(ProductCategoryDO::getId, id)
                        .eq(ProductCategoryDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                        .isNull(ProductCategoryDO::getDeletedAt));
        if (category == null) {
            throw BizException.of(ProductErrorCodes.CATEGORY_NOT_FOUND, "品类不存在");
        }
        return category;
    }

    private static String validCode(String raw) {
        String code = TextRules.required(raw, "品类编码", CODE_MAX);
        if (!CODE_PATTERN.matcher(code).matches()) {
            throw BizException.of(ProductErrorCodes.PARAM_INVALID,
                    "品类编码格式不合法，须以小写字母开头，只含小写字母、数字和下划线");
        }
        return code;
    }

    /** 编码唯一性检查包含已软删除的行（唯一键也包含它们） */
    private void assertCodeFree(String code, Long excludeId) {
        ProductCategoryDO existing = categoryMapper.selectOne(new LambdaQueryWrapper<ProductCategoryDO>()
                .eq(ProductCategoryDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                .eq(ProductCategoryDO::getCategoryCode, code)
                .ne(excludeId != null, ProductCategoryDO::getId, excludeId)
                .last("LIMIT 1"));
        if (existing != null) {
            throw duplicate(existing.getId(), existing.getDeletedAt() != null, null);
        }
    }

    private BizException duplicate(Long existingId, boolean deleted, Throwable cause) {
        Map<String, Object> detail = new HashMap<>(4);
        detail.put("existingId", existingId);
        detail.put("deleted", deleted);
        BizException e = BizException.of(ProductErrorCodes.CATEGORY_DUPLICATE,
                deleted ? "同编码品类曾被删除，不能重复创建" : "品类编码已存在", detail);
        if (cause != null) {
            e.initCause(cause);
        }
        return e;
    }

    private long countProducts(Long categoryId) {
        return productMapper.selectCount(new LambdaQueryWrapper<ProductDO>()
                .eq(ProductDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                .eq(ProductDO::getCategoryId, categoryId)
                .isNull(ProductDO::getDeletedAt));
    }

    /** 各品类的商品数：一级品类包含其下细分品类的商品 */
    private Map<Long, Long> productCounts(List<ProductCategoryDO> categories) {
        if (categories.isEmpty()) {
            return Map.of();
        }
        List<Long> topIds = categories.stream().filter(c -> c.getParentId() == null).map(ProductCategoryDO::getId).toList();
        List<ProductCategoryDO> children = topIds.isEmpty() ? List.of() : categoryMapper.selectList(
                new LambdaQueryWrapper<ProductCategoryDO>()
                        .select(ProductCategoryDO::getId, ProductCategoryDO::getParentId)
                        .in(ProductCategoryDO::getParentId, topIds)
                        .isNull(ProductCategoryDO::getDeletedAt));
        Set<Long> ids = new HashSet<>(categories.size() + children.size());
        categories.forEach(c -> ids.add(c.getId()));
        children.forEach(c -> ids.add(c.getId()));
        Map<Long, Long> own = toCountMap(productMapper.countByCategoryIds(new ArrayList<>(ids)));
        Map<Long, Long> counts = new HashMap<>(categories.size() * 2);
        categories.forEach(c -> counts.put(c.getId(), own.getOrDefault(c.getId(), 0L)));
        for (ProductCategoryDO child : children) {
            counts.computeIfPresent(child.getParentId(), (k, v) -> v + own.getOrDefault(child.getId(), 0L));
        }
        return counts;
    }

    private static Map<Long, Long> toCountMap(Collection<IdCount> rows) {
        Map<Long, Long> map = new HashMap<>(rows.size() * 2);
        for (IdCount row : rows) {
            map.put(row.getId(), row.getCnt());
        }
        return map;
    }

    /** 实际使用的默认海关编码（细分品类没填时沿用上级）与对应的关税参考概况 */
    private void fillHs(Collection<CategoryVO> vos) {
        Set<Long> parentIds = new HashSet<>();
        vos.forEach(v -> {
            if (!StringUtils.hasText(v.getHsCode()) && v.getParentId() != null) {
                parentIds.add(v.getParentId());
            }
        });
        Map<Long, String> parentCodes = new HashMap<>();
        if (!parentIds.isEmpty()) {
            categoryMapper.selectBatchIds(parentIds).forEach(p -> parentCodes.put(p.getId(), p.getHsCode()));
        }
        for (CategoryVO v : vos) {
            boolean own = StringUtils.hasText(v.getHsCode());
            String parent = v.getParentId() == null ? null : parentCodes.get(v.getParentId());
            v.setEffectiveHsCode(own ? v.getHsCode() : StringUtils.hasText(parent) ? parent : "");
            v.setHsInherited(!own && StringUtils.hasText(parent));
        }
        Map<String, HsTariffService.Summary> summaries = tariffService.summaries(
                vos.stream().map(v -> CategoryHsCodes.hs6(v.getEffectiveHsCode())).filter(StringUtils::hasText).toList());
        for (CategoryVO v : vos) {
            HsTariffService.Summary s = summaries.get(CategoryHsCodes.hs6(v.getEffectiveHsCode()));
            if (s != null) {
                v.setTariffFilled(s.filled());
                v.setTariffTotal(s.total());
                v.setTariffMissing(s.missing());
                v.setTariffRange(s.range());
            }
        }
    }

    private static CategoryVO toVO(ProductCategoryDO category, long productCount) {
        CategoryVO vo = new CategoryVO();
        vo.setHsCode(category.getHsCode());
        vo.setId(category.getId());
        vo.setCategoryCode(category.getCategoryCode());
        vo.setCategoryName(category.getCategoryName());
        vo.setCategoryNameZh(category.getCategoryNameZh());
        vo.setParentId(category.getParentId());
        vo.setIndustryCode(category.getIndustryCode());
        vo.setDescription(category.getDescription());
        vo.setDescriptionZh(category.getDescriptionZh());
        vo.setSortOrder(category.getSortOrder());
        vo.setStatus(category.getStatus());
        vo.setProductCount(productCount);
        vo.setCreateBy(category.getCreateBy());
        vo.setCreateTime(category.getCreateTime());
        vo.setUpdateBy(category.getUpdateBy());
        vo.setUpdateTime(category.getUpdateTime());
        return vo;
    }
}
