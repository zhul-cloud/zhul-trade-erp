package com.zhul.erp.modules.listing.dto;

import lombok.Data;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

/**
 * 执行人看到的任务（spec product/listing-sheet「兼职可见范围」）：只列要填写的内容。
 * 不能加成本、毛利率、价格来源、供应商、客户等内部信息；契约测试会检查返回的字段名。
 */
@Data
public class ListingExecuteVO {
    private Long id;
    private String brand;
    private String model;
    private String productName;
    private String category;
    private String platform;
    private String platformLabel;
    private String storeName;
    /** 1-待发布、2-已发布、7-待核实 */
    private Integer status;
    /** 我领取的 */
    private boolean mine;
    private LocalDateTime claimedAt;
    /** 到这个时间没提交就自动放回 */
    private LocalDateTime claimDeadline;
    private List<Step> steps = new ArrayList<>();
    private List<String> done = new ArrayList<>();
    private List<Image> images = new ArrayList<>();
    /** 退回修改的原因；有值时在原商品上改，不重新发布 */
    private String returnReason;
    private String listingUrl;
    private String platformItemId;
    private String note;
    private String platformStatus;
    private boolean storeExisting;
    private LocalDateTime submittedAt;

    /** 列表行 */
    @Data
    public static class Row {
        private Long id;
        private String brand;
        private String model;
        private String productName;
        private String category;
        private String platform;
        private String platformLabel;
        private Integer status;
        private int stepDone;
        private int stepTotal;
        private String returnReason;
        private LocalDateTime reviewedAt;
        private LocalDateTime claimedAt;
        private LocalDateTime claimDeadline;
        private LocalDateTime submittedAt;
        private LocalDateTime updateTime;
    }

    @Data
    public static class Step {
        private String key;
        private String title;
        private List<Field> fields = new ArrayList<>();
    }

    @Data
    public static class Field {
        private String key;
        private String label;
        private String action;
        private boolean required;
        private List<String> values = List.of();
        private String extra;
        private String hint;
        /** 填完这一项后，在平台上接着做的步骤 */
        private Guide guide;
    }

    public record Guide(String title, List<String> steps) {
    }

    @Data
    public static class Image {
        private String name;
        private boolean video;
        /** 图集的类型；主图和视频为空 */
        private String album;
        private String url;
    }
}
