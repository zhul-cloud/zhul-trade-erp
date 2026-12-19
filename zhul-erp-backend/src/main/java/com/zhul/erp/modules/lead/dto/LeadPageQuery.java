package com.zhul.erp.modules.lead.dto;

import lombok.Data;

import java.time.LocalDate;

/** 线索列表筛选 */
@Data
public class LeadPageQuery {
    private Integer page;
    private Integer pageSize;
    /** 联系人、公司、需求、邮件标题、发件地址 */
    private String keyword;
    /** 取值同 sales_lead.status；6-建议忽略（待处理里归在「建议忽略」的），2 不含它们 */
    private Integer view;
    private Integer channel;
    private Integer leadType;
    /** 询盘类邮件再分：1-新商机、2-新询盘（同时限定为询盘） */
    private Integer inquiryKind;
    /** 负责人，只对能看到多个负责人的用户有意义 */
    private Long ownerId;
    /** 只看自己负责的 */
    private Boolean mine;
    /** 快捷筛选：未分配、疑似重复、未识别 */
    private Boolean unassigned;
    private Boolean suspect;
    private Boolean unrecognized;
    /** 只看系统自动处理的（已撤销的不算） */
    private Boolean auto;
    private LocalDate receivedFrom;
    private LocalDate receivedTo;
    /** 排序字段：updateTime（默认）、receivedAt、createTime */
    private String sortField;
    private Boolean asc;
}
