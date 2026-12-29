package com.zhul.erp.modules.listing.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

/** 发品单、发品设置的请求体 */
public final class ListingRequests {

    private ListingRequests() {
    }

    /** values 为 null 表示恢复自动填写；空数组表示留空 */
    public record Field(@NotBlank(message = "缺少字段") @Size(max = 80, message = "字段无效") String key,
                        @Size(max = 100, message = "最多选 100 项") List<String> values,
                        @Size(max = 200, message = "实际值最长 200 个字符") String extra) {
    }

    public record Images(@NotNull(message = "请选择图片") List<String> keys) {
    }

    /** items 为 null 表示恢复自动选择；空数组表示不要图集 */
    public record Gallery(@Size(max = 30, message = "产品图集最多 30 张") @Valid List<GalleryItem> items) {
    }

    public record GalleryItem(@NotBlank(message = "请选择图片") String media, @NotBlank(message = "请选择图片类型") String album) {
    }

    public record Category(@NotNull(message = "请选择平台类目") Long categoryId) {
    }

    /** 已勾选的确认项：字段 → 页面上看到的内容标识，内容变了就要重新确认 */
    public record Review(Map<String, String> confirms) {
    }

    public record Ids(@NotEmpty(message = "请选择任务") List<Long> ids) {
    }

    public record Submit(@Size(max = 500, message = "平台链接最长 500 个字符") String listingUrl,
                         @Size(max = 64, message = "平台商品编号最长 64 个字符") String platformItemId,
                         @Size(max = 300, message = "备注最长 300 个字符") String note,
                         @Size(max = 32, message = "平台状态最长 32 个字符") String platformStatus,
                         @Size(max = 10, message = "截图最多 10 张") List<Long> attachmentIds) {
    }

    public record Reason(@NotBlank(message = "请填写原因") @Size(max = 300, message = "原因最长 300 个字符") String reason) {
    }

    public record Problem(@NotBlank(message = "请选择出问题的字段") @Size(max = 80, message = "字段最长 80 个字符") String field,
                          @NotBlank(message = "请说明问题") @Size(max = 500, message = "说明最长 500 个字符") String message,
                          @Size(max = 10, message = "截图最多 10 张") List<Long> attachmentIds) {
    }

    public record Progress(@NotBlank(message = "缺少步骤") String step, boolean done) {
    }

    public record PlatformCategory(@NotBlank(message = "缺少平台") String platform, String path) {
    }

    public record Mapping(@NotBlank(message = "缺少平台") String platform, @NotNull(message = "请选择品类") Long erpCategoryId, Long categoryId) {
    }

    public record PackageDefault(BigDecimal weightKg, BigDecimal lengthCm, BigDecimal widthCm, BigDecimal heightCm) {
    }
}
