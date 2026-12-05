package com.zhul.erp.modules.masterdata.service;

import com.zhul.erp.modules.masterdata.dto.PendingBrandVO;
import com.zhul.erp.modules.masterdata.support.BrandSuggest;
import com.zhul.erp.modules.product.dto.SaveBrandRequest;

import java.util.List;

/**
 * 待确认品牌（供应商主营产品里手填、以及询盘、订单、采购单里认不出的品牌写法）的汇总与确认，仅平台账号。
 * 确认后单据里的这个写法统一成正式品牌名（已发给客户的报价单、PI 不改），见 openspec brand-unify。
 */
public interface PendingBrandService {

    List<PendingBrandVO> list();

    /** 设为已有品牌的别名：关联使用该名称的供应商主营产品，并把单据里的写法统一成正式品牌名 */
    void linkAsAlias(String pendingKey, Long brandId);

    /** 批量设为同一品牌的别名；返回处理的写法数 */
    int linkAsAlias(List<String> pendingKeys, Long brandId);

    /** 新建为品牌（名称改过时原名自动成为别名），关联供应商主营产品并统一单据写法；返回新品牌 ID */
    Long createBrand(String pendingKey, SaveBrandRequest req);

    /** 标为不是品牌：不再出现在待确认列表里，单据保持原样；返回处理的写法数 */
    int ignore(List<String> pendingKeys);

    /**
     * 与品牌库里某个正式名或别名相近的写法（规则同待确认品牌的「相近」建议，见 {@link BrandSuggest}），
     * 没有相近的、或相近的不止一个品牌（如「Electric」）时返回 null。
     * 商品候选审核时用：建议明确（preselect）才默认选中，否则只作提示，避免默认写错平台别名。
     */
    SimilarBrand similarBrand(String text);

    /**
     * 相近的已有品牌。text 为依据，如「相近：Schneider Electric（名称包含）」；
     * preselect：只命中这一个品牌，且是写法 / 拼写接近，或原文正是品牌名的首个完整单词（Schneider → Schneider Electric）；
     * 其他包含关系（Contact → Phoenix Contact）只提示、不默认选中。
     */
    record SimilarBrand(Long brandId, String brandName, String text, boolean preselect) {
    }
}
