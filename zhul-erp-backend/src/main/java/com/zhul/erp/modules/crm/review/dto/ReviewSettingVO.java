package com.zhul.erp.modules.crm.review.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.util.List;

/** 复盘设置与参加人员 */
@Data
public class ReviewSettingVO {
    private String cutoffTime;
    private List<Integer> reviewDays;
    private BigDecimal quoteThreshold;
    private String thresholdCurrency;
    private Integer quoteIdleDays;
    private Integer piIdleDays;
    private Integer observeDays;
    /** 点评给谁看（1-只给负责人、2-也给业务员） */
    private Integer chatReviewTo;
    /** 本公司启用的账号，focusOn 为「今天重点」；mode：0-不参加、1-参加复盘、2-单独看 */
    private List<User> users;

    public record User(Long id, String name, String deptName, int mode, boolean focusOn) {
    }
}
