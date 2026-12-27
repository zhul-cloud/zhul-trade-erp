package com.zhul.erp.modules.crm.review.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.modules.aitask.exception.AiNotConfiguredException;
import com.zhul.erp.modules.aitask.exception.AiUnavailableException;
import com.zhul.erp.modules.aitask.service.AiTaskService;
import com.zhul.erp.modules.crm.chat.constants.ChatConstants;
import com.zhul.erp.modules.crm.chat.entity.ChatMessageDO;
import com.zhul.erp.modules.crm.chat.entity.ChatUploadDO;
import com.zhul.erp.modules.crm.chat.repository.ChatMessageMapper;
import com.zhul.erp.modules.crm.chat.repository.ChatUploadMapper;
import com.zhul.erp.modules.crm.review.constants.ReviewConstants;
import com.zhul.erp.modules.crm.review.dto.ItemEvidence;
import com.zhul.erp.modules.crm.review.dto.ReviewStats;
import com.zhul.erp.modules.crm.review.entity.DailyReviewDO;
import com.zhul.erp.modules.crm.review.entity.ReviewItemDO;
import com.zhul.erp.modules.crm.review.entity.ReviewPlanDO;
import com.zhul.erp.modules.crm.review.repository.DailyReviewMapper;
import com.zhul.erp.modules.crm.review.repository.ReviewItemMapper;
import com.zhul.erp.modules.crm.review.repository.ReviewPlanMapper;
import com.zhul.erp.modules.crm.review.support.ChatQuotes;
import com.zhul.erp.modules.crm.review.support.ReviewJson;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * 复盘的 AI 部分（design D3）：每份提交一次，只写一句话结论、聊天点评和草稿文字，条目和数字不归它管。
 * 结果逐项核对：原文引用找不到的点评丢弃，草稿只认输入里的条目，结论提到没给过的客户就不用。
 */
@Slf4j
@Service
public class ReviewAiService {

    /** AI 用编号指客户，由系统换成名字；编号对不上就能发现它写了没给过的客户 */
    private static final Pattern REF = Pattern.compile("\\{C(\\d+)}");
    private static final int CONCLUSION_MAX = 200;
    private static final int ADVICE_MAX = 500;

    private final AiTaskService aiTasks;
    private final DailyReviewMapper reviewMapper;
    private final ReviewItemMapper itemMapper;
    private final ReviewPlanMapper planMapper;
    private final ChatUploadMapper uploadMapper;
    private final ChatMessageMapper messageMapper;
    private final ReviewGenerator generator;
    private final ReviewContentBuilder builder;
    private final ReviewJson json;
    private final ObjectMapper objectMapper;

    public ReviewAiService(@Lazy AiTaskService aiTasks, DailyReviewMapper reviewMapper, ReviewItemMapper itemMapper,
                           ReviewPlanMapper planMapper, ChatUploadMapper uploadMapper, ChatMessageMapper messageMapper,
                           ReviewGenerator generator, ReviewContentBuilder builder, ReviewJson json, ObjectMapper objectMapper) {
        this.aiTasks = aiTasks;
        this.reviewMapper = reviewMapper;
        this.itemMapper = itemMapper;
        this.planMapper = planMapper;
        this.uploadMapper = uploadMapper;
        this.messageMapper = messageMapper;
        this.generator = generator;
        this.builder = builder;
        this.json = json;
        this.objectMapper = objectMapper;
    }

    /** 复盘保存后提交；没配置、不可用或提交失败时标为没有完成，页面可以重试 */
    public void submit(Long reviewId) {
        Long taskId = 0L;
        int status = ReviewConstants.AI_RUNNING;
        try {
            taskId = aiTasks.createAndSubmit(ReviewConstants.SKILL, input(reviewMapper.selectById(reviewId)), null).getId();
        } catch (AiNotConfiguredException | AiUnavailableException e) {
            log.warn("复盘没有可用的 AI，按规则文字显示，reviewId={}：{}", reviewId, e.getMessage());
            status = ReviewConstants.AI_FAILED;
        } catch (RuntimeException e) {
            log.error("复盘提交 AI 失败，reviewId={}", reviewId, e);
            status = ReviewConstants.AI_FAILED;
        }
        reviewMapper.update(null, new LambdaUpdateWrapper<DailyReviewDO>().eq(DailyReviewDO::getId, reviewId)
                .set(DailyReviewDO::getAiTaskId, taskId)
                .set(DailyReviewDO::getAiStatus, status)
                .set(DailyReviewDO::getUpdateTime, LocalDateTime.now()));
    }

    // ---------------------------------------------------------------- 输入

