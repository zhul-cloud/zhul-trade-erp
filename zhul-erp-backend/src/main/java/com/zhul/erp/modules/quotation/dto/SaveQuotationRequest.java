package com.zhul.erp.modules.quotation.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

/** 保存草稿报价单（预览也用同一结构，不落库）：型号行以 id 对应已有行，请求里没有的行删除 */
@Data
public class SaveQuotationRequest {
    @NotBlank(message = "请选择报价币种")
    private String currencyCode;
    @Size(max = 16, message = "贸易术语不能超过 16 个字符")
    private String incoterm;
    @Size(max = 64, message = "术语地点不能超过 64 个字符")
    private String incotermPlace;
    private LocalDate validUntil;
    @Size(max = 500, message = "备注不能超过 500 字")
    private String remark;
    @NotNull(message = "请至少保留一个型号")
    @Size(min = 1, max = 300, message = "型号行需要 1–300 行")
    @Valid
    private List<Item> items;
    @Size(max = 20, message = "费用行最多 20 行")
    @Valid
    private List<Fee> fees = new ArrayList<>();

    @Data
    public static class Item {
        @NotNull(message = "型号行缺少 ID")
        private Long id;
        /** 取用新成本价：型号当前采购成本价对应的回价 ID；为空或与原来相同表示不变 */
        private Long costQuoteId;
        @Size(max = 300, message = "描述不能超过 300 字")
        private String description;
        @Size(max = 300, message = "英文描述不能超过 300 字")
        /** 英文描述（给客户看的单据用；系统内显示中文 description） */
        private String descriptionEn;
        private Integer leadTime;
        @Size(max = 32, message = "质保不能超过 32 个字符")
        private String warranty;
        /** 行备注（客户可见）；为空不改 */
        @Size(max = 200, message = "行备注不能超过 200 字")
        private String customerNote;
        @NotNull(message = "请填写数量")
        @Min(value = 1, message = "数量需要是正整数")
        private Integer quantity;
        /** 定价方式（1-按毛利率、2-按加价、3-直接填外币售价） */
        @NotNull(message = "请选择定价方式")
        private Integer pricingMode;
        private BigDecimal marginRate;
        private BigDecimal markupAmount;
        private BigDecimal unitPrice;
        /** 替代型号（无货行可改、可清空） */
        @Size(max = 128, message = "替代型号不能超过 128 个字符")
        private String replacementModel;
        /** 无货原因（1-暂时缺货、2-已停产、3-停产有替代型号、4-其他）；不传时保持原值 */
        private Integer noStockReason;
        /** 原因为「其他」时给客户看的英文说明 */
        @Size(max = 100, message = "无货说明不能超过 100 个字符")
        private String noStockNote;
    }

    @Data
    public static class Fee {
        /** 费用类型编码（字典 sales_fee_type）；不传时按名称推断（兼容旧调用方） */
        @Size(max = 32, message = "费用类型编码不能超过 32 个字符")
        private String feeCode;
        /** 中文名：类型为「其他」时必填 */
        @Size(max = 32, message = "费用名称不能超过 32 个字")
        private String feeLabel;
        /** 对客名称（印在报价单上）；为空时取类型的英文名 */
        @Size(max = 64, message = "对客名称不能超过 64 个字符")
        private String feeName;
        @NotNull(message = "请填写费用金额")
        private BigDecimal amount;
    }
}
