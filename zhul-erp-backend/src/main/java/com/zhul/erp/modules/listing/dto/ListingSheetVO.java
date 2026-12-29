package com.zhul.erp.modules.listing.dto;

import com.zhul.erp.modules.attachment.dto.AttachmentVO;
import com.zhul.erp.modules.listing.support.ListingSheetBuilder;
import lombok.Data;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

/** 运营看到的发品单 */
@Data
public class ListingSheetVO {
    private Long taskId;
    /** ready、pending（类目没有属性表）、level1（商品在一级品类）、none（没有发品单，用复制助手） */
    private String mode;
    /** 1-待完善、2-待审核、3-已审核 */
    private Integer status;
    private String statusName;
    private String storeName;
    private Long categoryId;
    private String categoryPath;
    private List<ListingSettingVO.Option> categories = new ArrayList<>();
    private List<ListingSheetBuilder.Step> steps = new ArrayList<>();
    private List<ListingFieldVO> fields = new ArrayList<>();
    private ListingPriceVO price;
    private ListingPackVO pack;
    private boolean estimate;
    private List<ListingMediaVO> media = new ArrayList<>();
    private int companyImageCount;
    /** 可以改选的公司介绍；introId 为当前用的那份 */
    private List<Intro> intros = new ArrayList<>();
    private String introId;
    private int missingCount;
    private int confirmCount;
    /** 店铺模板没填、这张发品单也没补的项 */
    private List<String> templateMissing = new ArrayList<>();
    private Ai ai;
    private String reviewedBy;
    private LocalDateTime reviewedAt;
    private String backReason;
    private Problem problem;
    private String returnReason;
    private Long claimedBy;
    private String claimedByName;
    private LocalDateTime claimedAt;
    private int progressDone;
    private int progressTotal;
    private List<AttachmentVO> attachments = new ArrayList<>();
    /** 发布时用的估算包装；为空表示不用提醒 */
    private ListingPackVO publishedPack;
    private ListingPackVO measuredPack;

    public record Intro(String id, String name) {
    }

    /** status 同 AI 任务：1-排队中、2-处理中、3-已完成、4-失败 */
    @Data
    public static class Ai {
        private Integer status;
        private String errorMessage;
    }

    @Data
    public static class Problem {
        private String field;
        private String message;
        private String by;
        private LocalDateTime at;
    }
}
