package com.zhul.erp.modules.lead.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.modules.aitask.constants.AiTaskStatus;
import com.zhul.erp.modules.aitask.entity.AiTaskDO;
import com.zhul.erp.modules.aitask.exception.AiNotConfiguredException;
import com.zhul.erp.modules.aitask.exception.AiUnavailableException;
import com.zhul.erp.modules.aitask.repository.AiTaskMapper;
import com.zhul.erp.modules.aitask.service.AiTaskService;
import com.zhul.erp.modules.lead.constants.LeadConstants;
import com.zhul.erp.modules.lead.dto.LeadVO;
import com.zhul.erp.modules.lead.entity.LeadDO;
import com.zhul.erp.modules.lead.entity.LeadMessageDO;
import com.zhul.erp.modules.lead.repository.LeadMessageMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 邮件译成中文（openspec lead-intake-rules「邮件译成中文」，design 决策 7）：询盘和回复在识别完就自动翻译（BUS-131），
 * 其他类型点了才翻译；译文存在邮件上，一封邮件只译一次，重新识别时清掉重译；翻译中再点不重复提交。能看这条线索的人都能翻译。
 */
@Slf4j
@Service
public class LeadTranslateService {

    private static final int BODY_MAX = 20_000;
    private static final int SUBJECT_MAX = 1000;

    private final LeadAccess access;
    private final LeadMessageMapper messageMapper;
    private final AiTaskMapper taskMapper;
    private final ObjectMapper objectMapper;
    /** 延迟取：AI 任务的结果分发器会收集本模块的处理器，直接注入会循环依赖 */
    private final AiTaskService aiTasks;

    public LeadTranslateService(LeadAccess access, LeadMessageMapper messageMapper, AiTaskMapper taskMapper,
                                ObjectMapper objectMapper, @Lazy AiTaskService aiTasks) {
        this.access = access;
        this.messageMapper = messageMapper;
        this.taskMapper = taskMapper;
        this.objectMapper = objectMapper;
        this.aiTasks = aiTasks;
    }

    /** 已有译文直接返回；翻译中返回翻译中；否则提交翻译。AI 没配置或不可用时提示原因 */
    @Transactional(rollbackFor = Exception.class)
    public LeadVO.Translation translate(Long leadId) {
        LeadDO lead = access.require(leadId, access.viewer());
        LeadMessageDO m = messageMapper.selectOne(new LambdaQueryWrapper<LeadMessageDO>()
                .eq(LeadMessageDO::getId, lead.getMessageId())
                .last("FOR UPDATE"));
        LeadVO.Translation now = of(m);
        if (now.status() == LeadVO.Translation.DONE || now.status() == LeadVO.Translation.TRANSLATING) {
            return now;
        }
        Long taskId = aiTasks.createAndSubmit(LeadConstants.SKILL_TRANSLATE, input(m), access.viewer().selfId()).getId();
        messageMapper.update(null, new LambdaUpdateWrapper<LeadMessageDO>()
                .eq(LeadMessageDO::getId, m.getId())
                .set(LeadMessageDO::getTranslateTaskId, taskId)
                .set(LeadMessageDO::getUpdateTime, LocalDateTime.now()));
        return new LeadVO.Translation(LeadVO.Translation.TRANSLATING, null, null, null);
    }

    /** 识别完自动翻译：中文邮件、已有译文或正在翻译的不提交；AI 没配置或不可用时不翻，留给用户点「看中文」 */
    public void auto(LeadMessageDO m) {
        LeadVO.Translation now = of(m);
        if (chinese(m.getBodyText()) || now.status() == LeadVO.Translation.DONE || now.status() == LeadVO.Translation.TRANSLATING) {
            return;
        }
        Long taskId;
        try {
            taskId = aiTasks.createAndSubmit(LeadConstants.SKILL_TRANSLATE, input(m), null).getId();
        } catch (AiNotConfiguredException | AiUnavailableException e) {
            log.warn("线索自动翻译没有可用的 AI，留给用户手动翻译，messageId={}", m.getId());
            return;
        }
        m.setTranslateTaskId(taskId);
        messageMapper.update(null, new LambdaUpdateWrapper<LeadMessageDO>()
                .eq(LeadMessageDO::getId, m.getId())
                .set(LeadMessageDO::getTranslateTaskId, taskId)
                .set(LeadMessageDO::getUpdateTime, LocalDateTime.now()));
    }