    private String input(DailyReviewDO r) {
        ReviewStats stats = json.stats(r.getStats());
        List<ReviewItemDO> items = generator.items(r.getId()).stream().filter(i -> i.getResolved() == 0).toList();
        Map<Long, List<ChatMessageDO>> chats = messages(r, stats);
        Set<Long> ids = customers(items);
        ids.addAll(chats.keySet());
        Map<Long, String> names = builder.names(ids);

        Map<String, Object> in = new LinkedHashMap<>();
        in.put("stats", Map.of("newOrders", stats.getResults().getOrders().getCount(),
                "receipts", stats.getResults().getReceipts().getCount(), "newPis", stats.getResults().getPis().getCount(),
                "newOpportunities", stats.getNewcomers().getRegistered(), "newInquiries", stats.getNewcomers().getInquiries()));
        in.put("ruleConclusion", r.getRuleConclusion());
        List<Map<String, Object>> list = new ArrayList<>();
        for (ReviewItemDO i : items) {
            if (ReviewConstants.REASON_CHAT_REVIEW.equals(i.getReasonCode())) {
                continue;
            }
            ItemEvidence e = json.evidence(i.getEvidence());
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("itemId", i.getId());
            m.put("customers", generator.customersOf(i).stream().map(c -> ref(c, names)).toList());
            m.put("problem", e.getCommitment() != null
                    ? "上次的计划「" + e.getCommitment().getContent() + "」：" + resultText(e.getCommitment().getResult()) : e.getText());
            m.put("docs", e.getDocs());
            m.put("blocker", e.getBlocker());
            m.put("stage", e.getStageName());
            m.put("lastFollowup", e.getLastFollowup());
            m.put("suggestion", i.getSuggestText());
            list.add(m);
        }
        in.put("items", list);
        in.put("drafts", drafts(r.getId()).stream().map(p -> Map.of("itemId", p.getItemId(),
                "type", ReviewConstants.TYPE_NAMES.get(p.getType()), "text", p.getContent())).toList());
        int limit = chats.isEmpty() ? 0 : Math.min(ReviewConstants.CHAT_CHARS, ReviewConstants.CHAT_TOTAL_CHARS / chats.size());
        in.put("chats", chats.entrySet().stream().map(e -> Map.of("customer", ref(e.getKey(), names),
                "messages", ChatQuotes.recent(e.getValue(), limit))).toList());
        try {
            return objectMapper.writeValueAsString(in);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("复盘 AI 输入转 JSON 失败", e);
        }
    }

    private Set<Long> customers(Collection<ReviewItemDO> items) {
        return items.stream().flatMap(i -> generator.customersOf(i).stream()).collect(Collectors.toCollection(HashSet::new));
    }

    private static Map<String, String> ref(Long id, Map<Long, String> names) {
        return Map.of("ref", "{C" + id + "}", "name", names.getOrDefault(id, ""));
    }

    private static String resultText(String result) {
        return ReviewConstants.RESULT_DONE.equals(result) ? "做了" : ReviewConstants.RESULT_UNDONE.equals(result) ? "没做" : "待确认";
    }

    /** 这次新保存的消息，按客户、时间排列 */
    private Map<Long, List<ChatMessageDO>> messages(DailyReviewDO r, ReviewStats stats) {
        List<Long> customers = stats.getChats().getCustomerIds();
        // 打开「今天重点」的人用聊完时的点评，这里不再看聊天
        if (customers.isEmpty() || stats.isFocus()) {
            return Map.of();
        }
        List<Long> uploads = uploadMapper.selectList(new LambdaQueryWrapper<ChatUploadDO>().select(ChatUploadDO::getId)
                        .in(ChatUploadDO::getCustomerId, customers).eq(ChatUploadDO::getStatus, ChatConstants.STATUS_SAVED)
                        .gt(ChatUploadDO::getSavedAt, generator.chatFrom(r)).le(ChatUploadDO::getSavedAt, r.getChatUntil())
                        .isNull(ChatUploadDO::getDeletedAt)).stream().map(ChatUploadDO::getId).toList();
        return uploads.isEmpty() ? Map.of() : messageMapper.selectList(new LambdaQueryWrapper<ChatMessageDO>()
                        .in(ChatMessageDO::getUploadId, uploads).isNull(ChatMessageDO::getDeletedAt)
                        .orderByAsc(ChatMessageDO::getChatDate).orderByAsc(ChatMessageDO::getSortTime).orderByAsc(ChatMessageDO::getSeq))
                .stream().collect(Collectors.groupingBy(ChatMessageDO::getCustomerId, LinkedHashMap::new, Collectors.toList()));
    }

    private List<ReviewPlanDO> drafts(Long reviewId) {
        return planMapper.selectList(new LambdaQueryWrapper<ReviewPlanDO>().eq(ReviewPlanDO::getReviewId, reviewId)
                .eq(ReviewPlanDO::getStatus, ReviewConstants.PLAN_DRAFT).eq(ReviewPlanDO::getEdited, 0)
                .gt(ReviewPlanDO::getItemId, 0).isNull(ReviewPlanDO::getDeletedAt));
    }

    // ---------------------------------------------------------------- 结果

    @JsonIgnoreProperties(ignoreUnknown = true)
    record Output(String conclusion, List<OutChat> chats, List<OutDraft> drafts) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record OutChat(String customer, List<ChatQuotes.OutCheck> checks, String advice, String reply) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record OutDraft(Long itemId, String text) {
    }

