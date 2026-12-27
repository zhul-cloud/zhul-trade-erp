package com.zhul.erp.modules.crm.review.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** 每日复盘的请求体 */
public final class ReviewRequests {

    private ReviewRequests() {
    }

    public record Member(@NotNull(message = "请选择人员") Long userId,
                         @NotNull @Min(value = 1, message = "参加方式不正确") @Max(value = 2, message = "参加方式不正确") Integer mode,
                         Boolean focusOn) {
    }

    public record Setting(
            @NotNull(message = "请选择截止时间")
            @Pattern(regexp = "([01]\\d|2[0-3]):[0-5]\\d", message = "截止时间不正确") String cutoffTime,
            @NotEmpty(message = "复盘日至少选一天")
            List<@NotNull @Min(value = 1, message = "复盘日不正确") @Max(value = 7, message = "复盘日不正确") Integer> reviewDays,
            @NotNull(message = "请填写报价金额门槛") @DecimalMin(value = "0", message = "报价金额门槛不能小于 0")
            @Digits(integer = 16, fraction = 2, message = "报价金额门槛最多两位小数") BigDecimal quoteThreshold,
            @NotNull(message = "请填写报价没跟进天数") @Min(value = 1, message = "报价没跟进天数为 1–30")
            @Max(value = 30, message = "报价没跟进天数为 1–30") Integer quoteIdleDays,
            @NotNull(message = "请填写 PI 没跟进天数") @Min(value = 1, message = "PI 没跟进天数为 1–30")
            @Max(value = 30, message = "PI 没跟进天数为 1–30") Integer piIdleDays,
            @NotNull(message = "请填写新商机观察天数") @Min(value = 3, message = "新商机观察天数为 3–30")
            @Max(value = 30, message = "新商机观察天数为 3–30") Integer observeDays,
            @Min(value = 1, message = "点评给谁看不正确") @Max(value = 2, message = "点评给谁看不正确") Integer chatReviewTo,
            @NotNull @Valid List<Member> members) {
    }

    /** 明日计划的一件；日期不填为默认 */
    public record Plan(
            @NotNull(message = "请选择类型") @Min(value = 1, message = "类型不正确") @Max(value = 5, message = "类型不正确") Integer type,
            @NotBlank(message = "请填写内容") @Size(max = 200, message = "内容不超过 200 字") String content,
            @Size(max = 50, message = "一件最多 50 位客户") List<Long> customerIds,
            LocalDate planDate,
            Long itemId) {
    }

    /**
     * 对条目的决定，decision 见 ReviewConstants.DECISION_*。
     * INVALID 用 invalidReason；TRANSFER 用 ownerId；note 为说明（判无效、换人跟时作为原因说明）
     */
    public record Decision(@NotBlank(message = "请选择决定") String decision,
                           @Size(max = 200, message = "说明不超过 200 字") String note,
                           Integer invalidReason, Long ownerId) {
    }

    /** 今天不联系；reason 见 ReviewConstants.SKIP_* */
    public record Skip(@NotNull(message = "请选择原因") @Min(value = 1, message = "原因不正确") @Max(value = 4, message = "原因不正确")
                       Integer reason, LocalDate until, @Size(max = 200, message = "说明不超过 200 字") String note) {
    }

    /** 明天想跟的一位客户 */
    public record Wish(@NotNull(message = "请选择客户") Long customerId, @Size(max = 200, message = "内容不超过 200 字") String content) {
    }

    /** 业务员认为点评说得不对；为空是撤回 */
    public record Objection(@Size(max = 200, message = "原因不超过 200 字") String note) {
    }

    public record Wishes(@NotNull @Valid List<Wish> items) {
    }

    public record Judge(@NotNull(message = "请选择做了还是没做") Boolean done) {
    }
}
