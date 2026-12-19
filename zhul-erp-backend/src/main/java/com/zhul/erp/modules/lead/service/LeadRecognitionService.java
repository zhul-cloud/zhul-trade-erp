package com.zhul.erp.modules.lead.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.modules.aitask.exception.AiNotConfiguredException;
import com.zhul.erp.modules.aitask.exception.AiUnavailableException;
import com.zhul.erp.common.constants.DictTypes;
import com.zhul.erp.modules.aitask.service.AiTaskService;
import com.zhul.erp.modules.lead.constants.LeadAutoClass;
import com.zhul.erp.modules.lead.constants.LeadConstants;
import com.zhul.erp.modules.lead.entity.LeadDO;
import com.zhul.erp.modules.lead.entity.LeadMessageDO;
import com.zhul.erp.modules.lead.entity.LeadReceiveRuleDO;
import com.zhul.erp.modules.lead.repository.LeadMapper;
import com.zhul.erp.modules.lead.repository.LeadMessageMapper;
import com.zhul.erp.modules.lead.support.ChannelRules;
import com.zhul.erp.modules.lead.support.ExtractedFacts;
import com.zhul.erp.modules.lead.support.LeadFacts;
import com.zhul.erp.modules.lead.support.LeadRules;
import com.zhul.erp.modules.lead.support.MatchResult;
import com.zhul.erp.modules.masterdata.entity.CustomerDO;
import com.zhul.erp.modules.masterdata.repository.CustomerMapper;
import com.zhul.erp.modules.product.support.CountryCatalog;
import com.zhul.erp.modules.system.entity.UserBasicDO;
import com.zhul.erp.modules.system.repository.UserBasicMapper;
import com.zhul.erp.modules.system.service.DictItemService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * 识别流程（design 决策 4）：规则定渠道 → AI 提取 → 核对原文 → 匹配客户 → 给出建议动作与负责人。
 * AI 没配置、失败或超时时线索照样进入「待处理」并标「未识别」，不设死胡同。
 */
@Slf4j
@Service
public class LeadRecognitionService {

    private static final int BODY_MAX = 20_000;

    private final LeadMapper leadMapper;
    private final LeadMessageMapper messageMapper;
    private final LeadMatcher matcher;
    private final LeadNotices notices;
    private final CustomerMapper customerMapper;
    private final UserBasicMapper userMapper;
    private final CountryCatalog countries;
    private final ObjectMapper objectMapper;
    private final DictItemService dictItems;
    private final LeadReceiveRuleService rules;
    private final LeadTranslateService translator;
    private final LeadAutoSettings auto;
    private final ApplicationEventPublisher events;
    /** 延迟取：AI 任务的结果分发器会收集本模块的处理器，直接注入会循环依赖 */
    private final AiTaskService aiTasks;

    public LeadRecognitionService(LeadMapper leadMapper, LeadMessageMapper messageMapper, LeadMatcher matcher,
                                  LeadNotices notices, CustomerMapper customerMapper, UserBasicMapper userMapper,
                                  CountryCatalog countries, ObjectMapper objectMapper, DictItemService dictItems,
                                  LeadReceiveRuleService rules, LeadTranslateService translator, LeadAutoSettings auto,
                                  ApplicationEventPublisher events, @Lazy AiTaskService aiTasks) {
        this.leadMapper = leadMapper;
        this.messageMapper = messageMapper;
        this.matcher = matcher;
        this.notices = notices;
        this.customerMapper = customerMapper;
        this.userMapper = userMapper;
        this.countries = countries;
        this.objectMapper = objectMapper;
        this.dictItems = dictItems;
        this.rules = rules;
        this.translator = translator;
        this.auto = auto;
        this.events = events;
        this.aiTasks = aiTasks;
    }

