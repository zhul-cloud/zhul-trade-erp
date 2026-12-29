package com.zhul.erp.modules.listing.support;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import lombok.Data;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 店铺模板内容（listing_store_template.content，spec product/listing-sheet「店铺模板」） */
@Data
@JsonIgnoreProperties(ignoreUnknown = true)
public class ListingTemplate {

    private String storeName;
    private String unit;
    private String saleMode;
    private String freightTemplate;
    /** 国际站为发货地，中国制造网为港口 */
    private String shipFrom;
    private List<Lead> leads = new ArrayList<>();
    private List<String> payments = new ArrayList<>();
    /** 是、否 */
    private String samples;
    private String companyIntro;
    /** 公司图片的附件 */
    private List<Long> companyImages = new ArrayList<>();
    /** ERP 品类 ID → 店内分组路径 */
    private Map<Long, String> groups = new LinkedHashMap<>();
    private List<Tier> tiers = new ArrayList<>();
    /** 默认成色，字典 inquiry_item_condition */
    private Integer itemCondition = 1;
    /** 已授权品牌 */
    private List<Long> brandIds = new ArrayList<>();

    /** 不超过 maxQty 件时 days 天发货 */
    @Data
    public static class Lead {
        private Integer maxQty;
        private Integer days;
    }

    @Data
    public static class Tier {
        private Integer minQty;
        /** 优惠百分比 */
        private BigDecimal discount;
    }

    public List<ListingPrice.Rule> rules() {
        return tiers.stream().map(t -> new ListingPrice.Rule(t.getMinQty() == null ? 0 : t.getMinQty(), t.getDiscount())).toList();
    }
}
