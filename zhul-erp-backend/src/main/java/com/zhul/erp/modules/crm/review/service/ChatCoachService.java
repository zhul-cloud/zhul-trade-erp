package com.zhul.erp.modules.crm.review.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.aitask.service.AiTaskService;
import com.zhul.erp.modules.crm.chat.constants.ChatConstants;
import com.zhul.erp.modules.crm.chat.entity.ChatMessageDO;
import com.zhul.erp.modules.crm.chat.entity.ChatUploadDO;
import com.zhul.erp.modules.crm.chat.repository.ChatMessageMapper;
import com.zhul.erp.modules.crm.chat.repository.ChatUploadMapper;
import com.zhul.erp.modules.crm.chat.service.ChatRecordService;
import com.zhul.erp.modules.crm.followup.dto.ExtractRequest;
import com.zhul.erp.modules.crm.followup.entity.CustomerFollowupDO;
import com.zhul.erp.modules.crm.followup.repository.CustomerFollowupMapper;
import com.zhul.erp.modules.crm.followup.service.FollowupAiService;
import com.zhul.erp.modules.crm.followup.support.FollowupEvidence;
import com.zhul.erp.modules.crm.review.constants.ReviewConstants;
import com.zhul.erp.modules.crm.review.dto.ChatCoachVO;
import com.zhul.erp.modules.crm.review.dto.CoachPoint;
import com.zhul.erp.modules.crm.review.dto.ItemEvidence;
import com.zhul.erp.modules.crm.review.entity.ChatReviewDO;
import com.zhul.erp.modules.crm.review.entity.ReviewItemDO;
import com.zhul.erp.modules.crm.review.entity.ReviewPlanDO;
import com.zhul.erp.modules.crm.review.repository.ChatReviewMapper;
import com.zhul.erp.modules.crm.review.repository.ReviewItemMapper;
import com.zhul.erp.modules.crm.review.repository.ReviewPlanMapper;
import com.zhul.erp.modules.crm.review.support.ChatQuotes;
import com.zhul.erp.modules.crm.review.support.ReviewJson;
import com.zhul.erp.modules.crm.review.support.SalesDay;
import com.zhul.erp.modules.inquiry.support.CurrentUserResolver;
import com.zhul.erp.modules.masterdata.repository.CustomerMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * 聊完马上点评（spec crm/sales-day，design D5）：保存聊天的事务提交后，同时提交点评和跟进整理两个 AI 任务，互不影响。
 * 点评逐项核对原话；日志不记聊天内容。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ChatCoachService {

    private static final int TEXT_MAX = 500;
    private static final int REPLY_MAX = 3000;

    private final ChatReviewMapper mapper;
    private final ChatUploadMapper uploadMapper;
    private final ChatMessageMapper messageMapper;
    private final CustomerFollowupMapper recordMapper;
    private final ReviewItemMapper itemMapper;
    private final ReviewPlanMapper planMapper;
    private final CustomerMapper customerMapper;
    private final AiTaskService aiTasks;
    private final FollowupAiService followupAi;
    private final SalesDay salesDay;
    private final CurrentUserResolver currentUser;
    private final ReviewJson json;
    private final ObjectMapper objectMapper;

    // ---------------------------------------------------------------- 提交

    /** 打开「今天重点」的人保存聊天后调用；没打开时返回 false，页面照旧弹出记跟进。重复保存不重复提交 */
    public boolean start(Long uploadId, String transcript) {
        ChatUploadDO u = uploadMapper.selectById(uploadId);
        if (u == null || !salesDay.on(u.getUploaderId())) {
            return false;
        }
        if (find(uploadId) != null) {
            return true;
        }
        ChatReviewDO c = new ChatReviewDO();
        c.setTenantId(TenantContext.getTenantId());
        c.setUploadId(uploadId);
        c.setCustomerId(u.getCustomerId());
        c.setUploaderId(u.getUploaderId());
        c.setStatus(ReviewConstants.AI_RUNNING);
        c.setVisible(salesDay.reviewToSales() ? 1 : 0);
        try {
            mapper.insert(c);
        } catch (DuplicateKeyException e) {
            log.info("点评已由另一次保存提交，uploadId={}", uploadId);
            return true;
        }
        submitCoach(c);
        submitExtract(c, transcript);
        return true;
    }

    /** 重试没有完成的部分 */
    public void retry(Long uploadId) {
        ChatReviewDO c = own(uploadId);
        if (c.getStatus() == ReviewConstants.AI_FAILED) {
            submitCoach(c);
        }
        if (c.getExtractTaskId() == 0) {
            submitExtract(c, ChatRecordService.transcript(messages(uploadId)));
        }
    }

    private void submitCoach(ChatReviewDO c) {
        Long task = 0L;
        int status = ReviewConstants.AI_RUNNING;
        try {
            task = aiTasks.createAndSubmit(ReviewConstants.SKILL_COACH, input(c), c.getUploaderId()).getId();
        } catch (RuntimeException e) {
            // 聊天已保存并算凭据，点评失败只影响这一页
            log.warn("聊天点评没有提交成功，uploadId={}：{}", c.getUploadId(), e.getMessage());
            status = ReviewConstants.AI_FAILED;
        }
        mapper.update(null, new LambdaUpdateWrapper<ChatReviewDO>().eq(ChatReviewDO::getId, c.getId())
                .set(ChatReviewDO::getAiTaskId, task).set(ChatReviewDO::getStatus, status)
                .set(ChatReviewDO::getUpdateTime, LocalDateTime.now()));
    }

    private void submitExtract(ChatReviewDO c, String transcript) {
        if (transcript == null || transcript.isBlank()) {
            return;
        }
        try {
            ExtractRequest req = new ExtractRequest();
            req.setCustomerId(c.getCustomerId());
            req.setRawContent(transcript);
            Long task = followupAi.extract(req).getTaskId();
            mapper.update(null, new LambdaUpdateWrapper<ChatReviewDO>().eq(ChatReviewDO::getId, c.getId())
                    .set(ChatReviewDO::getExtractTaskId, task).set(ChatReviewDO::getUpdateTime, LocalDateTime.now()));
        } catch (RuntimeException e) {
            log.warn("跟进整理没有提交成功，uploadId={}：{}", c.getUploadId(), e.getMessage());
        }
    }

    private String input(ChatReviewDO c) {
        List<ChatMessageDO> messages = messages(c.getUploadId());
        Map<String, Object> in = followupAi.replyContext(c.getCustomerId());
        in.put("onlyCustomer", messages.stream().noneMatch(ChatCoachService::mine));
        in.put("messages", ChatQuotes.recent(messages, ReviewConstants.CHAT_CHARS));
        try {
            return objectMapper.writeValueAsString(in);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("聊天点评输入转 JSON 失败", e);
        }
    }

    // ---------------------------------------------------------------- 结果

    @JsonIgnoreProperties(ignoreUnknown = true)
    record Output(List<ChatQuotes.OutCheck> checks, OutPoint good, OutPoint fix, String reply, String replyCn) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record OutPoint(String key, String text, String better) {
    }

    /** 回调：只认最近一次任务；output 为 null 表示失败或超时 */
    @Transactional(rollbackFor = Exception.class)
    public void onResult(Long taskId, String output) {
        ChatReviewDO c = mapper.selectOne(new LambdaQueryWrapper<ChatReviewDO>().eq(ChatReviewDO::getAiTaskId, taskId)
                .isNull(ChatReviewDO::getDeletedAt).last("LIMIT 1 FOR UPDATE"));
        if (c == null) {
            return;
        }
        Output out = parse(output);
        if (out == null || out.reply() == null || out.reply().isBlank()) {
            c.setStatus(ReviewConstants.AI_FAILED);
            mapper.updateById(c);
            return;
        }
        List<ChatMessageDO> messages = messages(c.getUploadId());
        // 没有我方消息就没有可以点评的
        List<ItemEvidence.Check> checks = messages.stream().anyMatch(ChatCoachService::mine)
                ? ChatQuotes.checks(out.checks(), messages) : List.of();
        c.setChecks(json.write(checks));
        CoachPoint good = point(out.good(), checks, ReviewConstants.CHECK_YES);
        CoachPoint fix = point(out.fix(), checks, ReviewConstants.CHECK_NO);
        c.setGood(good == null ? null : json.write(good));
        c.setFix(fix == null ? null : json.write(fix));
        c.setReply(cut(out.reply(), REPLY_MAX));
        c.setReplyCn(cut(out.replyCn(), REPLY_MAX));
        c.setStatus(ReviewConstants.AI_DONE);
        mapper.updateById(c);
    }

    private Output parse(String output) {
        if (output == null) {
            return null;
        }
        try {
            return objectMapper.readValue(output, Output.class);
        } catch (JsonProcessingException e) {
            log.warn("聊天点评结果格式不对：{}", e.getOriginalMessage());
            return null;
        }
    }

    /** 说明要对应一项核对过原话的检查，结果也要一致，否则不显示 */
    private static CoachPoint point(OutPoint p, List<ItemEvidence.Check> checks, String result) {
        if (p == null || p.text() == null || p.text().isBlank()) {
            return null;
        }
        return checks.stream().filter(k -> k.key().equals(p.key()) && k.result().equals(result)).findFirst()
                .map(k -> new CoachPoint(k.key(), k.name(), cut(p.text(), TEXT_MAX),
                        ReviewConstants.CHECK_NO.equals(result) ? cut(p.better(), TEXT_MAX) : null, k.quotes())).orElse(null);
    }

    private static String cut(String s, int max) {
        return s == null || s.isBlank() ? null : s.length() > max ? s.substring(0, max) + "…" : s.trim();
    }

    // ---------------------------------------------------------------- 业务员查看、提出不对

    public ChatCoachVO get(Long uploadId) {
        ChatReviewDO c = own(uploadId);
        ChatUploadDO u = uploadMapper.selectById(uploadId);
        List<ChatMessageDO> messages = messages(uploadId);
        ChatCoachVO vo = new ChatCoachVO();
        vo.setUploadId(uploadId);
        vo.setCustomerId(c.getCustomerId());
        vo.setCustomerName(customerMapper.selectById(c.getCustomerId()).getName());
        vo.setChannel(u.getChannel());
        vo.setSavedCount(u.getMessageCount());
        vo.setLastMineDate(messages.stream().filter(ChatCoachService::mine).map(ChatMessageDO::getChatDate)
                .max(LocalDate::compareTo).orElse(null));
        vo.setStatus(c.getStatus());
        vo.setReply(c.getReply());
        vo.setReplyCn(c.getReplyCn());
        vo.setExtractTaskId(c.getExtractTaskId());
        vo.setConfirmed(recordMapper.selectCount(new LambdaQueryWrapper<CustomerFollowupDO>()
                .eq(CustomerFollowupDO::getChatUploadId, uploadId).isNull(CustomerFollowupDO::getDeletedAt)) > 0);
        vo.setTranscript(ChatRecordService.transcript(messages));
        vo.setVisible(c.getVisible() == 1);
        if (vo.isVisible()) {
            vo.setGood(json.point(c.getGood()));
            vo.setFix(json.point(c.getFix()));
            vo.setObjection(c.getObjection());
            vo.setVerdict(verdict(c));
        }
        return vo;
    }

    /** 负责人在复盘里的判断，完成复盘后业务员才看得到 */
    private String verdict(ChatReviewDO c) {
        return itemMapper.selectList(new LambdaQueryWrapper<ReviewItemDO>().eq(ReviewItemDO::getCustomerId, c.getCustomerId())
                        .eq(ReviewItemDO::getReasonCode, ReviewConstants.REASON_CHAT_REVIEW).ne(ReviewItemDO::getDecision, "")
                        .ge(ReviewItemDO::getCreateTime, c.getCreateTime()).isNull(ReviewItemDO::getDeletedAt)).stream()
                .filter(i -> c.getUploadId().equals(json.evidence(i.getEvidence()).getChat().getUploadId()))
                .map(ReviewItemDO::getDecision).findFirst().orElse(null);
    }

    /** 「说得不对」；空字符串为撤回 */
    public void object(Long uploadId, String note) {
        ChatReviewDO c = own(uploadId);
        if (c.getVisible() != 1 || (c.getGood() == null && c.getFix() == null)) {
            throw new BizException("没有可以提出意见的点评");
        }
        String text = note == null ? "" : note.trim();
        mapper.update(null, new LambdaUpdateWrapper<ChatReviewDO>().eq(ChatReviewDO::getId, c.getId())
                .set(ChatReviewDO::getObjection, text).set(ChatReviewDO::getObjectionAt, text.isEmpty() ? null : LocalDateTime.now())
                .set(ChatReviewDO::getUpdateTime, LocalDateTime.now()));
    }

    /** 撤销上传：点评一起去掉，用它算做了的安排改回进行中；与撤销在同一事务 */
    public void drop(Long uploadId) {
        LocalDateTime now = LocalDateTime.now();
        mapper.update(null, new LambdaUpdateWrapper<ChatReviewDO>().eq(ChatReviewDO::getUploadId, uploadId)
                .isNull(ChatReviewDO::getDeletedAt).set(ChatReviewDO::getDeletedAt, now).set(ChatReviewDO::getUpdateTime, now));
        planMapper.update(null, new LambdaUpdateWrapper<ReviewPlanDO>().eq(ReviewPlanDO::getEvidenceType, FollowupEvidence.CHAT)
                .eq(ReviewPlanDO::getEvidenceId, uploadId).eq(ReviewPlanDO::getStatus, ReviewConstants.PLAN_DONE)
                .eq(ReviewPlanDO::getJudgedBy, ReviewConstants.JUDGED_SYSTEM)
                .set(ReviewPlanDO::getStatus, ReviewConstants.PLAN_ACTIVE).set(ReviewPlanDO::getJudgedBy, 0)
                .set(ReviewPlanDO::getBasis, "").set(ReviewPlanDO::getEvidenceType, FollowupEvidence.NONE)
                .set(ReviewPlanDO::getEvidenceId, 0L).set(ReviewPlanDO::getDoneAt, null).set(ReviewPlanDO::getUpdateTime, now));
    }

    // ---------------------------------------------------------------- 工具

    private ChatReviewDO find(Long uploadId) {
        return mapper.selectOne(new LambdaQueryWrapper<ChatReviewDO>().eq(ChatReviewDO::getUploadId, uploadId)
                .isNull(ChatReviewDO::getDeletedAt).last("LIMIT 1"));
    }

    private ChatReviewDO own(Long uploadId) {
        ChatReviewDO c = find(uploadId);
        if (c == null || !Objects.equals(c.getUploaderId(), currentUser.resolve())) {
            throw new BizException("这次点评不存在");
        }
        return c;
    }

    private List<ChatMessageDO> messages(Long uploadId) {
        return messageMapper.selectList(new LambdaQueryWrapper<ChatMessageDO>().eq(ChatMessageDO::getUploadId, uploadId)
                .isNull(ChatMessageDO::getDeletedAt).orderByAsc(ChatMessageDO::getChatDate).orderByAsc(ChatMessageDO::getSortTime)
                .orderByAsc(ChatMessageDO::getSeq));
    }

    private static boolean mine(ChatMessageDO m) {
        return m.getDirection() == ChatConstants.MINE;
    }
}
