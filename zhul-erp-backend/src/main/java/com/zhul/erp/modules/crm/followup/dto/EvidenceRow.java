package com.zhul.erp.modules.crm.followup.dto;

import lombok.Data;

import java.time.LocalDate;
import java.time.LocalDateTime;

/** 一条跟进凭据 */
@Data
public class EvidenceRow {
    /** 见 FollowupEvidence.CHAT / DOC / TALK */
    private int type;
    /** 单据的种类：QUOTE、PI、RECEIPT；其他凭据为空 */
    private String doc;
    private Long customerId;
    /** 上传人、记录人或单据负责人 */
    private Long userId;
    /** 上传、跟进记录或单据的ID */
    private Long sourceId;
    /** 沟通日期 */
    private LocalDate day;
    /** 登记时间 */
    private LocalDateTime at;
    /** 单据说明或客户原话 */
    private String text;
}
