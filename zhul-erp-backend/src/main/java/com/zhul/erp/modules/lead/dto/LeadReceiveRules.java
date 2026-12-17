package com.zhul.erp.modules.lead.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

import java.time.LocalDateTime;
import java.util.List;

/**
 * 收件规则：各平台的通知地址，和近 7 天没收的平台邮件。
 *
 * @param platforms 每个平台一项，没改过的为默认地址
 * @param skipped   最近到达的在前
 */
public record LeadReceiveRules(List<Platform> platforms, List<Skipped> skipped) {

    /** @param domain 通知地址须属于这个域名 */
    public record Platform(int channel, String domain, List<String> addresses) {
    }

    public record Skipped(int channel, String address, int count, LocalDateTime lastAt) {
    }

    /** 保存各平台的通知地址；没传的平台不变 */
    public record SaveRequest(@NotEmpty(message = "请填写通知地址") List<@Valid @NotNull PlatformAddresses> platforms) {
    }

    public record PlatformAddresses(@NotNull(message = "请选择平台") Integer channel,
                                    @NotEmpty(message = "每个平台至少填一个通知地址") List<@NotBlank(message = "通知地址不能为空") String> addresses) {
    }

    public record AddRequest(@NotBlank(message = "请填写通知地址") String address) {
    }
}