    /** 发起识别：线索须为「识别中」。与写入线索在同一事务，提交后才真正发给 AI */
    @Transactional(rollbackFor = Exception.class)
    public void start(LeadDO lead, LeadMessageDO message) {
        lead.setChannel(ChannelRules.platformOf(message.getSenderAddress(), message.getSenderVerified() == 1));
        Long taskId;
        try {
            taskId = aiTasks.createAndSubmit(LeadConstants.SKILL_EXTRACT, input(lead, message), null).getId();
        } catch (AiNotConfiguredException | AiUnavailableException e) {
            log.warn("线索识别没有可用的 AI，转人工处理，leadId={}", lead.getId());
            lead.setAiTaskId(null);
            finish(lead, message, null);
            return;
        }
        lead.setAiTaskId(taskId);
        leadMapper.update(null, new LambdaUpdateWrapper<LeadDO>()
                .eq(LeadDO::getId, lead.getId())
                .set(LeadDO::getChannel, lead.getChannel())
                .set(LeadDO::getAiTaskId, taskId)
                .set(LeadDO::getUpdateTime, LocalDateTime.now()));
    }

    /** AI 结果回来：只认这条线索最近一次任务，重复或过期的回调忽略。output 为 null 表示失败或超时 */
    @Transactional(rollbackFor = Exception.class)
    public void onResult(Long taskId, String output) {
        LeadDO lead = leadMapper.selectOne(new LambdaQueryWrapper<LeadDO>()
                .eq(LeadDO::getAiTaskId, taskId)
                .eq(LeadDO::getStatus, LeadConstants.STATUS_RECOGNIZING)
                .isNull(LeadDO::getDeletedAt)
                .last("LIMIT 1 FOR UPDATE"));
        if (lead == null) {
            return;
        }
        finish(lead, messageMapper.selectById(lead.getMessageId()), parse(output));
    }

    private JsonNode parse(String output) {
        if (output == null) {
            return null;
        }
        try {
            JsonNode n = objectMapper.readTree(output);
            return ExtractedFacts.typeOf(n) == LeadConstants.TYPE_UNKNOWN ? null : n;
        } catch (JsonProcessingException e) {
            log.warn("线索提取结果不是 JSON，按未识别处理");
            return null;
        }
    }

