package com.zhul.erp.modules.listing.dto;

import com.zhul.erp.modules.attachment.dto.AttachmentVO;
import com.zhul.erp.modules.listing.support.ListingTemplate;
import lombok.Data;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

/** 发品设置（spec product/listing-sheet「发品设置」） */
@Data
public class ListingSettingVO {

    private boolean canEdit;
    /** 还缺的设置 */
    private List<Gap> gaps = new ArrayList<>();
    private List<Platform> platforms = new ArrayList<>();
    private List<PackageDefault> packages = new ArrayList<>();
    /** 已授权品牌的名称 */
    private List<Option> brands = new ArrayList<>();
    private List<Option> conditions = new ArrayList<>();

    /** tab：category、template、package */
    public record Gap(String text, String tab, String platform, Long erpCategoryId) {
    }

    public record Option(Long id, String name) {
    }

    @Data
    public static class Platform {
        private String platform;
        private String label;
        private int maxTiers;
        private List<Category> categories = new ArrayList<>();
        private List<Mapping> mappings = new ArrayList<>();
        private ListingTemplate template;
        private List<AttachmentVO> companyImages = new ArrayList<>();
        private List<String> missing = new ArrayList<>();
    }

    @Data
    public static class Category {
        private Long id;
        private String path;
        /** 有路径和属性表 */
        private boolean ready;
        private int attributeCount;
    }

    @Data
    public static class Mapping {
        private Long erpCategoryId;
        private String erpCategoryName;
        /** 所属一级品类；自己就是一级时为空 */
        private Long parentId;
        private Long categoryId;
    }

    @Data
    public static class PackageDefault {
        private Long erpCategoryId;
        private String erpCategoryName;
        private Long parentId;
        private BigDecimal weightKg;
        private BigDecimal lengthCm;
        private BigDecimal widthCm;
        private BigDecimal heightCm;
    }
}
