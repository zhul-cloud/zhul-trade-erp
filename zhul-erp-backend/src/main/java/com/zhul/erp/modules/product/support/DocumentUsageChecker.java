package com.zhul.erp.modules.product.support;

import com.zhul.erp.modules.product.merge.service.ProductMergeService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * 商品被单据明细引用的次数：{@link DocumentProductTables} 登记的全部明细表合计，口径与商品合并检查一致。
 * 商品是各公司共用的，所以所有公司的引用都算（audit BUS-127）。
 */
@Component
@RequiredArgsConstructor
public class DocumentUsageChecker implements ProductUsageChecker {

    private final ProductMergeService mergeService;

    @Override
    public long countUsage(Long productId) {
        return mergeService.references(productId).values().stream().mapToLong(Long::longValue).sum();
    }
}
