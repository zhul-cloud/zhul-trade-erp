package com.zhul.erp.modules.system.dto;

import lombok.Data;

import java.time.LocalDateTime;
import java.util.List;

@Data
public class OperateLogVO {
    private Long id;
    private String operatorName;
    private String menu;
    private String operation;
    private Integer result;
    private String ip;
    private LocalDateTime operateTime;
    /** 涉及的单据号（从操作内容里取，最多 3 个），没有时为空列表 */
    private List<String> docNos;
}
