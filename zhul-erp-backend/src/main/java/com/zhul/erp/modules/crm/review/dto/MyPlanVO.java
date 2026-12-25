package com.zhul.erp.modules.crm.review.dto;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/**
 * 今日待办里的一条复盘安排
 *
 * @param joined    负责人自己选的「我来介入」
 * @param canFinish 由本人点「做完了」（其他、我来介入）；其余由系统判断
 * @param hint      没做完的补充，如「还差 1 位客户」
 */
public record MyPlanVO(Long id, int type, String typeName, String content, List<DailyReviewVO.Customer> customers, LocalDate planDate,
                       int dayNo, String assignedByName, boolean joined, boolean done, String basis, String hint, LocalDateTime doneAt,
                       boolean canFinish) {
}
