package com.zhul.erp.modules.inquiry.sourcing.dto;

import lombok.Data;

import java.util.List;

/** 我的询价任务中的一个型号 */
@Data
public class MyTaskItemVO {
    /** 型号备注（业务员填写，只在系统内显示，openspec item-remark）；没有时为空 */
    private String itemRemark;
    private Long id;
    private String model;
    /** 订货号（物料号、料号），辅助识别 */
    private String orderCode;
    private String originalModel;
    private Integer quantity;
    private String unit;
    private String description;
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
    private String inquiryScript;
    private List<String> searchKeywords;
    private List<MyQuoteVO> quotes;
    private Integer quoteStatus;
    /** 上一轮记录（其他处理人） */
    private List<PreviousQuoteVO> previous;
    /** 历史询价摘要：最近一次成交（DEAL），没有时最近一次询价（QUOTE）；都没有时为空 */
    private String historyKind;
    private java.math.BigDecimal historyPrice;
    private java.time.LocalDate historyDate;
    /** 已报给客户（出现在已发送及之后的报价单中），回价只读 */
    private Boolean locked;
    /** 型号实物图：与回价分开，已报给客户后仍可补传 */
    private List<com.zhul.erp.modules.attachment.dto.AttachmentVO> photos;
    /** 能否上传、删除实物图：型号已回价、询盘没有取消 */
    private Boolean photoEditable;
    /** 兼职回价的审核状态：1-待审核、2-已通过、3-被退回；不需要审核或还没提交时为空 */
    private Integer reviewStatus;
    /** 被退回时的退回原因 */
    private String reviewNote;
    private String reviewedByName;
    private java.time.LocalDateTime reviewedAt;
}
