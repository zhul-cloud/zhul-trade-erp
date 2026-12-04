package com.zhul.erp.modules.inquiry.support;

import com.zhul.erp.modules.product.support.BrandResolver;
import com.zhul.erp.modules.product.support.MpnNormalizer;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.HashMap;
import java.util.Map;

/**
 * 询价记录的匹配键，与商品主数据同一套规则（design.md 决策 3）：
 * 型号用 {@link MpnNormalizer} 归一化；品牌用 {@link BrandResolver} 按品牌及别名识别，
 * 识别到时键为「#品牌ID」，识别不到时为去首尾空格、转小写的品牌名。
 */
@Component
@RequiredArgsConstructor
public class PriceKeys {

    private final BrandResolver brandResolver;

    public record BrandRef(Long brandId, String brandKey) {
    }

    public BrandRef brand(String brand) {
        Long id = brandResolver.resolve(brand);
        return new BrandRef(id, id != null ? "#" + id : BrandResolver.key(brand));
    }

    /** 单据里存的品牌文字：识别到品牌时用正式品牌名（「施耐德」→ Schneider Electric），识别不到时用原文（openspec brand-unify） */
    public String brandText(BrandRef ref, String brand) {
        String name = ref.brandId() == null ? null : brandResolver.nameOf(ref.brandId());
        return name != null ? name : brand == null ? "" : brand.trim();
    }

    /**
     * 询价记录显示用的品牌名：键为「#品牌ID」时取品牌档案的正式名（录入时写「西门子」也显示 Siemens），
     * 识别不到品牌的键不在结果里，调用方用原文（UI-139 第 4 批）。返回 品牌键 → 正式名。
     */
    public Map<String, String> brandNames(Collection<String> brandKeys) {
        Map<Long, String> names = brandResolver.namesOf(brandKeys.stream()
                .filter(k -> k != null && k.matches("#[0-9]{1,18}"))
                .map(k -> Long.valueOf(k.substring(1)))
                .toList());
        Map<String, String> out = new HashMap<>(names.size() * 2);
        names.forEach((id, name) -> out.put("#" + id, name));
        return out;
    }

    public static String model(String model) {
        return MpnNormalizer.normalize(model);
    }
}
