package com.zhul.erp.modules.crm.dto;

import lombok.Data;

import java.time.LocalDate;
import java.time.LocalDateTime;

/** 商机列表行 */
@Data
public class OpportunityVO {

    private Long id;
    private String opportunityCode;
    private Long customerId;
    /** 客户展示名：有客户名称用名称，否则用联系人名称 */
    private String customerName;
    /** 客户主联系人姓名（客户没有名称时名称已显示联系人，这里为空） */
    private String customerContact;
    private boolean customerNameMissing;
    private String country;
    private Integer sourceChannel;
    private String aliLevel;
    private LocalDate firstContactDate;
    private Long ownerId;
    private String ownerName;
    private String stageCode;
    private String stageName;
    /** 阶段类别：1-进行中、2-赢单、3-输单、4-无效 */
    private Integer stageCategory;
    private String demandSummary;
    private LocalDateTime updateTime;
    private String updateBy;
    private LocalDateTime createTime;
    private String createBy;
    /** 历史迁移的单据（只读） */
    private Boolean migrated;
    /** 结束原因（输单、无效）；24 为超期未确认（系统自动结束） */
    private Integer closeReason;
    private String closeReasonLabel;
    /** 系统超期自动结束、还没补真实原因 */
    private boolean pendingReason;
    /** 进行中的商机：到这天还没赢单或输单，系统自动结束（首次接触 + 20 天） */
    private LocalDate autoCloseOn;
    /** 结束时间 */
    private LocalDateTime closedAt;
}
