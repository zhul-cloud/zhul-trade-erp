package com.zhul.erp.modules.crm.review.dto;

import lombok.Data;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/** 今日待办里的一条复盘安排 */
@Data
public class MyPlanVO {
    private Long id;
    private int type;
    private String typeName;
    private String content;
    private List<DailyReviewVO.Customer> customers;
    private LocalDate planDate;
    private int dayNo;
    private String assignedByName;
    /** 负责人自己选的「我来介入」 */
    private boolean joined;
    private boolean done;
    private String basis;
    /** 没做完的补充，如「还差 1 位客户」 */
    private String hint;
    private LocalDateTime doneAt;
    /** 由本人点「做完了」（其他、我来介入）；其余由系统判断 */
    private boolean canFinish;
    /** 今天重点的说明；没有打开的人为空 */
    private Focus focus;

    @Data
    public static class Focus {
        /** 谁定的（1-负责人、2-系统、3-业务员本人） */
        private int source;
        /** 为什么是今天，如「已过预计付款日 2 天」 */
        private String reason;
        /** 过了预计付款日 */
        private boolean overdue;
        private ItemEvidence.Doc doc;
        private String blockerName;
        /** 怎么聊：卡点应对的第一条，没有卡点取阶段默认动作 */
        private String how;
        /** 上次跟进定的下一步 */
        private String lastNext;
        /** 做了的凭据，见 FollowupEvidence */
        private int evidenceType;
        /** 只有口头记录 */
        private boolean oral;
        /** 上传的是以前的聊天：最近一条我方消息的日期 */
        private LocalDate oldChatDay;
        private Integer skipReason;
        private String skipText;
        private LocalDate skipUntil;
        private String skipNote;
        /** 这次安排之后最近一次上传的结果页 */
        private Coach coach;
    }

    /** status 同 ChatCoachVO；confirmed 为已确认跟进 */
    public record Coach(Long uploadId, int status, boolean confirmed) {
    }
}
