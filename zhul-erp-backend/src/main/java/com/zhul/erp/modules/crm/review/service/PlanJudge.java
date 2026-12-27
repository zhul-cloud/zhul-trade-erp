package com.zhul.erp.modules.crm.review.service;

import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.modules.crm.followup.dto.EvidenceRow;
import com.zhul.erp.modules.crm.followup.support.FollowupEvidence;
import com.zhul.erp.modules.crm.review.constants.ReviewConstants;
import com.zhul.erp.modules.crm.review.dto.ReviewRows;
import com.zhul.erp.modules.crm.review.entity.ReviewPlanDO;
import com.zhul.erp.modules.crm.review.repository.ReviewFactsMapper;
import com.zhul.erp.modules.crm.review.repository.ReviewPlanMapper;
import com.zhul.erp.modules.crm.review.support.ReviewJson;
import com.zhul.erp.modules.crm.review.support.ReviewRules;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.function.Predicate;
import java.util.stream.Collectors;

/**
 * 计划做了没有（spec「检查承诺」）：只看计划确定之后、until 之前发生的事；「其他」与介入由人判断。
 * 打开「今天重点」的人（since 不为空）只认有凭据的沟通，打开以前记的跟进仍按原规则。
 */
@Component
@RequiredArgsConstructor
public class PlanJudge {

    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("MM-dd HH:mm");
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("MM-dd");
    private static final int BASIS_MAX = 200;

    private final ReviewFactsMapper facts;
    private final ReviewPlanMapper planMapper;
    private final FollowupEvidence evidence;
    private final ReviewJson json;

    /** 做了的依据 */
    private record Basis(String text, int type, Long id) {

        static Basis of(String text) {
            return new Basis(text, FollowupEvidence.NONE, 0L);
        }
    }

    /**
     * 系统能判断的计划，做了就标为做了并写依据；人工判断过的不再改。返回是否已做
     *
     * @param chatUntil 聊天的保存时间上限；复盘「更新」时算上截止后补传的
     * @param since     执行人打开「今天重点」的时间，没有打开时为 null
     */
    public boolean refresh(ReviewPlanDO p, LocalDateTime until, LocalDateTime chatUntil, LocalDateTime since) {
        if (p.getStatus() != ReviewConstants.PLAN_ACTIVE || p.getJudgedBy() == ReviewConstants.JUDGED_USER
                || !ReviewConstants.KINDS_CHECKED.contains(p.getKind())) {
            return p.getStatus() == ReviewConstants.PLAN_DONE;
        }
        Basis basis = basis(p, until, chatUntil, since);
        if (basis == null) {
            return false;
        }
        String text = basis.text().length() > BASIS_MAX ? basis.text().substring(0, BASIS_MAX) : basis.text();
        LocalDateTime now = LocalDateTime.now();
        int n = planMapper.update(null, new LambdaUpdateWrapper<ReviewPlanDO>().eq(ReviewPlanDO::getId, p.getId())
                .eq(ReviewPlanDO::getStatus, ReviewConstants.PLAN_ACTIVE)
                .set(ReviewPlanDO::getStatus, ReviewConstants.PLAN_DONE)
                .set(ReviewPlanDO::getJudgedBy, ReviewConstants.JUDGED_SYSTEM)
                .set(ReviewPlanDO::getBasis, text)
                .set(ReviewPlanDO::getEvidenceType, basis.type())
                .set(ReviewPlanDO::getEvidenceId, basis.id())
                .set(ReviewPlanDO::getDoneAt, now)
                .set(ReviewPlanDO::getUpdateTime, now));
        if (n > 0) {
            p.setStatus(ReviewConstants.PLAN_DONE);
            p.setJudgedBy(ReviewConstants.JUDGED_SYSTEM);
            p.setBasis(text);
            p.setEvidenceType(basis.type());
            p.setEvidenceId(basis.id());
            p.setDoneAt(now);
        }
        return n > 0;
    }

    /** 做了的依据；没做或不由系统判断时为 null */
    private Basis basis(ReviewPlanDO p, LocalDateTime until, LocalDateTime chatUntil, LocalDateTime since) {
        List<Long> customers = json.readIds(p.getCustomerIds());
        LocalDateTime from = p.getEffectiveAt();
        if (customers.isEmpty() || from == null || !from.isBefore(until)) {
            return null;
        }
        return since == null ? plain(p, customers, from, until) : proven(p, customers, from, until, chatUntil, since);
    }