    /** 重新识别：清掉译文和翻译任务，识别完按类型重新翻译 */
    public void reset(LeadMessageDO m) {
        m.setSubjectZh("");
        m.setBodyZh(null);
        m.setTranslateTaskId(null);
        messageMapper.update(null, new LambdaUpdateWrapper<LeadMessageDO>()
                .eq(LeadMessageDO::getId, m.getId())
                .set(LeadMessageDO::getSubjectZh, "")
                .set(LeadMessageDO::getBodyZh, null)
                .set(LeadMessageDO::getTranslateTaskId, null)
                .set(LeadMessageDO::getUpdateTime, LocalDateTime.now()));
    }

    /** 汉字不少于英文字母就算中文邮件，不用翻译 */
    public static boolean chinese(String text) {
        if (text == null || text.isBlank()) {
            return true;
        }
        long han = text.codePoints().filter(c -> Character.UnicodeScript.of(c) == Character.UnicodeScript.HAN).count();
        long latin = text.codePoints().filter(c -> (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')).count();
        return han >= latin;
    }

    /** 这封邮件的翻译状态 */
    public LeadVO.Translation of(LeadMessageDO m) {
        if (m.getBodyZh() != null) {
            return new LeadVO.Translation(LeadVO.Translation.DONE, m.getSubjectZh(), m.getBodyZh(), null);
        }
        if (m.getTranslateTaskId() == null) {
            return new LeadVO.Translation(LeadVO.Translation.NONE, null, null, null);
        }
        AiTaskDO t = taskMapper.selectById(m.getTranslateTaskId());
        if (t != null && AiTaskStatus.OPEN.contains(t.getStatus())) {
            return new LeadVO.Translation(LeadVO.Translation.TRANSLATING, null, null, null);
        }
        String error = t == null || t.getErrorMessage() == null || t.getErrorMessage().isBlank() ? "AI 没有返回译文" : t.getErrorMessage();
        return new LeadVO.Translation(LeadVO.Translation.FAILED, null, null, error);
    }

    /** 回调：只认这封邮件最近一次翻译任务；失败时不写译文，原因留在任务上 */
    @Transactional(rollbackFor = Exception.class)
    public void onResult(Long taskId, String output) {
        LeadMessageDO m = messageMapper.selectOne(new LambdaQueryWrapper<LeadMessageDO>()
                .select(LeadMessageDO::getId)
                .eq(LeadMessageDO::getTranslateTaskId, taskId)
                .last("LIMIT 1"));
        if (m == null || output == null) {
            return;
        }
        try {
            JsonNode n = objectMapper.readTree(output);
            String subject = n.path("subject").asText("").strip();
            messageMapper.update(null, new LambdaUpdateWrapper<LeadMessageDO>()
                    .eq(LeadMessageDO::getId, m.getId())
                    .set(LeadMessageDO::getSubjectZh, subject.length() > SUBJECT_MAX ? subject.substring(0, SUBJECT_MAX) : subject)
                    .set(LeadMessageDO::getBodyZh, n.path("body").asText(""))
                    .set(LeadMessageDO::getUpdateTime, LocalDateTime.now()));
        } catch (JsonProcessingException e) {
            log.warn("线索译文不是 JSON，按翻译失败处理，taskId={}", taskId);
        }
    }

    private String input(LeadMessageDO m) {
        Map<String, Object> in = new LinkedHashMap<>();
        in.put("subject", m.getSubject());
        in.put("body", m.getBodyText().length() > BODY_MAX ? m.getBodyText().substring(0, BODY_MAX) : m.getBodyText());
        try {
            return objectMapper.writeValueAsString(in);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("线索翻译输入序列化失败", e);
        }
    }
}
