package com.zhul.erp.modules.product.merge.dto;

import lombok.Data;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

/** 已并入商品的合并记录（商品详情显示「已并入 → 保留的商品」） */
@Data
public class ProductMergeInfoVO {
    private Long intoId;
    private String intoModel;
    private String operatorName;
    private LocalDateTime mergedAt;
    private String reason;
    /** 单据类型 → 改指向的条数 */
    private Map<String, Long> docs;
    /** 资料类别 → 搬过去的条数（已建档合并才有） */
    private Map<String, Integer> master;
    /** 规格以保留商品为准的差异 */
    private List<ProductMergeCheckVO.SpecDiff> specDiffs;
}
