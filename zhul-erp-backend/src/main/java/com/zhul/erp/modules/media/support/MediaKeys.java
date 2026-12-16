package com.zhul.erp.modules.media.support;

import com.zhul.erp.modules.media.service.MediaIndexer;
import com.zhul.erp.modules.media.service.MediaIndexer.ModelRef;
import com.zhul.erp.modules.product.entity.ProductDO;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 素材的规范型号（BUS-125）：能对应到共享商品库商品的（已并入的跟到并入后的商品），统一用商品档案的品牌名和型号原文，
 * 与发品、独立站、视频按商品取素材的键一致；品牌不在品牌库、商品在 Others 下的保留自己的品牌名，只统一型号写法；对应不上的保留原文。素材写入与按型号查找都先换成规范型号，
 * 同一商品的几种写法（品牌别名、型号空格横杠大小写不同、并入前的型号）只算一个型号。
 */
@Component
@RequiredArgsConstructor
public class MediaKeys {

    private final MediaProducts products;

    /** 规范型号 */
    public ModelRef canonical(String brand, String model) {
        return canonicalAll(List.of(new ModelRef(brand, model))).get(MediaIndexer.key(brand, model));
    }

    /** 规范归并键 */
    public String key(String brand, String model) {
        return canonical(brand, model).assetKey();
    }

    /** 批量：原文归并键 → 规范型号（每个传入的型号都有结果，对应不上商品的为去空格的原文） */
    public Map<String, ModelRef> canonicalAll(Collection<ModelRef> refs) {
        Map<String, ModelRef> out = new HashMap<>();
        List<ModelRef> valid = refs.stream().filter(r -> StringUtils.hasText(r.model())).toList();
        Map<String, ProductDO> matched = valid.isEmpty() ? Map.of() : products.findAll(valid);
        Map<Long, String> brands = products.brandNames(matched.values());
        Map<String, String> othersModels = products.othersModels(valid.stream()
                .filter(r -> !matched.containsKey(r.assetKey()) && StringUtils.hasText(r.brand())).toList());
        for (ModelRef r : refs) {
            String raw = r.assetKey();
            ProductDO p = matched.get(raw);
            String brandName = p == null ? null : brands.get(p.getBrandId());
            out.putIfAbsent(raw, p != null && StringUtils.hasText(brandName) && StringUtils.hasText(p.getMpnRaw())
                    ? new ModelRef(brandName.trim(), p.getMpnRaw().trim())
                    : new ModelRef(r.brand() == null ? "" : r.brand().trim(), othersModels.getOrDefault(raw, r.model() == null ? "" : r.model()).trim()));
        }
        return out;
    }
}