    /** 回调：只认最近一次任务；output 为 null 表示失败或超时 */
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public void onResult(Long taskId, String output) {
        DailyReviewDO found = reviewMapper.selectOne(new LambdaQueryWrapper<DailyReviewDO>().select(DailyReviewDO::getId)
                .eq(DailyReviewDO::getAiTaskId, taskId).last("LIMIT 1"));
        if (found == null) {
            return;
        }
        reviewMapper.lockById(found.getId());
        DailyReviewDO r = reviewMapper.selectById(found.getId());
        if (!Objects.equals(r.getAiTaskId(), taskId)) {
            return;
        }
        Output out = parse(output);
        if (out == null) {
            r.setAiStatus(ReviewConstants.AI_FAILED);
            reviewMapper.updateById(r);
            return;
        }
        ReviewStats stats = json.stats(r.getStats());
        List<ReviewItemDO> items = generator.items(r.getId());
        Map<Long, List<ChatMessageDO>> chats = messages(r, stats);
        Set<Long> known = customers(items);
        known.addAll(chats.keySet());
        Map<Long, String> names = builder.names(known);
        r.setConclusion(Objects.requireNonNullElse(named(out.conclusion(), names, CONCLUSION_MAX), ""));
        r.setAiStatus(ReviewConstants.AI_DONE);
        reviewMapper.updateById(r);
        if (!stats.isFocus()) {
            generator.saveChats(r, items, reviews(out, chats));
        }
        if (r.getStatus() == ReviewConstants.STATUS_PENDING) {
            saveDrafts(r, out, names);
        }
    }

    private Output parse(String output) {
        if (output == null) {
            return null;
        }
        try {
            return objectMapper.readValue(output, Output.class);
        } catch (JsonProcessingException e) {
            log.warn("复盘 AI 结果格式不对：{}", e.getOriginalMessage());
            return null;
        }
    }

    /** 把客户编号换成名字；为空、太长或提到没给过的客户时返回 null */
    static String named(String text, Map<Long, String> names, int max) {
        if (text == null || text.isBlank()) {
            return null;
        }
        Matcher m = REF.matcher(text.trim());
        StringBuilder sb = new StringBuilder();
        while (m.find()) {
            String name = names.get(Long.valueOf(m.group(1)));
            if (name == null) {
                return null;
            }
            m.appendReplacement(sb, Matcher.quoteReplacement(name));
        }
        String s = m.appendTail(sb).toString();
        return s.length() > max ? null : s;
    }

    /** 原文对得上的点评，先选有问题的，再选做得好的，最多 2 位 */
    private static List<ReviewGenerator.Reviewed> reviews(Output out, Map<Long, List<ChatMessageDO>> chats) {
        List<ReviewGenerator.Reviewed> all = new ArrayList<>();
        Set<Long> seen = new HashSet<>();
        for (OutChat c : Objects.requireNonNullElse(out.chats(), List.<OutChat>of())) {
            Matcher m = REF.matcher(Objects.requireNonNullElse(c.customer(), ""));
            Long id = m.matches() ? Long.valueOf(m.group(1)) : null;
            if (id == null || !chats.containsKey(id) || !seen.add(id)) {
                continue;
            }
            List<ItemEvidence.Check> checks = ChatQuotes.checks(c.checks(), chats.get(id));
            if (checks.isEmpty()) {
                continue;
            }
            ItemEvidence.Chat chat = new ItemEvidence.Chat();
            chat.setChecks(checks);
            chat.setAdvice(cut(c.advice()));
            chat.setReply(cut(c.reply()));
            all.add(new ReviewGenerator.Reviewed(id, chat, checks.stream().anyMatch(x -> ReviewConstants.CHECK_NO.equals(x.result()))));
        }
        return all.stream().sorted(Comparator.comparing((ReviewGenerator.Reviewed x) -> x.problem() ? 0 : 1))
                .limit(ReviewConstants.CHAT_REVIEW_MAX).toList();
    }

    private static String cut(String s) {
        return s == null || s.isBlank() ? null : s.length() > ADVICE_MAX ? s.substring(0, ADVICE_MAX) + "…" : s.trim();
    }

    /** 只替换没有人工改过的草稿 */
    private void saveDrafts(DailyReviewDO r, Output out, Map<Long, String> names) {
        Map<Long, ReviewPlanDO> byItem = drafts(r.getId()).stream()
                .collect(Collectors.toMap(ReviewPlanDO::getItemId, Function.identity(), (a, b) -> a));
        for (OutDraft d : Objects.requireNonNullElse(out.drafts(), List.<OutDraft>of())) {
            ReviewPlanDO p = byItem.get(d.itemId());
            String text = named(d.text(), names, ReviewConstants.PLAN_TEXT_MAX);
            if (p != null && text != null) {
                p.setContent(text);
                planMapper.updateById(p);
            }
        }
    }
}
