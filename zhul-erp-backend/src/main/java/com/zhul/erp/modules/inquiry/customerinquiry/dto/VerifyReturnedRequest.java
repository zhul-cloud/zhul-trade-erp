package com.zhul.erp.modules.inquiry.customerinquiry.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.util.ArrayList;
import java.util.List;

/** 业务员核实采购以型号存疑退回的任务：逐个型号填真实型号、补铭牌照片（12-04 反馈第 3 条） */
@Data
public class VerifyReturnedRequest {
    @NotNull(message = "请选择询价任务")
    private Long taskId;
    @Size(max = 300, message = "说明最多 300 字")
    private String note;
    @Valid
    @NotEmpty(message = "请核实型号")
    private List<Item> items;

    @Data
    public static class Item {
        @NotNull
        private Long itemId;
        /** 真实型号：null 不改，空串清空（型号没问题） */
        @Size(max = 128, message = "真实型号最多 128 个字符")
        private String actualModel;
        /** 新上传的铭牌照片 */
        @Valid
        @Size(max = 10, message = "每个型号最多 10 张铭牌照片")
        private List<AttachmentRef> nameplates = new ArrayList<>();
    }
}
