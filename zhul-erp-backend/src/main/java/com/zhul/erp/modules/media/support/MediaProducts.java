package com.zhul.erp.modules.media.support;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.modules.media.service.MediaIndexer;
import com.zhul.erp.modules.product.constants.ProductConstants;
import com.zhul.erp.modules.product.entity.ProductBrandDO;
import com.zhul.erp.modules.product.entity.ProductDO;
import com.zhul.erp.modules.product.merge.entity.ProductMergeDO;
import com.zhul.erp.modules.product.merge.repository.ProductMergeMapper;
import com.zhul.erp.modules.product.repository.ProductBrandMapper;
import com.zhul.erp.modules.product.repository.ProductMapper;
import com.zhul.erp.modules.product.support.BrandResolver;
import com.zhul.erp.modules.product.support.MpnNormalizer;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.stream.Collectors;

/**
 * 素材的型号（品牌 + 型号）与共享商品库商品的对应：品牌按名称与别名解析，型号按归一化规则匹配；没填品牌时只按型号且须唯一。
 * 已并入其他商品的，对应到并入后的商品（BUS-125）。品牌写法认不出来时，看有没有同写法、同型号的候选已并入别的商品。
 */
@Component
@RequiredArgsConstructor
public class MediaProducts {

    /** 共享商品库的租户 */
    private static final int SHARED = 0;
    /** 认不出品牌时统一用的平台品牌（迁移 V1.5.26，按名称查找） */
    private static final String OTHERS = "Others";

    private final BrandResolver brandResolver;
    private final ProductMapper productMapper;
    private final ProductBrandMapper brandMapper;
    private final ProductMergeMapper mergeMapper;

    public Optional<ProductDO> find(String brand, String model) {
        if (model == null || model.isBlank()) {
            return Optional.empty();
        }
        String mpn = MpnNormalizer.normalize(model);
        if (brand == null || brand.isBlank()) {
            return Optional.ofNullable(uniqueByModel(List.of(mpn)).get(mpn));
        }
        Long brandId = brandResolver.resolve(brand);
        if (brandId == null) {
            MediaIndexer.ModelRef ref = new MediaIndexer.ModelRef(brand, model);
            return Optional.ofNullable(mergedByBrandText(List.of(ref)).get(ref.assetKey()));
        }
        return follow(productMapper.selectList(shared()
                        .eq(ProductDO::getBrandId, brandId)
                        .eq(ProductDO::getMpnNormalized, mpn))).stream().findFirst();
    }

    /** 批量：型号归并键 → 商品（找不到的不在结果里） */
    public Map<String, ProductDO> findAll(Collection<MediaIndexer.ModelRef> models) {
        Map<String, ProductDO> out = new HashMap<>();
        // 同一品牌同一归一化型号可能有几种写法（几个归并键），都要对应上
        Map<Long, Map<String, List<String>>> byBrand = new HashMap<>();
        Map<String, List<String>> noBrand = new HashMap<>();
        Map<String, Long> brandIds = new HashMap<>();
        List<MediaIndexer.ModelRef> unknownBrand = new ArrayList<>();
        for (MediaIndexer.ModelRef m : models) {
            if (m.model() == null || m.model().isBlank()) {
                continue;
            }
            String mpn = MpnNormalizer.normalize(m.model());
            if (m.brand() == null || m.brand().isBlank()) {
                noBrand.computeIfAbsent(mpn, k -> new ArrayList<>()).add(m.assetKey());
                continue;
            }
            Long brandId = brandIds.computeIfAbsent(BrandResolver.key(m.brand()), k -> brandResolver.resolve(m.brand()));
            if (brandId == null) {
                unknownBrand.add(m);
            } else {
                byBrand.computeIfAbsent(brandId, k -> new HashMap<>()).computeIfAbsent(mpn, k -> new ArrayList<>()).add(m.assetKey());
            }
        }
        byBrand.forEach((brandId, mpns) -> {
            Map<String, List<ProductDO>> found = productMapper.selectList(shared()
                            .eq(ProductDO::getBrandId, brandId)
                            .in(ProductDO::getMpnNormalized, mpns.keySet())).stream()
                    .collect(Collectors.groupingBy(p -> MpnNormalizer.normalize(p.getMpnNormalized())));
            found.forEach((mpn, list) -> follow(list).stream().findFirst()
                    .ifPresent(p -> mpns.getOrDefault(mpn, List.of()).forEach(k -> out.put(k, p))));
        });
        uniqueByModel(noBrand.keySet()).forEach((mpn, p) -> noBrand.get(mpn).forEach(k -> out.put(k, p)));
        out.putAll(mergedByBrandText(unknownBrand));
        return out;
    }

