package com.zhul.erp.modules.inquiry.sourcing.dto;

import lombok.Data;

import java.time.LocalDateTime;

/** 询价任务的一条流转记录 */
@Data
public class TaskLogVO {
    /** 0 为无；7 为已退回 */
    private Integer fromStatus;
    private String fromStatusName;
    private Integer toStatus;
    private String toStatusName;
    private String action;
    private String note;
    /** 系统操作为「系统」 */
    private String operatorName;
    private LocalDateTime time;
}
