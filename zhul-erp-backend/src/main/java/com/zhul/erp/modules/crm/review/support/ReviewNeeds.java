package com.zhul.erp.modules.crm.review.support;

import com.zhul.erp.modules.crm.review.constants.ReviewConstants;
import com.zhul.erp.modules.crm.review.dto.ItemEvidence;
import com.zhul.erp.modules.crm.review.entity.ReviewItemDO;
import com.zhul.erp.modules.crm.review.entity.ReviewPlanDO;

/** 一个条目还要不要处理：没解决、没决定；点评只供参考，不算 */
public final class ReviewNeeds {

    private ReviewNeeds() {
    }

    /** @param plan 检查承诺对应的计划，其他条目为 null */
    public static boolean need(ReviewItemDO i, ItemEvidence e, ReviewPlanDO plan) {
        if (i.getResolved() == 1 || !i.getDecision().isEmpty() || ReviewConstants.REASON_CHAT_REVIEW.equals(i.getReasonCode())) {
            return false;
        }
        if (i.getStep() != ReviewConstants.STEP_COMMITMENT) {
            return true;
        }
        // 系统挑选和业务员自己提的没做，不要求选顺延或取消
        if (e.getCommitment().isDaily()) {
            return false;
        }
        // 在另一份复盘里已经顺延或取消的，不用再处理
        return !ReviewConstants.RESULT_DONE.equals(e.getCommitment().getResult())
                && (plan == null || (plan.getStatus() != ReviewConstants.PLAN_POSTPONED && plan.getStatus() != ReviewConstants.PLAN_CANCELLED));
    }
}
