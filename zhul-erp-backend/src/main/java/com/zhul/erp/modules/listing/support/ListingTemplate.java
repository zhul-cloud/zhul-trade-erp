package com.zhul.erp.modules.listing.support;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import lombok.Data;
import org.springframework.util.StringUtils;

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
    /** 旧的一份公司介绍；现为默认那份的正文，由 {@link #normalize()} 写入 */
    private String companyIntro;
    /** 公司介绍，按品类选用，没有对应的用默认那份；为空表示旧数据，还没转换 */
    private List<Intro> intros;
    /** 公司图片的附件 */
    private List<Long> companyImages = new ArrayList<>();
    /** 店内分组，最多两级；为空表示旧数据，还没转换 */
    private List<Group> groupTree;
    /** ERP 品类 ID → 分组或子组 ID */
    private Map<Long, String> groupIds = new LinkedHashMap<>();
    /** ERP 品类 ID → 店内分组路径，由 {@link #normalize()} 按上面两项算出 */
    private Map<Long, String> groups = new LinkedHashMap<>();
    private List<Tier> tiers = new ArrayList<>();
    /** 默认成色，字典 inquiry_item_condition */
    private Integer itemCondition = 1;
    /** 已授权品牌 */
    private List<Long> brandIds = new ArrayList<>();

    @Data
    public static class Group {
        private String id;
        private String name;
        private List<Group> children = new ArrayList<>();
    }

    @Data
    public static class Intro {
        private String id;
        private String name;
        private List<Long> categoryIds = new ArrayList<>();
        private String text;
        /** 默认：没有对应品类时用这份 */
        private boolean fallback;
    }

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

    /** 旧模板的手写分组、单份公司介绍转成新结构；再按新结构写回旧字段，退回旧版本时内容还在 */
    public ListingTemplate normalize() {
        if (groupTree == null) {
            groupTree = new ArrayList<>();
            groupIds.clear();
            groups.forEach((category, path) -> {
                if (StringUtils.hasText(path)) {
                    groupIds.put(category, ensure(path));
                }
            });
        }
        if (intros == null) {
            intros = new ArrayList<>();
            if (StringUtils.hasText(companyIntro)) {
                Intro i = new Intro();
                i.setId("i1");
                i.setName("通用介绍");
                i.setText(companyIntro);
                i.setFallback(true);
                intros.add(i);
            }
        }
        Map<String, String> paths = groupPaths();
        groups = new LinkedHashMap<>();
        groupIds.forEach((category, id) -> {
            if (paths.containsKey(id)) {
                groups.put(category, paths.get(id));
            }
        });
        companyIntro = intros.stream().filter(Intro::isFallback).map(Intro::getText).findFirst().orElse(null);
        return this;
    }

    /** 「A / B」拆成两级；同名的分组只建一次 */
    private String ensure(String path) {
        String[] p = path.split("/", 2);
        String parent = p[0].trim();
        String child = p.length > 1 ? p[1].trim() : "";
        if (parent.isEmpty()) {
            parent = child;
            child = "";
        }
        Group g = find(groupTree, parent, "g");
        return child.isEmpty() ? g.getId() : find(g.getChildren(), child, g.getId() + "-").getId();
    }

    private static Group find(List<Group> list, String name, String prefix) {
        return list.stream().filter(x -> x.getName().equals(name)).findFirst().orElseGet(() -> {
            Group g = new Group();
            g.setId(prefix + (list.size() + 1));
            g.setName(name);
            list.add(g);
            return g;
        });
    }

    /** 分组 ID → 「分组 / 子组」 */
    public Map<String, String> groupPaths() {
        Map<String, String> out = new LinkedHashMap<>();
        for (Group g : groupTree) {
            out.put(g.getId(), g.getName());
            g.getChildren().forEach(c -> out.put(c.getId(), g.getName() + " / " + c.getName()));
        }
        return out;
    }

    /** 店内分组路径，没有时看上级品类 */
    public String groupOf(List<Long> erpCategoryIds) {
        return erpCategoryIds.stream().map(groups::get).filter(StringUtils::hasText).findFirst().orElse(null);
    }

    public Intro intro(String id) {
        return intros.stream().filter(i -> i.getId().equals(id)).findFirst().orElse(null);
    }

    /** 对应了这个品类（没有时看上级品类）的那份，都没有时用默认；erpCategoryIds 近的在前 */
    public Intro introOf(List<Long> erpCategoryIds) {
        return erpCategoryIds.stream().flatMap(id -> intros.stream().filter(i -> i.getCategoryIds().contains(id))).findFirst()
                .orElseGet(() -> intros.stream().filter(Intro::isFallback).findFirst().orElse(null));
    }

    public List<ListingPrice.Rule> rules() {
        return tiers.stream().map(t -> new ListingPrice.Rule(t.getMinQty() == null ? 0 : t.getMinQty(), t.getDiscount())).toList();
    }
}
