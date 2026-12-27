package com.zhul.erp.modules.crm.review.dto;

import lombok.Data;

import java.time.LocalDate;

/** 聊完的结果页。点评只给负责人时 visible 为 false，good、fix 不返回 */
@Data
public class ChatCoachVO {
    private Long uploadId;
    private Long customerId;
    private String customerName;
    private Integer channel;
    private int savedCount;
    /** 最近一条我方消息的日期；没有我方消息为空 */
    private LocalDate lastMineDate;
    /** 1-进行中、2-已完成、3-没有完成 */
    private int status;
    private boolean visible;
    private CoachPoint good;
    private CoachPoint fix;
    private String reply;
    private String replyCn;
    /** 跟进整理的任务，0 为没有提交成功，业务员自己填 */
    private Long extractTaskId;
    /** 已经确认过跟进 */
    private boolean confirmed;
    /** 业务员提出的「说得不对」 */
    private String objection;
    /** 负责人的判断：RIGHT / WRONG，没有判断为空 */
    private String verdict;
    /** 聊天原文，自己填跟进时带入 */
    private String transcript;
}