    private void finish(LeadDO lead, LeadMessageDO message, JsonNode output) {
        // 重新识别前人工指定过负责人的，保留人工指定
        boolean assigned = nz(lead.getOwnerId()) != nz(lead.getSuggestOwnerId());
        // 收信时命中的固定询盘来源（规则已停用的按普通邮件处理）：一律按新询盘，设了的预设直接采用
        LeadReceiveRuleDO fixed = rules.fixedSource(message.getRuleId());
        LeadFacts facts = new LeadFacts();
        int type = LeadConstants.TYPE_UNKNOWN;
        MatchResult match = MatchResult.unknown();
        if (output != null) {
            type = ExtractedFacts.typeOf(output);
            facts = new ExtractedFacts(String.join("\n", message.getSubject(), message.getSenderName(),
                    message.getSenderAddress(), message.getBodyText())).clean(output, countries);
        }
        if (fixed != null) {
            type = LeadConstants.TYPE_INQUIRY;
        }
        if (type != LeadConstants.TYPE_UNKNOWN) {
            boolean presetChannel = fixed != null && fixed.getChannel() > 0;
            lead.setChannel(presetChannel ? fixed.getChannel() : channel(lead.getChannel(), type, message));
            if (!LeadRules.ignorable(type)) {
                match = fixed == null ? null : presetMatch(fixed);
                if (match == null) {
                    match = matcher.match(new LeadMatcher.Input(lead.getChannel(), message.getSenderAddress(),
                            LeadFacts.value(facts.getContactName()), LeadFacts.value(facts.getCompany()),
                            LeadFacts.value(facts.getCountry()), LeadFacts.value(facts.getEmail()),
                            LeadFacts.value(facts.getPhone()), LeadFacts.value(facts.getWhatsapp())));
                }
                if (!presetChannel) {
                    lead.setChannel(existingCustomerChannel(lead.getChannel(), match.type()));
                }
            }
        }
        int content = ExtractedFacts.contentOf(output);
        // 固定询盘来源一律按询盘（询价单多在附件里），只有 AI 判断只留了联系方式时才算没有需求
        boolean hasDemand = fixed != null ? content != LeadConstants.CONTENT_CONTACT_ONLY
                : LeadRules.hasDemand(content, facts.getDemand() != null);
        boolean ignorable = LeadRules.ignorable(type);
        long presetOwner = fixed == null ? 0 : activeUser(fixed.getOwnerId());
        long owner = ignorable ? 0 : presetOwner > 0 ? presetOwner
                : suggestOwner(match, message, LeadFacts.value(facts.getSalutation()));
        lead.setSuggestOwnerId(owner);
        if (!assigned) {
            lead.setOwnerId(owner);
        }
        // 识别过的线索一定有提取结果：重新识别的由人处理，不自动处理
        boolean first = !StringUtils.hasText(lead.getExtracted());
        int suggest = LeadRules.action(type, match.type(), hasDemand);
        lead.setStatus(LeadConstants.STATUS_PENDING);
        leadMapper.update(null, new LambdaUpdateWrapper<LeadDO>()
                .eq(LeadDO::getId, lead.getId())
                .set(LeadDO::getStatus, LeadConstants.STATUS_PENDING)
                .set(LeadDO::getChannel, lead.getChannel())
                .set(LeadDO::getLeadType, type)
                .set(LeadDO::getSuggestIgnore, ignorable ? 1 : 0)
                .set(LeadDO::getRecognizeFailed, output == null ? 1 : 0)
                .set(LeadDO::getAiTaskId, lead.getAiTaskId())
                .set(LeadDO::getExtracted, write(facts))
                .set(LeadDO::getContactName, LeadFacts.value(facts.getContactName()))
                .set(LeadDO::getCompanyName, LeadFacts.value(facts.getCompany()))
                .set(LeadDO::getDemandSummary, LeadFacts.value(facts.getDemand()))
                .set(LeadDO::getSummary, ExtractedFacts.summaryOf(output))
                .set(LeadDO::getHasDemand, hasDemand ? 1 : 0)
                .set(LeadDO::getContentKind, content)
                .set(LeadDO::getMatchType, match.type())
                .set(LeadDO::getMatchCustomerId, match.customerId())
                .set(LeadDO::getMatchDetail, write(match))
                .set(LeadDO::getSuggestAction, suggest)
                .set(LeadDO::getAutoFailReason, "")
                .set(LeadDO::getSuggestOwnerId, owner)
                .set(LeadDO::getOwnerId, lead.getOwnerId())
                .set(LeadDO::getUpdateTime, LocalDateTime.now()));
        if (type == LeadConstants.TYPE_INQUIRY || type == LeadConstants.TYPE_REPLY) {
            translator.auto(message);
        }
        if (!ignorable) {
            lead.setContactName(LeadFacts.value(facts.getContactName()));
            lead.setCompanyName(LeadFacts.value(facts.getCompany()));
            notices.pending(lead, message);
        }
        if (first && auto.enabled(LeadAutoClass.of(suggest, type))) {
            events.publishEvent(new LeadAutoProcessor.Recognized(lead.getTenantId(), lead.getId()));
        }
    }

    /** 固定询盘来源预设的客户：已删除的按没设处理（返回 null，照常匹配） */
    private MatchResult presetMatch(LeadReceiveRuleDO rule) {
        if (rule.getCustomerId() <= 0) {
            return null;
        }
        CustomerDO c = customerMapper.selectById(rule.getCustomerId());
        if (c == null || c.getDeletedAt() != null) {
            return null;
        }
        return new MatchResult(Objects.equals(c.getInPool(), 1) ? LeadConstants.MATCH_POOL : LeadConstants.MATCH_EXISTING,
                c.getId(), List.of(new MatchResult.Candidate(c.getId(), List.of(LeadConstants.BASIS_FIXED_SOURCE))),
                List.of(LeadConstants.BASIS_FIXED_SOURCE));
    }

