package com.zhul.erp.modules.crm.review.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.modules.crm.review.constants.ReviewConstants;
import com.zhul.erp.modules.crm.review.dto.DailyReviewVO;
import com.zhul.erp.modules.crm.review.dto.ItemEvidence;
import com.zhul.erp.modules.crm.review.entity.ChatReviewDO;
import com.zhul.erp.modules.crm.review.entity.DailyReviewDO;
import com.zhul.erp.modules.crm.review.entity.ReviewItemDO;
import com.zhul.erp.modules.crm.review.repository.ChatReviewMapper;
import com.zhul.erp.modules.crm.review.repository.DailyReviewMapper;
import com.zhul.erp.modules.crm.review.repository.ReviewItemMapper;
import com.zhul.erp.modules.crm.review.support.ReviewJson;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

/** 最该谈（spec crm/daily-review「最该谈」）：固定规则选出，最多 2 件；每次打开时计算，负责人判了「不对」的点评随即不计 */
@Component
@RequiredArgsConstructor
class ReviewTalks {

    private final DailyReviewMapper reviewMapper;
    private final ReviewItemMapper itemMapper;
    private final ChatReviewMapper chatReviewMapper;
    private final ReviewJson json;

    /** @param host 负责人看全部；业务员只看得到对他开放的点评（保存聊天时定下） */
    List<DailyReviewVO.Talk> of(DailyReviewDO r, List<ReviewItemDO> items, boolean host) {
        List<DailyReviewVO.Talk> out = new ArrayList<>();
        List<ItemEvidence.Commitment> undone = items.stream().filter(i -> i.getStep() == ReviewConstants.STEP_COMMITMENT)
                .map(i -> json.evidence(i.getEvidence()).getCommitment())
                .filter(c -> ReviewConstants.RESULT_UNDONE.equals(c.getResult())).toList();
        undone.stream().filter(c -> !c.isDaily() && c.getDayNo() >= 2)
                .sorted(Comparator.comparing(ItemEvidence.Commitment::getDayNo, Comparator.reverseOrder()))
                .forEach(c -> out.add(new DailyReviewVO.Talk("PLAN", "连续 " + c.getDayNo() + " 天没做：" + c.getContent(),
                        c.getCustomerIds(), List.of())));
        out.addAll(repeated(r, host));
        Set<Long> oral = undone.stream().filter(ItemEvidence.Commitment::isOral).flatMap(c -> c.getCustomerIds().stream())
                .collect(Collectors.toCollection(LinkedHashSet::new));
        if (!oral.isEmpty()) {
            out.add(new DailyReviewVO.Talk("ORAL", oral.size() + " 位重点客户只有口头记录", List.copyOf(oral), List.of()));
        }
        longestPi(items).ifPresent(out::add);
        return out.stream().limit(ReviewConstants.TALK_MAX).toList();
    }

    /** 同一检查项在最近 10 个复盘日里有 2 位及以上客户没做到 */
    private List<DailyReviewVO.Talk> repeated(DailyReviewDO r, boolean host) {
        List<DailyReviewDO> recent = reviewMapper.selectList(new LambdaQueryWrapper<DailyReviewDO>()
                .select(DailyReviewDO::getId, DailyReviewDO::getPeriodStart).eq(DailyReviewDO::getOwnerId, r.getOwnerId())
                .le(DailyReviewDO::getReviewDate, r.getReviewDate()).isNull(DailyReviewDO::getDeletedAt)
                .orderByDesc(DailyReviewDO::getReviewDate).last("LIMIT " + ReviewConstants.TALK_DAYS));
        Set<Long> wrong = itemMapper.selectList(new LambdaQueryWrapper<ReviewItemDO>()
                        .in(ReviewItemDO::getReviewId, recent.stream().map(DailyReviewDO::getId).toList())
                        .eq(ReviewItemDO::getReasonCode, ReviewConstants.REASON_CHAT_REVIEW)
                        .eq(ReviewItemDO::getDecision, ReviewConstants.DECISION_WRONG).isNull(ReviewItemDO::getDeletedAt)).stream()
                .map(i -> json.evidence(i.getEvidence()).getChat().getUploadId()).filter(Objects::nonNull)
                .collect(Collectors.toCollection(HashSet::new));
        List<ChatReviewDO> rows = chatReviewMapper.saved(r.getOwnerId(), recent.get(recent.size() - 1).getPeriodStart(), r.getChatUntil())
                .stream().filter(c -> (host || c.getVisible() == 1) && !wrong.contains(c.getUploadId())).toList();
        List<DailyReviewVO.Talk> out = new ArrayList<>();
        for (String key : ReviewConstants.CHECK_ORDER) {
            Set<Long> customers = new LinkedHashSet<>();
            List<DailyReviewVO.TalkQuote> quotes = new ArrayList<>();
            for (ChatReviewDO c : rows) {
                json.checks(c.getChecks()).stream().filter(k -> k.key().equals(key) && ReviewConstants.CHECK_NO.equals(k.result()))
                        .findFirst().ifPresent(k -> {
                            if (customers.add(c.getCustomerId())) {
                                quotes.add(new DailyReviewVO.TalkQuote(c.getCustomerId(), k.quotes()));
                            }
                        });
            }
            if (customers.size() >= ReviewConstants.TALK_CUSTOMERS) {
                out.add(new DailyReviewVO.Talk("CHECK", ReviewConstants.CHECKS.get(key) + "：" + customers.size() + " 位客户没做到",
                        List.copyOf(customers), quotes));
            }
        }
        out.sort(Comparator.comparing((DailyReviewVO.Talk t) -> t.customerIds().size(), Comparator.reverseOrder()));
        return out;
    }

    private Optional<DailyReviewVO.Talk> longestPi(List<ReviewItemDO> items) {
        record Idle(Long customer, String no, int days) {
        }
        return items.stream().filter(i -> i.getResolved() == 0 && i.getCustomerId() > 0)
                .flatMap(i -> json.evidence(i.getEvidence()).getDocs().stream()
                        .filter(d -> "PI".equals(d.getType()) && d.getIdleDays() != null && d.getIdleDays() > 0)
                        .map(d -> new Idle(i.getCustomerId(), d.getNo(), d.getIdleDays())))
                .max(Comparator.comparing(Idle::days))
                .map(x -> new DailyReviewVO.Talk("PI", "PI " + x.no() + " 已经 " + x.days() + " 天没跟进", List.of(x.customer()), List.of()));
    }
}
