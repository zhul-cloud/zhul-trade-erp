package com.zhul.erp.modules.inquiry.customerinquiry.dto;

import lombok.Data;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

/** 询盘里等业务员核实的询价任务（采购以型号存疑退回） */
@Data
public class ReturnedTaskVO {
    private Long taskId;
    private String taskCode;
    private String brand;
    private String category;
    private String returnedByName;
    private LocalDateTime returnedAt;
    private String returnNote;
    private List<Item> items = new ArrayList<>();

    @Data
    public static class Item {
        private Long itemId;
        /** 询盘里的型号（确认型号） */
        private String model;
        /** 已填的真实型号 */
        private String actualModel;
        private Integer quantity;
        /** 已有的铭牌照片 */
        private List<Plate> nameplates = new ArrayList<>();
    }

    @Data
    public static class Plate {
        private Long id;
        private String fileName;
    }
}
