package com.zhul.erp.modules.product.candidate.dto;

import lombok.Data;

import java.time.LocalDateTime;
import java.util.List;

/** 商品候选；sources 只含本公司的来源（平台账号看全部），列表只返回最近 3 条，详情返回全部 */
@Data
public class CandidateVO {
    private Long id;
    private Long brandId;
    /** 已识别的品牌名称 */
    private String brandName;
    /** 品牌原文 */
    private String brandText;
    private String mpnRaw;
    /** 订货号（物料号、料号），多个用英文逗号分隔 */
    private String orderCode;
    private Long categoryId;
    private String categoryName;
    private String categoryText;
    /** 品类是否 AI 建议（0-否、1-是） */
    private Integer aiCategory;
    /** 品牌 AI 解析结果（0-未解析、1-匹配到已有品牌、2-未识别） */
    private Integer aiBrand;
    /** AI 给出的品牌名（未识别时供审核参考） */
    private String aiBrandName;
    /** 详情专用：品牌没认出（或 AI 记为 Others）时，品牌库里相近、且建议明确（可默认选中）的已有品牌；否则为空 */
    private Long similarBrandId;
    private String similarBrandName;
    /** 相近的依据，如「相近：Schneider Electric（名称包含）」；建议不明确时只有这一项，作提示 */
    private String similarBrandText;
    private String productName;
    private String description;
    private String descriptionEn;
    private Integer status;
    private String statusName;
    private Integer level;
    private String levelName;
    /** 询盘次数（来源中的询盘型号数）、成交次数（来源中的订单数）；租户只统计本公司 */
    private Integer inquiryCount;
    private Integer dealCount;
    /** 来源中的历史单据条数（上线前的订单、采购、仓库单据，可信度按「已成交」算，但没有订单号，不计入成交次数）；租户只统计本公司 */
    private Integer historyCount;
    /** 来源中的导入、手动条数（不带询盘型号，可信度按「询盘出现」算），写进依据，免得档位旁边是「—」；租户只统计本公司 */
    private Integer importCount;
    private Integer manualCount;
    private LocalDateTime firstSeenAt;
    private LocalDateTime lastSeenAt;
    private Long productId;
    /** 候选商品被各类单据引用的条数（单据类型 → 条数，只列大于 0 的；待审核时才有） */
    private java.util.Map<String, Long> references;
    /** 已被销售订单及之后的单据引用：不能驳回，只能建档或并入 */
    private Boolean usedByOrders;
    private String productLabel;
    private Integer rejectReason;
    private String rejectReasonName;
    private String rejectNote;
    private String reviewedByName;
    private LocalDateTime reviewedAt;
    /** 建议的生命周期（商品口径）与依据：取来源询盘型号里采购最近核实的生产状态 */
    private Integer suggestedLifecycle;
    private String suggestedLifecycleSource;
    /** 回填自哪个询盘原文（真实型号来源时），列表展示用 */
    private String originalModel;
    private List<Source> sources;
    /** 本公司来源条数（平台账号为全部） */
    private Integer mineSourceCount;
    /** 其他公司的来源条数（租户账号看到的） */
    private Integer otherSourceCount;
    private LocalDateTime createTime;
    private String createBy;
    private LocalDateTime updateTime;
    private String updateBy;

    @Data
    public static class Source {
        private Integer sourceType;
        private String sourceTypeName;
        private Long customerInquiryId;
        private String inquiryCode;
        /** 询盘里的原文型号 */
        private String originalModel;
        private Long soId;
        private String soNo;
        /** 导入来源：文件名与导入人 */
        private String fileName;
        private String createBy;
        private LocalDateTime createTime;
    }
}
