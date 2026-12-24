package com.zhul.erp.modules.quotation.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.util.List;

/** 报价单型号行（系统内查看，含成本与利润） */
@Data
public class QuotationItemVO {
    /** 型号备注（业务员填写，只在系统内显示，openspec item-remark）；没有时为空 */
    private String itemRemark;
    /** 行备注（客户可见，openspec feedback-1202-insights）：导出报价单、PI 时输出；和系统内的型号备注是两项 */
    private String customerNote;
    /** 采购回价备注（成本取自的那条回价，只在系统内显示）：编辑行备注时作参考，点「带入」才填进行备注 */
    private String purchaseNote;
    private Long id;
    private Integer lineNo;
    private Long customerInquiryId;
    private String inquiryCode;
    private Long inquiryItemId;
    private String model;
    /** 客户型号（询盘确认的型号）；与型号相同时为空 */
    private String customerModel;
    /** 已发送的当前有效版本：询盘型号的真实型号已更新为这个型号（与型号不同时才有值） */
    private String modelUpdatedTo;
    /** 询盘型号上的订货号（物料号、料号），辅助识别，只在系统内显示 */
    private String orderCode;
    /** 对应的商品档案（来源询盘型号已建档，或按品牌 + 型号匹配到）；没有时为空 */
    private Long productId;
    /** 引用的商品是候选（还没建档），型号旁标「候选」 */
    private Boolean productCandidate;
    /** 候选审核用的候选 ID，productCandidate 为 true 时有值 */
    private Long productCandidateId;
    /** 采购填的内部无货原因名称（只在系统内显示）；无货但没有填原因时为空串，不是无货时为空 */
    private String sourcingNoStockReasonName;
    /** 采购填的无货说明 */
    private String sourcingNoStockNote;
    private String brand;
    private String category;
    private String description;
    /** 英文描述（给客户看的单据用；系统内显示中文 description） */
    private String descriptionEn;
    private Integer itemCondition;
    private String conditionName;
    private Integer leadTime;
    private String leadTimeName;
    private String warranty;
    private Integer quantity;
    private Boolean noStock;
    /** 无货行：无货且没有填售价，不报价、不计入合计 */
    private Boolean noStockLine;
    /** 替代型号（无货行） */
    private String replacementModel;
    /** 无货原因（0-非无货行、1-暂时缺货、2-已停产、3-停产有替代型号、4-其他） */
    private Integer noStockReason;
    private String noStockNote;
    /** 带入时还在询价（未回价），按无货报 */
    private Boolean pendingAsNoStock;
    /** 发给客户的单据上的品牌（英文名；品牌资料里匹配不到时与原文相同） */
    private String brandEn;
    /** 成本取自的回价；保存时传新的回价 ID 表示取用新成本价 */
    private Long costQuoteId;
    /** 型号有新的采购成本价可以取用；没有时为空 */
    private NewCost newCost;
    private BigDecimal costPrice;
    private BigDecimal costPriceForeign;
    private Integer pricingMode;
    private BigDecimal marginRate;
    private BigDecimal markupAmount;
    private BigDecimal suggestedMargin;
    private String suggestBasis;
    private BigDecimal floorMargin;
    private Boolean belowFloor;
    /** 建议主管核价提示文字 */
    private List<String> hints;
    /** 供应提示（成本 N 天前、货源需确认 / 未验证、无稳定渠道）；只在草稿和修改中的版本上有 */
    private List<String> supplyHints;
    private BigDecimal unitPrice;
    private BigDecimal unitPriceCny;
    private BigDecimal amount;
    private BigDecimal amountCny;
    private BigDecimal netProfit;
    private BigDecimal netProfitCny;
    /** 已进入有效销售订单 */
    private Boolean won;

    /** 取用后这一行会变成什么样（不含渠道与店铺：业务员没有货源权限） */
    @Data
    public static class NewCost {
        private Long costQuoteId;
        private BigDecimal costPrice;
        private Integer itemCondition;
        private String conditionName;
        private Integer leadTime;
        private String leadTimeName;
        private BigDecimal suggestedMargin;
        private String suggestBasis;
        private BigDecimal floorMargin;
        private List<String> hints;
    }
}
