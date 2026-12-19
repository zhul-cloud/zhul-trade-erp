package com.zhul.erp.modules.lead.support;

import com.zhul.erp.modules.lead.constants.LeadAutoClass;
import com.zhul.erp.modules.lead.constants.LeadConstants;
import com.zhul.erp.modules.lead.entity.LeadDO;
import com.zhul.erp.modules.lead.entity.LeadMessageDO;
import com.zhul.erp.modules.masterdata.entity.CustomerDO;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.Objects;

/** 自动处理的门槛、停用与处理条件（openspec lead-auto-process） */
public final class LeadAutoRules {

    /** 统计窗口 */
    public static final int WINDOW_DAYS = 14;
    /** 开启门槛：条数与准确率 */
    public static final int MIN_TOTAL = 30;
    public static final BigDecimal MIN_RATE = new BigDecimal("95.0");
    /** 停用：至少多少条，撤销比例超过百分之几 */
    private static final int STOP_MIN_TOTAL = 10;
    private static final int STOP_PERCENT = 10;
    /** 处理后几天内可以撤销 */
    public static final int UNDO_DAYS = 7;

    /** 近 14 天手动处理的条数与准确率（没有样本时为 null） */
    public record Accuracy(int total, BigDecimal rate) {

        public boolean reached() {
            return total >= MIN_TOTAL && rate.compareTo(MIN_RATE) >= 0;
        }
    }

    private LeadAutoRules() {
    }

    /** 准确：建议动作、客户、负责人都没改；系统没给负责人的不比较负责人。按 HALF_UP 保留一位小数，门槛按显示的值比较 */
    public static Accuracy accuracy(List<LeadDO> handled) {
        long kept = handled.stream().filter(l -> l.getActionChanged() == 0 && l.getCustomerChanged() == 0
                && (l.getSuggestOwnerId() == 0 || l.getOwnerChanged() == 0)).count();
        return new Accuracy(handled.size(), percent(kept, handled.size()));
    }

    public static boolean shouldStop(long total, long undone) {
        return total >= STOP_MIN_TOTAL && undone * 100 > total * STOP_PERCENT;
    }

    /** 百分比，HALF_UP 保留一位小数；总数为 0 时返回 null */
    public static BigDecimal percent(long n, long total) {
        return total == 0 ? null : BigDecimal.valueOf(n * 100).divide(BigDecimal.valueOf(total), 1, RoundingMode.HALF_UP);
    }

    /**
     * 有没有把握自动处理；不满足的照常留给人处理。
     *
     * @param customer    匹配到的客户，没有时为 null
     * @param activeOwner 客户负责人（新客户为建议负责人）在职时为其 ID，否则 0
     */
    public static boolean confident(LeadAutoClass type, LeadDO lead, LeadMessageDO m, LeadFacts facts, CustomerDO customer, long activeOwner) {
        boolean verified = m.getSenderVerified() == 1 && !ChannelRules.suspicious(m.getSenderName(), m.getSenderAddress(), true);
        if (lead.getRecognizeFailed() == 1 || !verified) {
            return false;
        }
        return switch (type) {
            case IGNORE -> true;
            case NOTIFY -> owned(lead, customer, activeOwner);
            // 固定询盘来源一律按询盘，需求多在附件里；其他邮件须 AI 判断为具体询价
            case INQUIRY -> owned(lead, customer, activeOwner) && lead.getChannel() > 0
                    && (lead.getContentKind() == LeadConstants.CONTENT_RFQ || m.getRuleId() != null && m.getRuleId() > 0);
            case OPPORTUNITY -> lead.getMatchType() == LeadConstants.MATCH_NEW && activeOwner > 0 && lead.getChannel() > 0
                    && StringUtils.hasText(LeadFacts.value(facts.getEmail())) && StringUtils.hasText(contactOf(facts));
        };
    }

    /** 联系人，没有时用公司名（登记商机时联系人必填） */
    public static String contactOf(LeadFacts facts) {
        String contact = LeadFacts.value(facts.getContactName());
        return StringUtils.hasText(contact) ? contact : LeadFacts.value(facts.getCompany());
    }

    /** 唯一对上已有客户，不在公海，负责人在职且就是建议的负责人 */
    private static boolean owned(LeadDO lead, CustomerDO c, long activeOwner) {
        return lead.getMatchType() == LeadConstants.MATCH_EXISTING && c != null && c.getDeletedAt() == null
                && !Objects.equals(c.getInPool(), 1) && activeOwner > 0 && activeOwner == lead.getSuggestOwnerId();
    }
}