    /** 客户直接发来的询盘、回复先算独立站（对上已有客户的再改为老客户询盘）；像平台又没验证通过的不猜渠道，广告等不属于任何渠道 */
    private static int channel(int platform, int type, LeadMessageDO m) {
        boolean suspicious = ChannelRules.suspicious(m.getSenderName(), m.getSenderAddress(), m.getSenderVerified() == 1);
        if (platform != LeadConstants.CHANNEL_UNKNOWN || suspicious || LeadRules.ignorable(type)) {
            return platform;
        }
        return LeadConstants.CHANNEL_WEBSITE;
    }

    /** 客户直接发来、对上已有客户（含公海）的，渠道改为「老客户询盘」；字典项被停用时仍算独立站 */
    private int existingCustomerChannel(int channel, int matchType) {
        if (channel != LeadConstants.CHANNEL_WEBSITE
                || (matchType != LeadConstants.MATCH_EXISTING && matchType != LeadConstants.MATCH_POOL)) {
            return channel;
        }
        return dictItems.listByDictType(DictTypes.SOURCE_CHANNEL).stream()
                .filter(i -> Objects.equals(i.getStatus(), 1) && LeadConstants.CHANNEL_CODE_EXISTING_CUSTOMER.equals(i.getItemCode()))
                .map(i -> Integer.parseInt(i.getItemValue()))
                .findFirst().orElse(channel);
    }

    private long suggestOwner(MatchResult match, LeadMessageDO message, String salutation) {
        if (match.type() == LeadConstants.MATCH_POOL) {
            return 0;
        }
        if (match.type() == LeadConstants.MATCH_EXISTING) {
            CustomerDO c = customerMapper.selectById(match.customerId());
            return c == null ? 0 : activeUser(c.getOwnerId());
        }
        return LeadRules.platformOwner(salesmen(), Arrays.asList(message.getRecipients().split(",")), salutation,
                ChannelRules.isPlatformAddress(message.getSenderAddress()));
    }

    /** 用户存在且启用时返回其 ID，否则 0 */
    public long activeUser(Long id) {
        if (id == null || id <= 0) {
            return 0;
        }
        UserBasicDO u = userMapper.selectById(id.intValue());
        return u != null && Integer.valueOf(1).equals(u.getStatus()) ? id : 0;
    }

    private List<LeadRules.Salesman> salesmen() {
        return userMapper.selectList(new LambdaQueryWrapper<UserBasicDO>()
                        .select(UserBasicDO::getId, UserBasicDO::getEmail, UserBasicDO::getUsername, UserBasicDO::getNickname)
                        .eq(UserBasicDO::getStatus, 1))
                .stream().map(u -> new LeadRules.Salesman(u.getId().longValue(), u.getEmail(), u.getUsername(), u.getNickname())).toList();
    }

    private String input(LeadDO lead, LeadMessageDO m) {
        Map<String, Object> in = new LinkedHashMap<>();
        in.put("platform", switch (lead.getChannel()) {
            case LeadConstants.CHANNEL_ALIBABA -> "alibaba";
            case LeadConstants.CHANNEL_MADE_IN_CHINA -> "made-in-china";
            default -> "";
        });
        in.put("senderName", m.getSenderName());
        in.put("senderAddress", m.getSenderAddress());
        in.put("subject", m.getSubject());
        in.put("body", m.getBodyText().length() > BODY_MAX ? m.getBodyText().substring(0, BODY_MAX) : m.getBodyText());
        return write(in);
    }

    private String write(Object v) {
        try {
            return objectMapper.writeValueAsString(v);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("线索数据序列化失败", e);
        }
    }

    private static long nz(Long v) {
        return v == null ? 0 : v;
    }
}
