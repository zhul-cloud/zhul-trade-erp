package com.zhul.erp.modules.lead.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** 自动处理的一类：开关、门槛与统计 */
@Data
public class LeadAutoVO {
    /** 1-忽略广告和平台通知、2-只提醒负责人、3-已有客户建询盘、4-新客户建客户商机询盘 */
    private Integer code;
    private String label;
    private boolean enabled;
    /** 开启门槛为「无限制」；否则达标才能开 */
    private boolean unlimited;
    /** 近 14 天手动处理的条数与准确率（%），没有时准确率为 null */
    private int total;
    private BigDecimal rate;
    private int needTotal;
    private BigDecimal needRate;
    private boolean reached;
    /** 最近一次开启的人与时间，开启以来自动处理与撤销的条数 */
    private String enabledByName;
    private LocalDateTime enabledAt;
    private long autoTotal;
    private long autoUndone;
    private BigDecimal autoUndoneRate;
    /** 撤销太多自动关闭的时间与当时的条数；重新打开后清空 */
    private LocalDateTime stoppedAt;
    private Integer stopTotal;
    private Integer stopUndone;
    private BigDecimal stopRate;
}
