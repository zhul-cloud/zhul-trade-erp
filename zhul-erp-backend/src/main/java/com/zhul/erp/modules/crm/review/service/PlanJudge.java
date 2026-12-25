package com.zhul.erp.modules.crm.review.service;

import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.modules.crm.review.constants.ReviewConstants;
import com.zhul.erp.modules.crm.review.dto.ReviewRows;
import com.zhul.erp.modules.crm.review.entity.ReviewPlanDO;
import com.zhul.erp.modules.crm.review.repository.ReviewFactsMapper;
import com.zhul.erp.modules.crm.review.repository.ReviewPlanMapper;
import com.zhul.erp.modules.crm.review.support.ReviewJson;
import com.zhul.erp.modules.crm.review.support.ReviewRules;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;

/** 计划做了没有（spec「检查承诺」）：只看计划确定之后、until 之前发生的事；「其他」与介入由人判断 */
@Component
@RequiredArgsConstructor
public class PlanJudge {

    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("MM-dd HH:mm");

    private final ReviewFactsMapper facts;
    private final ReviewPlanMapper planMapper;
    private final ReviewJson json;

    /** 系统能判断的计划，做了就标为做了并写依据；人工判断过的不再改。返回是否已做 */
    public boolean refresh(ReviewPlanDO p, LocalDateTime until) {
        if (p.getStatus() != ReviewConstants.PLAN_ACTIVE || p.getJudgedBy() == ReviewConstants.JUDGED_USER
                || p.getKind() != ReviewConstants.KIND_PLAN) {
            return p.getStatus() == ReviewConstants.PLAN_DONE;
        }
        String basis = basis(p, until);
        if (basis == null) {
            return false;
        }
        LocalDateTime now = LocalDateTime.now();
        int n = planMapper.update(null, new LambdaUpdateWrapper<ReviewPlanDO>().eq(ReviewPlanDO::getId, p.getId())
                .eq(ReviewPlanDO::getStatus, ReviewConstants.PLAN_ACTIVE)
                .set(ReviewPlanDO::getStatus, ReviewConstants.PLAN_DONE)
                .set(ReviewPlanDO::getJudgedBy, ReviewConstants.JUDGED_SYSTEM)
                .set(ReviewPlanDO::getBasis, basis)
                .set(ReviewPlanDO::getDoneAt, now)
                .set(ReviewPlanDO::getUpdateTime, now));
        if (n > 0) {
            p.setStatus(ReviewConstants.PLAN_DONE);
            p.setJudgedBy(ReviewConstants.JUDGED_SYSTEM);
            p.setBasis(basis);
            p.setDoneAt(now);
        }
        return n > 0;
    }

    /** 做了的依据；没做或不由系统判断时为 null */
    String basis(ReviewPlanDO p, LocalDateTime until) {
        List<Long> customers = json.readIds(p.getCustomerIds());
        LocalDateTime from = p.getEffectiveAt();
        if (customers.isEmpty() || from == null || !from.isBefore(until)) {
            return null;
        }
        Long c = customers.get(0);
        return switch (p.getType()) {
            case ReviewConstants.TYPE_QUOTE -> {
                String no = facts.sentQuote(c, from, until);
                yield no == null ? null : "发出报价单 " + no;
            }
            case ReviewConstants.TYPE_PAYMENT -> {
                ReviewRows.Doc r = facts.receivedPayment(c, from, until);
                yield r != null ? "到账 " + ReviewRules.money(r) : followed(p, c, from, until);
            }
            case ReviewConstants.TYPE_FOLLOW -> followed(p, c, from, until);
            case ReviewConstants.TYPE_CHAT -> facts.chatSavedCustomers(customers, from, until).size() == customers.size()
                    ? "聊天已补上" : null;
            default -> null;
        };
    }

    private String followed(ReviewPlanDO p, Long customer, LocalDateTime from, LocalDateTime until) {
        LocalDateTime at = facts.followedAt(customer, p.getExecutorId(), from, until);
        return at == null ? null : TIME.format(at) + " 记了跟进";
    }

    /** 没做的补充说明：补聊天还差几位 */
    public String undoneHint(ReviewPlanDO p, LocalDateTime until) {
        if (p.getType() != ReviewConstants.TYPE_CHAT) {
            return "";
        }
        List<Long> customers = json.readIds(p.getCustomerIds());
        int left = customers.size() - facts.chatSavedCustomers(customers, p.getEffectiveAt(), until).size();
        return customers.size() > 1 && left < customers.size() ? "还差 " + left + " 位客户" : "";
    }
}