    /**
     * 品牌写法认不出来的：候选当时也没认出品牌，并入后原写法只留在合并记录的「品牌 / 型号」里，按它找到并入后的商品（BUS-125）。
     * 并入后的商品品牌是 Others 的不算：改归后素材会丢掉原来的品牌名。
     */
    private Map<String, ProductDO> mergedByBrandText(Collection<MediaIndexer.ModelRef> refs) {
        if (refs.isEmpty()) {
            return Map.of();
        }
        Map<Long, ProductDO> merged = productMapper.selectList(shared()
                        .eq(ProductDO::getArchiveStatus, ProductConstants.ARCHIVE_MERGED)
                        .in(ProductDO::getMpnNormalized, refs.stream().map(r -> MpnNormalizer.normalize(r.model())).distinct().toList()))
                .stream().collect(Collectors.toMap(ProductDO::getId, p -> p));
        if (merged.isEmpty()) {
            return Map.of();
        }
        Map<String, ProductDO> byText = new HashMap<>();
        for (ProductMergeDO m : mergeMapper.selectList(new LambdaQueryWrapper<ProductMergeDO>()
                .in(ProductMergeDO::getFromProductId, merged.keySet())
                .isNull(ProductMergeDO::getDeletedAt)
                .orderByAsc(ProductMergeDO::getId))) {
            ProductDO from = merged.get(m.getFromProductId());
            String tail = " / " + from.getMpnRaw();
            if (m.getFromLabel() != null && m.getFromLabel().endsWith(tail)) {
                String brandText = m.getFromLabel().substring(0, m.getFromLabel().length() - tail.length());
                follow(List.of(from)).stream().findFirst()
                        .ifPresent(to -> byText.put(BrandResolver.key(brandText) + "|" + MpnNormalizer.normalize(from.getMpnRaw()), to));
            }
        }
        Map<Long, String> brands = brandNames(byText.values());
        Map<String, ProductDO> out = new HashMap<>();
        for (MediaIndexer.ModelRef r : refs) {
            ProductDO to = byText.get(BrandResolver.key(r.brand()) + "|" + MpnNormalizer.normalize(r.model()));
            if (to != null && !OTHERS.equalsIgnoreCase(brands.get(to.getBrandId()))) {
                out.put(r.assetKey(), to);
            }
        }
        return out;
    }

    /**
     * 已并入的换成并入后的商品（并入链最多跟 5 层），去掉找不到或未建档的，按 ID 去重；
     * 直接匹配到的已建档商品排在前面。
     */
    private List<ProductDO> follow(List<ProductDO> list) {
        Map<Long, ProductDO> out = new LinkedHashMap<>();
        list.stream().filter(p -> Objects.equals(p.getArchiveStatus(), ProductConstants.ARCHIVE_DONE)).forEach(p -> out.putIfAbsent(p.getId(), p));
        for (ProductDO p : list) {
            ProductDO cur = p;
            for (int hop = 0; hop < 5 && cur != null && Objects.equals(cur.getArchiveStatus(), ProductConstants.ARCHIVE_MERGED); hop++) {
                cur = cur.getMergedIntoId() == null ? null : productMapper.selectById(cur.getMergedIntoId());
            }
            if (cur != null && cur.getDeletedAt() == null && Objects.equals(cur.getArchiveStatus(), ProductConstants.ARCHIVE_DONE)) {
                out.putIfAbsent(cur.getId(), cur);
            }
        }
        return new ArrayList<>(out.values());
    }

    /** 没填品牌的素材只按型号匹配：共享商品库里该型号恰好一个商品才算匹配，多个品牌同型号时不猜 */
    private Map<String, ProductDO> uniqueByModel(Collection<String> mpns) {
        if (mpns.isEmpty()) {
            return Map.of();
        }
        Map<String, List<ProductDO>> grouped = productMapper.selectList(shared().in(ProductDO::getMpnNormalized, mpns))
                .stream().collect(Collectors.groupingBy(p -> MpnNormalizer.normalize(p.getMpnNormalized())));
        Map<String, ProductDO> out = new HashMap<>();
        grouped.forEach((mpn, list) -> {
            List<ProductDO> found = follow(list);
            if (found.size() == 1) {
                out.put(mpn, found.get(0));
            }
        });
        return out;
    }

    /** 共享商品库里已建档或已并入、未删除的商品（已并入的由 follow 换成并入后的商品） */
    private static LambdaQueryWrapper<ProductDO> shared() {
        return new LambdaQueryWrapper<ProductDO>()
                .in(ProductDO::getArchiveStatus, ProductConstants.ARCHIVE_DONE, ProductConstants.ARCHIVE_MERGED)
                .eq(ProductDO::getTenantId, SHARED)
                .isNull(ProductDO::getDeletedAt)
                .orderByAsc(ProductDO::getId);
    }

    /** 商品 → 品牌名 */
    public Map<Long, String> brandNames(Collection<ProductDO> products) {
        List<Long> ids = products.stream().map(ProductDO::getBrandId).distinct().toList();
        if (ids.isEmpty()) {
            return Map.of();
        }
        return brandMapper.selectBatchIds(ids).stream().collect(Collectors.toMap(ProductBrandDO::getId, ProductBrandDO::getBrandName));
    }
}
