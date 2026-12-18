package com.zhul.erp.modules.lead.dto;

import lombok.Data;

import java.time.LocalDateTime;

/** 收信邮箱：不返回密码，只说明有没有设置 */
@Data
public class LeadMailboxVO {
    private Long id;
    private String address;
    private String host;
    private Boolean passwordSet;
    /** 收取范围（1-全部邮件、2-只收规则里的发件人） */
    private Integer receiveScope;
    /** 0-停用、1-启用 */
    private Integer status;
    private LocalDateTime lastSuccessAt;
    /** 连续 3 次收信失败 */
    private Boolean abnormal;
    private String lastError;
    /** 今天收到的邮件数 */
    private Long todayCount;
}