    private Basis plain(ReviewPlanDO p, List<Long> customers, LocalDateTime from, LocalDateTime until) {
        Long c = customers.get(0);
        return switch (p.getType()) {
            case ReviewConstants.TYPE_QUOTE -> {
                String no = facts.sentQuote(c, from, until);
                yield no == null ? null : Basis.of("发出报价单 " + no);
            }
            case ReviewConstants.TYPE_PAYMENT -> {
                ReviewRows.Doc r = facts.receivedPayment(c, from, until);
                yield r != null ? Basis.of("到账 " + ReviewRules.money(r)) : followed(p, c, from, until);
            }
            case ReviewConstants.TYPE_FOLLOW -> followed(p, c, from, until);
            case ReviewConstants.TYPE_CHAT -> facts.chatSavedCustomers(customers, from, until).size() == customers.size()
                    ? Basis.of("聊天已补上") : null;
            default -> null;
        };
    }

    private Basis followed(ReviewPlanDO p, Long customer, LocalDateTime from, LocalDateTime until) {
        LocalDateTime at = facts.followedAt(customer, p.getExecutorId(), from, until);
        return at == null ? null : Basis.of(TIME.format(at) + " 记了跟进");
    }

    /** 要有凭据（spec crm/sales-day「跟进凭据」）；沟通日期不能早于计划确定的日期 */
    private Basis proven(ReviewPlanDO p, List<Long> customers, LocalDateTime from, LocalDateTime until, LocalDateTime chatUntil,
                         LocalDateTime since) {
        List<EvidenceRow> rows = evidence(p, customers, from, until, chatUntil);
        if (p.getType() == ReviewConstants.TYPE_CHAT) {
            List<EvidenceRow> chats = rows.stream().filter(e -> e.getType() == FollowupEvidence.CHAT).toList();
            Set<Long> got = chats.stream().map(EvidenceRow::getCustomerId).collect(Collectors.toSet());
            return got.size() < customers.size() ? null : last(chats, e -> true);
        }
        return switch (p.getType()) {
            case ReviewConstants.TYPE_QUOTE -> last(rows, e -> FollowupEvidence.DOC_QUOTE.equals(e.getDoc()));
            case ReviewConstants.TYPE_PAYMENT -> {
                Basis paid = last(rows, e -> FollowupEvidence.DOC_RECEIPT.equals(e.getDoc()));
                yield paid != null ? paid : orElse(last(rows, e -> e.getType() != FollowupEvidence.DOC), p, customers, from, since);
            }
            case ReviewConstants.TYPE_FOLLOW -> orElse(last(rows, e -> true), p, customers, from, since);
            default -> null;
        };
    }

    private Basis orElse(Basis found, ReviewPlanDO p, List<Long> customers, LocalDateTime from, LocalDateTime since) {
        return found != null || !from.isBefore(since) ? found : followed(p, customers.get(0), from, since.minusSeconds(1));
    }

    private List<EvidenceRow> evidence(ReviewPlanDO p, List<Long> customers, LocalDateTime from, LocalDateTime until, LocalDateTime chatUntil) {
        LocalDate day = from.toLocalDate();
        // 聊天、电话由执行人自己上传或记录；单据和到账只看客户
        return evidence.find(customers, null, day, until, chatUntil).stream()
                .filter(e -> !e.getAt().isBefore(from) && !e.getDay().isAfter(until.toLocalDate()))
                .filter(e -> e.getType() == FollowupEvidence.DOC || Objects.equals(e.getUserId(), p.getExecutorId())).toList();
    }

    /** 最近的一条，说明用它写 */
    private static Basis last(List<EvidenceRow> rows, Predicate<EvidenceRow> wanted) {
        return rows.stream().filter(wanted).max(Comparator.comparing(EvidenceRow::getAt))
                .map(e -> new Basis(switch (e.getType()) {
                    case FollowupEvidence.CHAT -> DAY.format(e.getDay()) + " 的聊天";
                    case FollowupEvidence.TALK -> e.getText();
                    default -> TIME.format(e.getAt()) + " " + e.getText();
                }, e.getType(), e.getSourceId())).orElse(null);
    }

    /** 计划确定后记过跟进，但没有凭据 */
    public boolean oral(ReviewPlanDO p, LocalDateTime until) {
        List<Long> customers = json.readIds(p.getCustomerIds());
        return p.getStatus() != ReviewConstants.PLAN_DONE && p.getEffectiveAt() != null
                && !evidence.orals(customers, p.getEffectiveAt(), until).isEmpty();
    }

    /** 没做的补充说明：补聊天还差几位 */
    public String undoneHint(ReviewPlanDO p, LocalDateTime until) {
        List<Long> customers = json.readIds(p.getCustomerIds());
        if (p.getType() != ReviewConstants.TYPE_CHAT || customers.size() < 2) {
            return "";
        }
        int left = customers.size() - facts.chatSavedCustomers(customers, p.getEffectiveAt(), until).size();
        return left < customers.size() ? "还差 " + left + " 位客户" : "";
    }
}
