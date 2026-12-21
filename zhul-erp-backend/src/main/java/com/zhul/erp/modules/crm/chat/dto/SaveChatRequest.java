package com.zhul.erp.modules.crm.chat.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

/** 核对后保存：只提交改过的消息和删掉的序号，其余以识别结果为准 */
@Data
public class SaveChatRequest {
    @Valid
    private List<Edit> edits = new ArrayList<>();
    private List<Integer> deleted = new ArrayList<>();
    /** 聊天对象和客户对不上时，业务员已核对 */
    private Boolean contactConfirmed;

    /** 一条消息核对后的完整值 */
    @Data
    public static class Edit {
        @NotNull(message = "消息序号不能为空")
        private Integer seq;
        private Integer direction;
        private LocalDate date;
        private String time;
        @Size(max = 20000, message = "一条消息不能超过20000个字")
        private String content;
    }
}
