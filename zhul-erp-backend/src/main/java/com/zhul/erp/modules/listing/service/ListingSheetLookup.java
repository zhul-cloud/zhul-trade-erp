package com.zhul.erp.modules.listing.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.core.type.TypeReference;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.listing.entity.ListingCategoryMapDO;
import com.zhul.erp.modules.listing.entity.ListingPlatformCategoryDO;
import com.zhul.erp.modules.listing.entity.ListingSheetDO;
import com.zhul.erp.modules.listing.entity.ListingTaskDO;
import com.zhul.erp.modules.listing.repository.ListingCategoryMapMapper;
import com.zhul.erp.modules.listing.repository.ListingPlatformCategoryMapper;
import com.zhul.erp.modules.listing.support.ListingJson;
import com.zhul.erp.modules.product.entity.ProductCategoryDO;
import com.zhul.erp.modules.product.entity.ProductDO;
import com.zhul.erp.modules.product.repository.ProductCategoryMapper;
import com.zhul.erp.modules.product.repository.ProductMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/** 一个任务有没有发品单：看商品的二级品类在这个平台有没有对应的类目，以及类目有没有属性表 */
@Component
@RequiredArgsConstructor
public class ListingSheetLookup {

    /** 没有映射，用复制助手 */
    public static final String NONE = "none";
    /** 商品挂在一级品类，要先改到二级 */
    public static final String LEVEL1 = "level1";
    /** 有映射，平台类目还没有属性表 */
    public static final String NO_ATTRIBUTES = "pending";
    public static final String READY = "ready";
    /** 发品单里改选的类目，存在人工值里 */
    static final String CATEGORY = "category";

    static final TypeReference<Map<String, List<String>>> VALUES = new TypeReference<>() {
    };

    private final ListingCategoryMapMapper mapMapper;
    private final ListingPlatformCategoryMapper categoryMapper;
    private final ProductCategoryMapper erpCategoryMapper;
    private final ProductMapper productMapper;
    private final ListingSheetStore sheets;
    private final ListingJson json;

    /** categoryId 为这张发品单用的平台类目 */
    public record Kind(String mode, Long categoryId) {
    }

    public Kind of(ListingTaskDO task) {
        return of(List.of(task)).get(task.getId());
    }

    public Map<Long, Kind> of(Collection<? extends ListingTaskDO> tasks) {
        Map<Long, Kind> out = new HashMap<>();
        Set<String> platforms = ListingSettingService.PLATFORMS.stream().map(p -> p.code()).collect(Collectors.toSet());
        List<? extends ListingTaskDO> market = tasks.stream().filter(t -> platforms.contains(t.getPlatform())).toList();
        tasks.forEach(t -> out.put(t.getId(), new Kind(NONE, null)));
        List<ListingCategoryMapDO> maps = market.isEmpty() ? List.of() : mapMapper.selectList(new LambdaQueryWrapper<ListingCategoryMapDO>()
                .eq(ListingCategoryMapDO::getTenantId, TenantContext.getTenantId()).isNull(ListingCategoryMapDO::getDeletedAt));
        if (maps.isEmpty()) {
            return out;
        }
        Map<String, Long> byKey = maps.stream().collect(Collectors.toMap(m -> m.getPlatform() + m.getErpCategoryId(), ListingCategoryMapDO::getCategoryId));
        Set<Long> ready = categoryMapper.selectList(new LambdaQueryWrapper<ListingPlatformCategoryDO>().select(ListingPlatformCategoryDO::getId)
                        .eq(ListingPlatformCategoryDO::getTenantId, TenantContext.getTenantId()).eq(ListingPlatformCategoryDO::getStatus, 1)
                        .isNull(ListingPlatformCategoryDO::getDeletedAt))
                .stream().map(ListingPlatformCategoryDO::getId).collect(Collectors.toSet());
        Map<String, Set<Long>> parents = new HashMap<>();
        Map<Long, Long> parentOf = erpCategoryMapper.selectBatchIds(maps.stream().map(ListingCategoryMapDO::getErpCategoryId).distinct().toList())
                .stream().filter(c -> c.getParentId() != null).collect(Collectors.toMap(ProductCategoryDO::getId, ProductCategoryDO::getParentId));
        maps.forEach(m -> parents.computeIfAbsent(m.getPlatform(), k -> new HashSet<>()).add(parentOf.get(m.getErpCategoryId())));
        Map<Long, Long> productCategory = new HashMap<>();
        productMapper.selectBatchIds(market.stream().map(ListingTaskDO::getProductId).distinct().toList())
                .forEach((ProductDO p) -> productCategory.put(p.getId(), p.getCategoryId()));
        Map<Long, ListingSheetDO> rows = sheets.byTasks(market.stream().map(ListingTaskDO::getId).toList());
        for (ListingTaskDO t : market) {
            Long category = productCategory.get(t.getProductId());
            Long mapped = byKey.get(t.getPlatform() + category);
            if (mapped == null) {
                if (category != null && parents.getOrDefault(t.getPlatform(), Set.of()).contains(category)) {
                    out.put(t.getId(), new Kind(LEVEL1, null));
                }
                continue;
            }
            Long chosen = chosen(rows.get(t.getId()));
            Long use = chosen != null && ready.contains(chosen) ? chosen : mapped;
            out.put(t.getId(), new Kind(ready.contains(use) ? READY : NO_ATTRIBUTES, use));
        }
        return out;
    }

    private Long chosen(ListingSheetDO s) {
        List<String> v = s == null ? null : json.read(s.getOverrides(), VALUES, HashMap::new).get(CATEGORY);
        return v == null || v.isEmpty() ? null : Long.valueOf(v.get(0));
    }
}
