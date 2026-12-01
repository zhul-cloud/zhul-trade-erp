package com.zhul.erp.modules.product.content.dto;

import lombok.Data;

import java.util.ArrayList;
import java.util.List;

/** AI 补写一句话规格的任务状态与结果（结果只给人确认，不自动写入） */
@Data
public class SpecSummaryAiVO {
    private Long taskId;
    /** 1-排队中、2-处理中、3-已完成、4-失败 */
    private Integer status;
    private String errorMessage;
    /** 完成超过 24 小时，不能再确认写入，需要重新补写 */
    private boolean expired;
    private List<Item> items = new ArrayList<>();

    @Data
    public static class Item {
        private Long productId;
        private String brand;
        private String model;
        /** 现有的英文、俄文一句话规格 */
        private String currentEn;
        private String currentRu;
        /** AI 写的句子；为空表示 AI 没写出可用的句子 */
        private String en;
        private String ru;
        /** 依据（中文，只给人看，不保存） */
        private String basis;
    }
}
