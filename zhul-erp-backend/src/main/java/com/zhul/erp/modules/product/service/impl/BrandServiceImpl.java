package com.zhul.erp.modules.product.service.impl;

import java.util.Objects;
import com.zhul.erp.modules.system.service.LogService;
import com.zhul.erp.modules.product.support.NameDedupe;
import com.zhul.erp.modules.product.dto.NameCheckVO;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.common.result.StatusCounts;
import com.zhul.erp.modules.media.support.MediaRekey;
import com.zhul.erp.modules.product.constants.ProductConstants;
import com.zhul.erp.modules.product.constants.ProductErrorCodes;
import com.zhul.erp.modules.product.dto.BrandOptionVO;
import com.zhul.erp.modules.product.dto.BrandQuery;
import com.zhul.erp.modules.product.dto.BrandVO;
import com.zhul.erp.modules.product.dto.SaveBrandRequest;
import com.zhul.erp.modules.product.entity.ProductBrandAliasDO;
import com.zhul.erp.modules.product.entity.ProductBrandDO;
import com.zhul.erp.modules.product.entity.ProductDO;
import com.zhul.erp.modules.product.repository.IdCount;
import com.zhul.erp.modules.product.repository.ProductBrandAliasMapper;
import com.zhul.erp.modules.product.repository.ProductBrandMapper;
import com.zhul.erp.modules.product.repository.ProductMapper;
import com.zhul.erp.modules.product.service.BrandService;
import com.zhul.erp.modules.product.support.BrandResolver;
import com.zhul.erp.modules.product.support.CountryCatalog;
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
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

@Service
@RequiredArgsConstructor
public class BrandServiceImpl implements BrandService {

    private static final int NAME_MAX = 64;
    private static final Pattern HEX_COLOR = Pattern.compile("^#[0-9A-Fa-f]{6}$");

    private final ProductBrandMapper brandMapper;
    private final ProductMapper productMapper;
    private final PlatformScopeGuard platformScopeGuard;
    private final OptionsCache optionsCache;
    private final CountryCatalog countryCatalog;
    private final ProductBrandAliasMapper aliasMapper;
    private final IndustryScope industryScope;
    private final MediaRekey mediaRekey;
    private final LogService logService;

    @Override
    public PageResult<BrandVO> page(BrandQuery query) {
        Set<Long> scope = scopeOf(query.getIndustryCode());
        if (scope != null && scope.isEmpty()) {
            return PageResult.<BrandVO>of(0L, List.of()).withStatusCounts(Map.of());
        }
        List<Long> aliasHits = StringUtils.hasText(query.getKeyword())
                ? aliasHits(LikeUtils.escape(query.getKeyword().trim())) : List.of();
        // 状态下拉的数量：除状态外的同一组条件（UI-139 第 7 批）
        Map<Integer, Long> statusCounts = StatusCounts.of(brandMapper, filtered(query, aliasHits, scope, true),
                ProductBrandDO::getStatus);
        LambdaQueryWrapper<ProductBrandDO> wrapper = filtered(query, aliasHits, scope, true)
                .eq(query.getStatus() != null, ProductBrandDO::getStatus, query.getStatus())
                .orderByDesc(ProductBrandDO::getBrandLevel)
                .orderByAsc(ProductBrandDO::getBrandName)
                .orderByAsc(ProductBrandDO::getId);
        Page<ProductBrandDO> page = brandMapper.selectPage(
                new Page<>(query.pageOrDefault(), query.pageSizeOrDefault()), wrapper);
        Map<Long, List<String>> industries = industryScope.industriesOfBrands(
                page.getRecords().stream().map(ProductBrandDO::getId).toList());

        Map<Long, Long> counts = toCountMap(page.getRecords().isEmpty() ? List.of()
                : productMapper.countByBrandIds(page.getRecords().stream().map(ProductBrandDO::getId).toList()));
        Map<Long, List<String>> aliases = aliasesOf(page.getRecords().stream().map(ProductBrandDO::getId).toList());
        List<BrandVO> records = new ArrayList<>(page.getRecords().size());
        for (ProductBrandDO brand : page.getRecords()) {
            BrandVO vo = toVO(brand, counts.getOrDefault(brand.getId(), 0L));
            vo.setAliases(aliases.getOrDefault(brand.getId(), List.of()));
            vo.setIndustryCodes(industries.getOrDefault(brand.getId(), List.of()));
            records.add(vo);
        }
        return PageResult.of(page.getTotal(), records).withStatusCounts(statusCounts);
    }

