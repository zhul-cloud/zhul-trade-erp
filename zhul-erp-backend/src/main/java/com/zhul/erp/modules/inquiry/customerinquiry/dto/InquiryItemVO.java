package com.zhul.erp.modules.inquiry.customerinquiry.dto;

import lombok.Data;

/** 型号明细 */
@Data
public class InquiryItemVO {
    /** 型号备注（业务员填写，只在系统内显示，openspec item-remark）；没有时为空 */
    private String itemRemark;
    private String itemRemarkBy;
    private java.time.LocalDateTime itemRemarkAt;
    private Long id;
    private Integer lineNo;
    private String brand;
    /** 品牌匹配键（按品牌及别名识别），同品牌的不同写法相同 */
    private String brandKey;
    private String category;
    private Long categoryId;
    /** 分组键：品牌 + 一级品类（没关联品类时按品类文字），与询价任务拆分一致 */
    private String groupKey;
    private String originalModel;
    private String confirmedModel;
    /** 订货号（物料号、料号），辅助识别 */
    private String orderCode;
    private Integer confidence;
    private String correctionNote;
    private Integer quantity;
    private String unit;
    private String description;
    /** 英文描述（给客户看的单据用；系统内显示中文 description） */
    private String descriptionEn;
    private Integer lifecycle;
    private String replacementModel;
    /** 采购回填的真实型号 */
    private String actualModel;
    /** 真实型号最后修改人与时间（业务员、采购都能改） */
    private String actualModelBy;
    private java.time.LocalDateTime actualModelAt;
    /** 建档状态：0-未处理、1-已建档、2-候选中、3-待回填真实型号 */
    private Integer archiveStatus;
    private String archiveStatusName;
    /** 已建档时关联的商品 */
    private Long productId;
    private Integer difficulty;
    private Integer priceSource;
    private Integer quoteStatus;
    private Long sourcingTaskId;
    private String taskCode;
    private PriceRecordVO selectedQuote;
    /** 无货时的说明 */
    private String noStockNote;
    /** 内部无货原因名称；没有填原因时为空串 */
    private String noStockReasonName;
    /** 采购上传的型号实物图；不需要「查看货源信息」权限 */
    private java.util.List<com.zhul.erp.modules.attachment.dto.AttachmentVO> photos;
    /** 已报给客户：出现在已发送（及之后成交 / 未成交）的报价单中 */
    private Boolean quoted;
}
