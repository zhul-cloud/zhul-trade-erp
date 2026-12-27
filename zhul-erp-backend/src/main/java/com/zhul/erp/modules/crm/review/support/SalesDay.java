package com.zhul.erp.modules.crm.review.support;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.modules.crm.review.constants.ReviewConstants;
import com.zhul.erp.modules.crm.review.dto.ItemEvidence;
import com.zhul.erp.modules.crm.review.entity.DailyReviewDO;
import com.zhul.erp.modules.crm.review.entity.ReviewItemDO;
import com.zhul.erp.modules.crm.review.entity.ReviewMemberDO;
import com.zhul.erp.modules.crm.review.entity.ReviewSettingDO;
import com.zhul.erp.modules.crm.review.repository.DailyReviewMapper;
import com.zhul.erp.modules.crm.review.repository.ReviewItemMapper;
import com.zhul.erp.modules.crm.review.repository.ReviewMemberMapper;
import com.zhul.erp.modules.crm.review.repository.ReviewSettingMapper;
import com.zhul.erp.modules.system.service.ExchangeRateService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/** 「今天重点」对谁打开（openspec salesperson-day，design D1）：所有新规则都只用这里判断。只读表，不依赖其他业务服务 */
@Component
@RequiredArgsConstructor
public class SalesDay {

    private static final int RECENT_DAYS = 5;

    private final ReviewMemberMapper memberMapper;
    private final ReviewSettingMapper settingMapper;
    private final ExchangeRateService rates;
    private final DailyReviewMapper reviewMapper;
    private final ReviewItemMapper itemMapper;
    private final ReviewJson json;

    public boolean on(Long userId) {
        return since(userId) != null;
    }

    /** 打开的时间；没有打开时为 null */
    public LocalDateTime since(Long userId) {
        if (userId == null || userId <= 0) {
            return null;
        }
        ReviewMemberDO m = memberMapper.selectOne(new LambdaQueryWrapper<ReviewMemberDO>().eq(ReviewMemberDO::getUserId, userId)
                .eq(ReviewMemberDO::getFocusOn, 1).isNull(ReviewMemberDO::getDeletedAt).last("LIMIT 1"));
        return m == null ? null : m.getFocusSince();
    }

    /** 本公司打开的人 → 打开的时间 */
    public Map<Long, LocalDateTime> users() {
        return memberMapper.selectList(new LambdaQueryWrapper<ReviewMemberDO>().eq(ReviewMemberDO::getFocusOn, 1)
                        .isNull(ReviewMemberDO::getDeletedAt))
                .stream().collect(Collectors.toMap(ReviewMemberDO::getUserId, ReviewMemberDO::getFocusSince, (a, b) -> a));
    }

    /** 最近 5 个复盘日里没做的重点客户数（同一位只算一次） */
    public int undone(Long userId) {
        return (int) commitments(reviewMapper.selectList(ownReviews(userId)
                .orderByDesc(DailyReviewDO::getReviewDate).last("LIMIT " + RECENT_DAYS))).stream()
                .filter(c -> ReviewConstants.RESULT_UNDONE.equals(c.getResult()))
                .flatMap(c -> c.getCustomerIds().stream()).distinct().count();
    }

    /** 这段时间各份复盘的重点：做了几位、一共几位 */
    public Done done(Long userId, LocalDate from, LocalDate to) {
        List<ItemEvidence.Commitment> all = commitments(reviewMapper.selectList(ownReviews(userId)
                .between(DailyReviewDO::getReviewDate, from, to)));
        return new Done((int) all.stream().filter(c -> ReviewConstants.RESULT_DONE.equals(c.getResult())).count(), all.size());
    }

    public record Done(int done, int total) {
    }

    private LambdaQueryWrapper<DailyReviewDO> ownReviews(Long userId) {
        return new LambdaQueryWrapper<DailyReviewDO>().select(DailyReviewDO::getId)
                .eq(DailyReviewDO::getOwnerId, userId).isNull(DailyReviewDO::getDeletedAt);
    }

    private List<ItemEvidence.Commitment> commitments(List<DailyReviewDO> reviews) {
        if (reviews.isEmpty()) {
            return List.of();
        }
        return itemMapper.selectList(new LambdaQueryWrapper<ReviewItemDO>()
                        .in(ReviewItemDO::getReviewId, reviews.stream().map(DailyReviewDO::getId).toList())
                        .eq(ReviewItemDO::getStep, ReviewConstants.STEP_COMMITMENT).isNull(ReviewItemDO::getDeletedAt)).stream()
                .map(i -> json.evidence(i.getEvidence()).getCommitment()).toList();
    }

    /** 点评也给业务员看 */
    public boolean reviewToSales() {
        ReviewSettingDO s = setting();
        return s != null && Integer.valueOf(ReviewConstants.REVIEW_TO_SALES).equals(s.getChatReviewTo());
    }

    /** 达不到复盘报价金额门槛的报价单；折算不了美元的不算小额 */
    public boolean smallQuote(String currency, BigDecimal amount, BigDecimal amountCny) {
        BigDecimal usd = usd(currency, amount, amountCny);
        return usd != null && usd.compareTo(ReviewParams.of(setting()).quoteThreshold()) < 0;
    }

    private BigDecimal usd(String currency, BigDecimal amount, BigDecimal amountCny) {
        if (ReviewConstants.THRESHOLD_CURRENCY.equals(currency)) {
            return amount;
        }
        ExchangeRateService.Snapshot rate = rates.find(ReviewConstants.THRESHOLD_CURRENCY);
        // 与复盘同一规则：本位币 ÷ 系统美元汇率，HALF_UP 保留两位
        return rate == null || amountCny == null ? null : amountCny.divide(rate.rate(), 2, RoundingMode.HALF_UP);
    }

    private ReviewSettingDO setting() {
        List<ReviewSettingDO> rows = settingMapper.selectList(new LambdaQueryWrapper<ReviewSettingDO>()
                .isNull(ReviewSettingDO::getDeletedAt).last("LIMIT 1"));
        return rows.isEmpty() ? null : rows.get(0);
    }
}
