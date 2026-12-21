package com.zhul.erp.modules.crm.chat.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.time.LocalDate;
import java.util.List;

/** 提交聊天截图（spec crm/chat-record「上传聊天截图」）；图片先按 CHAT_UPLOAD 类型上传 */
@Data
public class CreateChatUploadRequest {
    @NotNull(message = "请选择客户")
    private Long customerId;
    @NotNull(message = "请选择在哪里聊的")
    private Integer channel;
    /** 按聊天先后排列 */
    @NotEmpty(message = "请先放入截图")
    @Size(max = 20, message = "一次最多 20 张截图")
    private List<Long> imageIds;
    @NotNull(message = "请选择截图日期")
    private LocalDate shotDate;
    @NotBlank(message = "缺少幂等键，请刷新后重试")
    @Size(max = 64, message = "幂等键过长")
    private String idempotencyKey;
}