    /**
     * 品牌列表除状态外的条件（列表、状态数量、等级数量共用）；aliasHits 是别名命中的品牌，scope 为 null 时不限行业，
     * withLevel 为假时不带等级条件（等级页签的数量用）
     */
    private static LambdaQueryWrapper<ProductBrandDO> filtered(BrandQuery query, List<Long> aliasHits, Set<Long> scope,
                                                               boolean withLevel) {
        LambdaQueryWrapper<ProductBrandDO> wrapper = new LambdaQueryWrapper<ProductBrandDO>()
                .eq(ProductBrandDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                .isNull(ProductBrandDO::getDeletedAt)
                .eq(withLevel && query.getBrandLevel() != null, ProductBrandDO::getBrandLevel, query.getBrandLevel())
                .eq(StringUtils.hasText(query.getCountry()), ProductBrandDO::getCountry, query.getCountry())
                .in(scope != null, ProductBrandDO::getId, scope);
        if (StringUtils.hasText(query.getKeyword())) {
            String keyword = LikeUtils.escape(query.getKeyword().trim());
            wrapper.and(w -> w.like(ProductBrandDO::getBrandName, keyword)
                    .or(!aliasHits.isEmpty(), x -> x.in(ProductBrandDO::getId, aliasHits)));
        }
        return wrapper;
    }

    /** 别名命中的品牌（keyword 已转义） */
    private List<Long> aliasHits(String keyword) {
        return aliasMapper.selectList(new LambdaQueryWrapper<ProductBrandAliasDO>()
                        .eq(ProductBrandAliasDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                        .like(ProductBrandAliasDO::getAliasKey, keyword.toLowerCase(Locale.ROOT)))
                .stream().map(ProductBrandAliasDO::getBrandId).distinct().toList();
    }

    @Override
    public List<BrandOptionVO> options() {
        Set<Long> visible = industryScope.visibleBrandIds();
        List<BrandOptionVO> all = allOptions();
        return visible == null ? all : all.stream().filter(o -> visible.contains(o.getId())).toList();
    }

    /** 全部行业的品牌选项（缓存的是这一份，读取时再按行业过滤） */
    private List<BrandOptionVO> allOptions() {
        List<BrandOptionVO> cached = optionsCache.get(ProductConstants.CACHE_KEY_BRAND_OPTIONS, BrandOptionVO.class);
        if (cached != null) {
            return cached;
        }
        List<ProductBrandDO> brands = brandMapper.selectList(new LambdaQueryWrapper<ProductBrandDO>()
                .eq(ProductBrandDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                .isNull(ProductBrandDO::getDeletedAt)
                .eq(ProductBrandDO::getStatus, ProductConstants.STATUS_ENABLED)
                .orderByDesc(ProductBrandDO::getBrandLevel)
                .orderByAsc(ProductBrandDO::getBrandName)
                .orderByAsc(ProductBrandDO::getId));
        Map<Long, List<String>> aliases = aliasesOf(brands.stream().map(ProductBrandDO::getId).toList());
        List<BrandOptionVO> options = new ArrayList<>(brands.size());
        for (ProductBrandDO brand : brands) {
            BrandOptionVO vo = new BrandOptionVO();
            vo.setId(brand.getId());
            vo.setBrandName(brand.getBrandName());
            vo.setLogoUrl(brand.getLogoUrl());
            vo.setDescription(brand.getDescription());
            vo.setDescriptionZh(brand.getDescriptionZh());
            vo.setBrandLevel(brand.getBrandLevel());
            vo.setIsGenuine(brand.getIsGenuine());
            vo.setAliases(aliases.getOrDefault(brand.getId(), List.of()));
            options.add(vo);
        }
        optionsCache.put(ProductConstants.CACHE_KEY_BRAND_OPTIONS, options);
        return options;
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public BrandVO create(SaveBrandRequest req) {
        platformScopeGuard.requirePlatform();
        String name = TextRules.required(req.getBrandName(), "品牌名称", NAME_MAX);
        assertNameFree(name, null);
        List<NameCheckVO.Item> similar = requireDistinct(name, null, req.getDistinctReason());
        List<String> aliases = validAliases(req.getAliases(), name, null);

        ProductBrandDO brand = new ProductBrandDO();
        brand.setTenantId(ProductConstants.PLATFORM_TENANT_ID);
        brand.setBrandName(name);
        brand.setCountry(validCountry(req.getCountry()));
        brand.setLogoUrl(TextRules.optional(req.getLogoUrl(), "Logo 地址", 256));
        brand.setBrandColor(validColor(req.getBrandColor()));
        brand.setDescription(TextRules.optional(req.getDescription(), "英文简介", ProductConstants.DESCRIPTION_MAX));
        brand.setDescriptionZh(TextRules.optional(req.getDescriptionZh(), "中文简介", ProductConstants.DESCRIPTION_MAX));
        brand.setBrandLevel(level(req.getBrandLevel(), ProductConstants.BRAND_LEVEL_NORMAL));
        brand.setIsGenuine(genuine(req.getIsGenuine(), 1));
        brand.setStatus(ProductConstants.STATUS_ENABLED);
        List<String> industries = industriesForCreate(req.getIndustryCodes());
        try {
            brandMapper.insert(brand);
        } catch (DuplicateKeyException e) {
            throw duplicate(null, false, e);
        }
        if (aliases != null) {
            replaceAliases(brand.getId(), aliases);
        }
        industryScope.replaceBrandIndustries(brand.getId(), industries);
        logDistinct(name, similar, req.getDistinctReason());
        optionsCache.evictAfterCommit(ProductConstants.CACHE_KEY_BRAND_OPTIONS);
        return withAliases(toVO(brand, 0L));
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public BrandVO update(Long id, SaveBrandRequest req) {
        platformScopeGuard.requirePlatform();
        ProductBrandDO current = getActive(id);
        String name = TextRules.required(req.getBrandName(), "品牌名称", NAME_MAX);
        assertNameFree(name, id);
        // 名称没变（或只改了大小写、符号）时不查相似，老数据照常编辑
        List<NameCheckVO.Item> similar = NameDedupe.same(name, current.getBrandName()) ? List.of()
                : requireDistinct(name, id, req.getDistinctReason());
        List<String> aliases = validAliases(req.getAliases(), name, id);

        // 用只带变更字段的新对象更新，才能触发 update_time / update_by 的自动填充
        ProductBrandDO change = new ProductBrandDO();
        change.setId(id);
        change.setBrandName(name);
        change.setCountry(validCountry(req.getCountry()));
        change.setLogoUrl(TextRules.optional(req.getLogoUrl(), "Logo 地址", 256));
        change.setBrandColor(validColor(req.getBrandColor()));
        change.setDescription(TextRules.optional(req.getDescription(), "英文简介", ProductConstants.DESCRIPTION_MAX));
        change.setDescriptionZh(TextRules.optional(req.getDescriptionZh(), "中文简介", ProductConstants.DESCRIPTION_MAX));
        change.setBrandLevel(level(req.getBrandLevel(), current.getBrandLevel()));
        change.setIsGenuine(genuine(req.getIsGenuine(), current.getIsGenuine()));
        List<String> industries = req.getIndustryCodes() == null ? null : industryScope.requireIndustries(req.getIndustryCodes());
        try {
            brandMapper.updateById(change);
        } catch (DuplicateKeyException e) {
            throw duplicate(null, false, e);
        }
        if (aliases != null) {
            replaceAliases(id, aliases);
        }
        if (industries != null) {
            industryScope.replaceBrandIndustries(id, industries);
        }
        logDistinct(name, similar, req.getDistinctReason());
        optionsCache.evictAfterCommit(ProductConstants.CACHE_KEY_BRAND_OPTIONS);
        return withAliases(toVO(getActive(id), countProducts(id)));
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void addAlias(Long brandId, String alias) {
        platformScopeGuard.requirePlatform();
        ProductBrandDO brand = getActive(brandId);
        List<String> valid = validAliases(List.of(alias), brand.getBrandName(), brandId);
        Set<String> existing = new HashSet<>(aliasesOf(List.of(brandId)).getOrDefault(brandId, List.of()).stream()
                .map(BrandResolver::key).toList());
        for (String a : valid) {
            if (existing.add(BrandResolver.key(a))) {
                ProductBrandAliasDO row = new ProductBrandAliasDO();
                row.setTenantId(ProductConstants.PLATFORM_TENANT_ID);
                row.setBrandId(brandId);
                row.setAlias(a);
                row.setAliasKey(BrandResolver.key(a));
                aliasMapper.insert(row);
            }
        }
        // 素材：新别名写法的素材改归这个品牌（BUS-125）
        mediaRekey.rekeyAll();
        optionsCache.evictAfterCommit(ProductConstants.CACHE_KEY_BRAND_OPTIONS);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void updateStatus(Long id, Integer status) {
        platformScopeGuard.requirePlatform();
        int value = TextRules.status(status);
        getActive(id);
        ProductBrandDO change = new ProductBrandDO();
        change.setId(id);
        change.setStatus(value);
        brandMapper.updateById(change);
        optionsCache.evictAfterCommit(ProductConstants.CACHE_KEY_BRAND_OPTIONS);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void delete(Long id) {
        platformScopeGuard.requirePlatform();
        getActive(id);
        long usage = countProducts(id);
        if (usage > 0) {
            throw BizException.of(ProductErrorCodes.BRAND_IN_USE,
                    "已有 " + usage + " 个商品使用该品牌，请先停用", Map.of("usageCount", usage));
        }
        long supplierUsage = brandMapper.countSupplierScopes(id);
        if (supplierUsage > 0) {
            throw BizException.of(ProductErrorCodes.BRAND_IN_USE, "该品牌已被供应商主营产品使用，可改为停用",
                    Map.of("supplierUsageCount", supplierUsage));
        }
        ProductBrandDO change = new ProductBrandDO();
        change.setId(id);
        change.setDeletedAt(LocalDateTime.now());
        brandMapper.updateById(change);
        optionsCache.evictAfterCommit(ProductConstants.CACHE_KEY_BRAND_OPTIONS);
    }

    @Override
    public NameCheckVO checkName(String name, Long excludeId) {
        if (!StringUtils.hasText(name)) {
            return new NameCheckVO(null, List.of());
        }
        List<ProductBrandDO> brands = otherBrands(excludeId);
        Map<Long, List<String>> aliases = aliasesOf(brands.stream().map(ProductBrandDO::getId).toList());
        // 租户审核候选时，相似的只列本公司行业可见的品牌；相同的不论行业都不能再建
        Set<Long> visible = industryScope.visibleBrandIds();
        List<NameCheckVO.Item> spelling = new ArrayList<>();
        List<NameCheckVO.Item> contains = new ArrayList<>();
        NameCheckVO.Item same = null;
        for (ProductBrandDO b : brands) {
            List<String> own = aliases.getOrDefault(b.getId(), List.of());
            if (NameDedupe.same(name, b.getBrandName())) {
                same = item(b, "写法相同");
                break;
            }
            String sameAlias = own.stream().filter(a -> NameDedupe.same(name, a)).findFirst().orElse(null);
            if (sameAlias != null) {
                same = item(b, "别名 " + sameAlias);
                break;
            }
            if (visible != null && !visible.contains(b.getId())) {
                continue;
            }
            String why = NameDedupe.similar(name, b.getBrandName());
            for (String a : own) {
                if (NameDedupe.SPELLING.equals(why)) {
                    break;
                }
                String byAlias = NameDedupe.similar(name, a);
                if (byAlias != null && (why == null || NameDedupe.SPELLING.equals(byAlias))) {
                    why = byAlias;
                }
            }
            if (why != null) {
                (NameDedupe.SPELLING.equals(why) ? spelling : contains).add(item(b, why));
            }
        }
        if (same != null) {
            same.setProductCount(countProducts(same.getId()));
            return new NameCheckVO(same, List.of());
        }
        spelling.addAll(contains);
        List<NameCheckVO.Item> similar = spelling.stream().limit(ProductConstants.SIMILAR_MAX).toList();
        if (!similar.isEmpty()) {
            Map<Long, Long> counts = toCountMap(productMapper.countByBrandIds(similar.stream().map(NameCheckVO.Item::getId).toList()));
            similar.forEach(i -> i.setProductCount(counts.getOrDefault(i.getId(), 0L)));
        }
        return new NameCheckVO(null, similar);
    }

    private static NameCheckVO.Item item(ProductBrandDO b, String reason) {
        return new NameCheckVO.Item(b.getId(), b.getBrandName(), reason, 0L, b.getStatus());
    }

    /** 未删除的品牌（含停用），excludeId 除外 */
    private List<ProductBrandDO> otherBrands(Long excludeId) {
        return brandMapper.selectList(new LambdaQueryWrapper<ProductBrandDO>()
                .select(ProductBrandDO::getId, ProductBrandDO::getBrandName, ProductBrandDO::getStatus)
                .eq(ProductBrandDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                .isNull(ProductBrandDO::getDeletedAt)
                .ne(excludeId != null, ProductBrandDO::getId, excludeId)
                .orderByDesc(ProductBrandDO::getBrandLevel)
                .orderByAsc(ProductBrandDO::getId));
    }

    /** 相同的拒绝；相似的没填区别说明时拒绝，填了返回相似的品牌（记日志用） */
    private List<NameCheckVO.Item> requireDistinct(String name, Long excludeId, String rawReason) {
        NameCheckVO check = checkName(name, excludeId);
        NameCheckVO.Item same = check.getSame();
        if (same != null) {
            throw BizException.of(ProductErrorCodes.BRAND_DUPLICATE, "品牌库已有「" + same.getName() + "」，不能重复新建"
                    + (Objects.equals(same.getStatus(), ProductConstants.STATUS_ENABLED) ? "" : "；该品牌已停用，可以启用"),
                    Map.of("existingId", same.getId(), "existingName", same.getName()));
        }
        String reason = TextRules.optional(rawReason, "区别说明", ProductConstants.DISTINCT_REASON_MAX);
        if (!check.getSimilar().isEmpty() && reason.isEmpty()) {
            throw BizException.of(ProductErrorCodes.BRAND_SIMILAR, "品牌库里有相似的品牌："
                    + String.join("、", check.getSimilar().stream().map(NameCheckVO.Item::getName).toList())
                    + "。不是同一品牌时请填写区别说明", Map.of("similar", check.getSimilar()));
        }
        return check.getSimilar();
    }

    private void logDistinct(String name, List<NameCheckVO.Item> similar, String reason) {
        if (!similar.isEmpty()) {
            logService.recordOperateLog("品牌管理", "确认不是同一品牌", null, Map.of("brand", name,
                    "similar", similar.stream().map(NameCheckVO.Item::getName).toList(), "reason", reason.trim()));
        }
    }

    private ProductBrandDO getActive(Long id) {
        ProductBrandDO brand = id == null ? null : brandMapper.selectOne(new LambdaQueryWrapper<ProductBrandDO>()
                .eq(ProductBrandDO::getId, id)
                .eq(ProductBrandDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                .isNull(ProductBrandDO::getDeletedAt));
        if (brand == null) {
            throw BizException.of(ProductErrorCodes.BRAND_NOT_FOUND, "品牌不存在");
        }
        return brand;
    }

    /**
     * 别名规则：去首尾空格、按比较键去重、每个 ≤64、不能与自己的名称相同（相同的直接忽略），
     * 不能等于其他品牌的名称或别名。为 null 表示不修改。
     */
    private List<String> validAliases(List<String> raw, String ownName, Long selfId) {
        if (raw == null) {
            return null;
        }
        Map<String, String> byKey = new LinkedHashMap<>();
        for (String a : raw) {
            if (!StringUtils.hasText(a)) {
                continue;
            }
            String alias = TextRules.required(a, "别名", NAME_MAX);
            String key = BrandResolver.key(alias);
            if (!key.equals(BrandResolver.key(ownName))) {
                byKey.putIfAbsent(key, alias);
            }
        }
        for (Map.Entry<String, String> e : byKey.entrySet()) {
            ProductBrandDO sameName = brandMapper.selectOne(new LambdaQueryWrapper<ProductBrandDO>()
                    .eq(ProductBrandDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                    .eq(ProductBrandDO::getBrandName, e.getValue())
                    .isNull(ProductBrandDO::getDeletedAt)
                    .ne(selfId != null, ProductBrandDO::getId, selfId)
                    .last("LIMIT 1"));
            if (sameName != null) {
                throw aliasConflict(e.getValue(), sameName.getBrandName(), "名称");
            }
            ProductBrandAliasDO taken = aliasMapper.selectOne(new LambdaQueryWrapper<ProductBrandAliasDO>()
                    .eq(ProductBrandAliasDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                    .eq(ProductBrandAliasDO::getAliasKey, e.getKey())
                    .ne(selfId != null, ProductBrandAliasDO::getBrandId, selfId)
                    .last("LIMIT 1"));
            if (taken != null) {
                ProductBrandDO owner = brandMapper.selectById(taken.getBrandId());
                throw aliasConflict(e.getValue(), owner == null ? "" : owner.getBrandName(), "别名");
            }
        }
        assertAliasesDistinct(byKey, selfId);
        return List.copyOf(byKey.values());
    }

    /** 新加的别名不能与其他品牌的名称、别名只差大小写、空格和符号；自己原有的别名不查，老数据照常编辑 */
    private void assertAliasesDistinct(Map<String, String> byKey, Long selfId) {
        Set<String> own = selfId == null ? Set.of() : new HashSet<>(aliasesOf(List.of(selfId))
                .getOrDefault(selfId, List.of()).stream().map(BrandResolver::key).toList());
        List<String> added = byKey.entrySet().stream().filter(e -> !own.contains(e.getKey())).map(Map.Entry::getValue).toList();
        if (added.isEmpty()) {
            return;
        }
        List<ProductBrandDO> brands = otherBrands(selfId);
        Map<Long, List<String>> aliases = aliasesOf(brands.stream().map(ProductBrandDO::getId).toList());
        for (String alias : added) {
            for (ProductBrandDO b : brands) {
                if (NameDedupe.same(alias, b.getBrandName())) {
                    throw aliasConflict(alias, b.getBrandName(), "名称");
                }
                if (aliases.getOrDefault(b.getId(), List.of()).stream().anyMatch(a -> NameDedupe.same(alias, a))) {
                    throw aliasConflict(alias, b.getBrandName(), "别名");
                }
            }
        }
    }

    private static BizException aliasConflict(String alias, String ownerName, String what) {
        return BizException.of(ProductErrorCodes.BRAND_ALIAS_CONFLICT,
                "「" + alias + "」已是品牌 " + ownerName + " 的" + what, Map.of("ownerName", ownerName));
    }

    /** 整体替换品牌的别名列表 */
    private void replaceAliases(Long brandId, List<String> aliases) {
        aliasMapper.delete(new LambdaQueryWrapper<ProductBrandAliasDO>().eq(ProductBrandAliasDO::getBrandId, brandId));
        for (String alias : aliases) {
            ProductBrandAliasDO row = new ProductBrandAliasDO();
            row.setTenantId(ProductConstants.PLATFORM_TENANT_ID);
            row.setBrandId(brandId);
            row.setAlias(alias);
            row.setAliasKey(BrandResolver.key(alias));
            aliasMapper.insert(row);
        }
        // 素材：新别名写法的素材改归这个品牌（BUS-125）
        mediaRekey.rekeyAll();
    }

    private Map<Long, List<String>> aliasesOf(Collection<Long> brandIds) {
        Map<Long, List<String>> map = new HashMap<>(brandIds.size() * 2);
        if (brandIds.isEmpty()) {
            return map;
        }
        for (ProductBrandAliasDO a : aliasMapper.selectList(new LambdaQueryWrapper<ProductBrandAliasDO>()
                .in(ProductBrandAliasDO::getBrandId, brandIds)
                .orderByAsc(ProductBrandAliasDO::getId))) {
            map.computeIfAbsent(a.getBrandId(), k -> new ArrayList<>()).add(a.getAlias());
        }
        return map;
    }

    private BrandVO withAliases(BrandVO vo) {
        vo.setAliases(vo.getId() == null ? List.of()
                : aliasesOf(List.of(vo.getId())).getOrDefault(vo.getId(), List.of()));
        vo.setIndustryCodes(vo.getId() == null ? List.of()
                : industryScope.industriesOfBrands(List.of(vo.getId())).getOrDefault(vo.getId(), List.of()));
        return vo;
    }

    /** 名称唯一性检查包含已软删除的行（唯一键也包含它们）；excludeId 用于修改时排除自己 */
    private void assertNameFree(String name, Long excludeId) {
        ProductBrandAliasDO aliasOwner = aliasMapper.selectOne(new LambdaQueryWrapper<ProductBrandAliasDO>()
                .eq(ProductBrandAliasDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                .eq(ProductBrandAliasDO::getAliasKey, BrandResolver.key(name))
                .ne(excludeId != null, ProductBrandAliasDO::getBrandId, excludeId)
                .last("LIMIT 1"));
        if (aliasOwner != null) {
            ProductBrandDO owner = brandMapper.selectById(aliasOwner.getBrandId());
            throw aliasConflict(name, owner == null ? "" : owner.getBrandName(), "别名");
        }
        ProductBrandDO existing = brandMapper.selectOne(new LambdaQueryWrapper<ProductBrandDO>()
                .eq(ProductBrandDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                .eq(ProductBrandDO::getBrandName, name)
                .ne(excludeId != null, ProductBrandDO::getId, excludeId)
                .last("LIMIT 1"));
        if (existing != null) {
            throw duplicate(existing.getId(), existing.getDeletedAt() != null, null);
        }
    }

    private BizException duplicate(Long existingId, boolean deleted, Throwable cause) {
        Map<String, Object> detail = new HashMap<>(4);
        detail.put("existingId", existingId);
        detail.put("deleted", deleted);
        BizException e = BizException.of(ProductErrorCodes.BRAND_DUPLICATE,
                deleted ? "同名品牌曾被删除，不能重复创建" : "品牌已存在", detail);
        if (cause != null) {
            e.initCause(cause);
        }
        return e;
    }

    private long countProducts(Long brandId) {
        return productMapper.selectCount(new LambdaQueryWrapper<ProductDO>()
                .eq(ProductDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                .eq(ProductDO::getBrandId, brandId)
                .isNull(ProductDO::getDeletedAt));
    }

    /** 主题色：可空；非空必须是 #RRGGBB，统一存为大写 */
    private static String validColor(String color) {
        String text = TextRules.optional(color, "品牌主题色", 16);
        if (text.isEmpty()) {
            return text;
        }
        if (!HEX_COLOR.matcher(text).matches()) {
            throw BizException.of(ProductErrorCodes.PARAM_INVALID, "主题色格式应为 #RRGGBB");
        }
        return text.toUpperCase(Locale.ROOT);
    }

    /** 原产地：可空；非空必须在国家清单内，存清单里的规范英文名 */
    private String validCountry(String country) {
        String text = TextRules.optional(country, "原产地", 64);
        if (text.isEmpty()) {
            return text;
        }
        String canonical = countryCatalog.canonicalName(text);
        if (canonical == null) {
            throw BizException.of(ProductErrorCodes.PARAM_INVALID, "原产地不在可选清单内");
        }
        return canonical;
    }

    private static int genuine(Integer value, int fallback) {
        if (value == null) {
            return fallback;
        }
        if (value != 0 && value != 1) {
            throw BizException.of(ProductErrorCodes.PARAM_INVALID, "是否原厂正品只能是 0 或 1");
        }
        return value;
    }

    private static Map<Long, Long> toCountMap(Collection<IdCount> rows) {
        Map<Long, Long> map = new HashMap<>(rows.size() * 2);
        for (IdCount row : rows) {
            map.put(row.getId(), row.getCnt());
        }
        return map;
    }

    @Override
    public Map<String, Long> levelCounts(BrandQuery query) {
        Map<String, Long> result = new LinkedHashMap<>();
        result.put("all", 0L);
        for (int lv = ProductConstants.BRAND_LEVEL_CORE; lv >= ProductConstants.BRAND_LEVEL_NORMAL; lv--) {
            result.put(String.valueOf(lv), 0L);
        }
        Set<Long> scope = scopeOf(query.getIndustryCode());
        if (scope != null && scope.isEmpty()) {
            return result;
        }
        // 口径同列表除等级外的条件：关键词、原产地、行业、状态（UI-139 第 7 批，原来只带状态）
        List<Long> aliasHits = StringUtils.hasText(query.getKeyword())
                ? aliasHits(LikeUtils.escape(query.getKeyword().trim())) : List.of();
        for (ProductBrandDO b : brandMapper.selectList(filtered(query, aliasHits, scope, false)
                .select(ProductBrandDO::getBrandLevel)
                .eq(query.getStatus() != null, ProductBrandDO::getStatus, query.getStatus()))) {
            result.merge(String.valueOf(b.getBrandLevel()), 1L, Long::sum);
            result.merge("all", 1L, Long::sum);
        }
        return result;
    }

    /** 列表的品牌范围：租户账号固定为本租户行业；平台账号按筛选的行业，不筛选时不限（null） */
    private Set<Long> scopeOf(String industryFilter) {
        Set<Long> visible = industryScope.visibleBrandIds();
        if (visible != null) {
            return visible;
        }
        return StringUtils.hasText(industryFilter) ? industryScope.brandIdsOf(industryFilter.trim()) : null;
    }

    /** 新建品牌的行业：请求里选了就用；没选时租户（审核候选）用本租户行业，平台用第一个启用的行业 */
    private List<String> industriesForCreate(List<String> requested) {
        if (requested != null && !requested.isEmpty()) {
            return industryScope.requireIndustries(requested);
        }
        String current = industryScope.currentIndustry();
        return List.of(current != null ? current : industryScope.industryOrDefault(null));
    }

    /** 品牌等级：只能是 0-普通、1-常做、2-核心；不传时用默认值 */
    private static int level(Integer value, Integer fallback) {
        if (value == null) {
            return fallback == null ? ProductConstants.BRAND_LEVEL_NORMAL : fallback;
        }
        if (value < ProductConstants.BRAND_LEVEL_NORMAL || value > ProductConstants.BRAND_LEVEL_CORE) {
            throw BizException.of(ProductErrorCodes.PARAM_INVALID, "品牌等级只能是核心、常做或普通");
        }
        return value;
    }

    private static BrandVO toVO(ProductBrandDO brand, long productCount) {
        BrandVO vo = new BrandVO();
        vo.setId(brand.getId());
        vo.setBrandName(brand.getBrandName());
        vo.setCountry(brand.getCountry());
        vo.setLogoUrl(brand.getLogoUrl());
        vo.setBrandColor(brand.getBrandColor());
        vo.setDescription(brand.getDescription());
        vo.setDescriptionZh(brand.getDescriptionZh());
        vo.setBrandLevel(brand.getBrandLevel());
        vo.setIsGenuine(brand.getIsGenuine());
        vo.setStatus(brand.getStatus());
        vo.setProductCount(productCount);
        vo.setCreateBy(brand.getCreateBy());
        vo.setCreateTime(brand.getCreateTime());
        vo.setUpdateBy(brand.getUpdateBy());
        vo.setUpdateTime(brand.getUpdateTime());
        return vo;
    }
}
