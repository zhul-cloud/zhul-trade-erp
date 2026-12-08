package com.zhul.erp.modules.product.merge.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.util.List;

/** 已建档商品合并前检查（openspec product-merge-archived D4）：只读，确认合并时后端重新检查 */
@Data
public class ProductMergeCheckVO {
    /** 并入的商品（之后显示「已并入」） */
    private Brief from;
    /** 保留的商品 */
    private Brief to;
    /** 单据引用：本公司按类型列出，其他公司只给条数 */
    private List<DocLine> docs;
    /** 本公司库存（在库数量） */
    private BigDecimal fromStock;
    private BigDecimal toStock;
    /** 资料：两边条数与合并后怎么处理 */
    private List<MasterLine> master;
    /** 规格两边都有、值不同的项（以保留的为准） */
    private List<SpecDiff> specDiffs;
    /** 不能合并的原因；为空可以合并 */
    private List<String> blocks;

    @Data
    public static class Brief {
        private Long id;
        private String model;
        private String brandName;
        private String categoryName;
        private Integer archiveStatus;
    }

    @Data
    public static class DocLine {
        private String label;
        private Long fromOwn;
        private Long fromOther;
        private Long toOwn;
        private Long toOther;
    }

    @Data
    public static class MasterLine {
        private String label;
        private Long fromCount;
        private Long toCount;
        /** 会搬到保留商品的条数 */
        private Long moving;
        /** 合并后怎么处理：搬过去 / 补进去 / 以保留的为准 / 转给保留的商品 / 关闭并入商品的 */
        private String action;
    }

    @Data
    public static class SpecDiff {
        private String label;
        private String fromValue;
        private String toValue;
    }
}
