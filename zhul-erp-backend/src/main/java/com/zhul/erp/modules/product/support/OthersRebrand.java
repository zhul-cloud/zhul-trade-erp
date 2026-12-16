package com.zhul.erp.modules.product.support;

import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.modules.media.service.MediaIndexer;
import com.zhul.erp.modules.media.support.MediaRekey;
import com.zhul.erp.modules.product.candidate.entity.ProductCandidateDO;
import com.zhul.erp.modules.product.candidate.repository.ProductCandidateMapper;
import com.zhul.erp.modules.product.constants.ProductConstants;
import com.zhul.erp.modules.product.content.support.MarketingChangedEvent;
import com.zhul.erp.modules.product.entity.ProductBrandDO;
import com.zhul.erp.modules.product.entity.ProductDO;
import com.zhul.erp.modules.product.repository.ProductBrandMapper;
import com.zhul.erp.modules.system.service.LogService;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * 品牌记在 Others 的商品改到真实品牌（spec product/product「被引用的商品不可删除，品牌与型号不可修改」）。
 * Others 只是「还没认出品牌」，所以被单据引用后仍可以改品牌；单据明细存的是自己的品牌文字，不受影响。
 */
@Component
@RequiredArgsConstructor
public class OthersRebrand {

    private final ProductBrandMapper brandMapper;
    private final ProductCandidateMapper candidateMapper;
    private final MediaRekey mediaRekey;
    private final NamedParameterJdbcTemplate jdbc;
    private final LogService logService;
    private final ApplicationEventPublisher events;

    public boolean isOthers(Long brandId) {
        ProductBrandDO brand = brandId == null ? null : brandMapper.selectById(brandId);
        return brand != null && ProductConstants.OTHERS_BRAND.equalsIgnoreCase(brand.getBrandName());
    }

    /**
     * 商品已从 Others 改到新品牌后调用（同一事务内）：来源候选确认的品牌一起改，原品牌写法的素材才能对应到它；
     * 素材改归新品牌型号，发品任务按新品牌型号取素材。改完品牌就锁定，所以记操作日志备查。
     */
    public void sync(ProductDO before, ProductDO after) {
        candidateMapper.update(null, new LambdaUpdateWrapper<ProductCandidateDO>()
                .eq(ProductCandidateDO::getProductId, before.getId())
                .eq(ProductCandidateDO::getBrandId, before.getBrandId())
                .set(ProductCandidateDO::getBrandId, after.getBrandId()));
        String brandName = Objects.requireNonNull(brandMapper.selectById(after.getBrandId())).getBrandName();
        mediaRekey.rekeyProduct(ProductConstants.OTHERS_BRAND, before.getMpnRaw(), brandName, after.getMpnRaw());
        mediaRekey.rekeyModels(List.of(before.getMpnRaw()));
        // 商品是平台共享数据，各公司的发品任务一起改，所以有意不带租户条件（与商品合并一致）
        jdbc.update("UPDATE listing_task SET asset_key = :to WHERE product_id = :id AND asset_key = :from",
                new MapSqlParameterSource("id", after.getId())
                .addValue("from", MediaIndexer.key(ProductConstants.OTHERS_BRAND, before.getMpnRaw()))
                .addValue("to", MediaIndexer.key(brandName, after.getMpnRaw())));
        logService.recordOperateLog("商品档案", "Others 改为真实品牌", null,
                Map.of("brand", brandName, "model", after.getMpnRaw()));
        // 独立站按品牌划范围，重新对齐发品任务
        events.publishEvent(new MarketingChangedEvent(null, List.of(after.getId())));
    }
}
