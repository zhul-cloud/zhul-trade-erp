package com.zhul.erp.modules.lead.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.framework.storage.FileStorageService;
import com.zhul.erp.framework.storage.FileStorageService.FileLink;
import com.zhul.erp.modules.crm.entity.OpportunityDO;
import com.zhul.erp.modules.crm.repository.OpportunityMapper;
import com.zhul.erp.modules.inquiry.customerinquiry.entity.CustomerInquiryDO;
import com.zhul.erp.modules.inquiry.customerinquiry.repository.CustomerInquiryMapper;
import com.zhul.erp.modules.lead.constants.LeadConstants;
import com.zhul.erp.modules.lead.support.LeadRules;
import com.zhul.erp.modules.lead.dto.LeadAccuracyVO;
import com.zhul.erp.modules.lead.dto.LeadActionRequests;
import com.zhul.erp.modules.lead.dto.LeadPageQuery;
import com.zhul.erp.modules.lead.dto.LeadPendingVO;
import com.zhul.erp.modules.lead.dto.LeadVO;
import com.zhul.erp.framework.security.PermissionChecker;
import com.zhul.erp.modules.lead.entity.LeadDO;
import com.zhul.erp.modules.lead.support.MailHtml;
import com.zhul.erp.modules.lead.entity.LeadMessageDO;
import com.zhul.erp.modules.lead.repository.LeadMapper;
import com.zhul.erp.modules.lead.repository.LeadMessageMapper;
import com.zhul.erp.modules.lead.service.LeadAccess.Viewer;
import com.zhul.erp.modules.lead.support.ChannelRules;
import com.zhul.erp.modules.lead.support.LeadAccuracy;
import com.zhul.erp.modules.lead.support.LeadAttachment;
import com.zhul.erp.modules.lead.support.LeadFacts;
import com.zhul.erp.modules.lead.support.MatchResult;
import com.zhul.erp.modules.lead.support.SenderCheck;
import com.zhul.erp.modules.masterdata.entity.CustomerDO;
import com.zhul.erp.modules.masterdata.repository.CustomerMapper;
import com.zhul.erp.modules.system.entity.UserBasicDO;
import com.zhul.erp.modules.system.repository.UserBasicMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.io.UncheckedIOException;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.function.Supplier;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/** 线索的列表、详情、待处理数量、重新匹配与准确率（spec crm/lead-intake） */
@Slf4j
@Service
@RequiredArgsConstructor
public class LeadQueryService {

    /** 列表状态里的「建议忽略」：待处理但归在建议忽略 */
    static final int VIEW_SUGGEST_IGNORE = 6;
    private static final int KEYWORD_LIMIT = 500;

    private final LeadMapper leadMapper;
    private final LeadMessageMapper messageMapper;
    private final LeadAccess access;
    private final LeadActionService actions;
    private final LeadMatcher matcher;
    private final CustomerMapper customerMapper;
    private final OpportunityMapper opportunityMapper;
    private final CustomerInquiryMapper inquiryMapper;
    private final UserBasicMapper userMapper;
    private final FileStorageService storage;
    private final ObjectMapper objectMapper;
    private final LeadTranslateService translations;
    private final LeadReceiveRuleService rules;
    private final PermissionChecker permissions;
    private final LeadUndoService undoes;

    // ---------------------------------------------------------------- 列表

    public PageResult<LeadVO> page(LeadPageQuery q) {
        Viewer viewer = access.viewer();
        Supplier<LambdaQueryWrapper<LeadDO>> conditions = pageConditions(q, viewer);
        Map<Integer, Long> counts = leadMapper.selectList(conditions.get().select(LeadDO::getStatus, LeadDO::getSuggestIgnore))
                .stream().collect(Collectors.groupingBy(LeadQueryService::view, Collectors.counting()));
        LambdaQueryWrapper<LeadDO> w = conditions.get();
        if (q.getView() != null) {
            boolean ignorable = q.getView() == VIEW_SUGGEST_IGNORE;
            w.eq(LeadDO::getStatus, ignorable ? LeadConstants.STATUS_PENDING : q.getView());
            if (ignorable || q.getView() == LeadConstants.STATUS_PENDING) {
                w.eq(LeadDO::getSuggestIgnore, ignorable ? 1 : 0);
            }
        }
        long total = leadMapper.selectCount(w);
        if (total == 0) {
            return PageResult.<LeadVO>of(0L, List.of()).withStatusCounts(counts);
        }
        int size = q.getPageSize() == null || q.getPageSize() <= 0 ? 20 : Math.min(q.getPageSize(), 100);
        int page = Math.max(1, q.getPage() == null ? 1 : q.getPage());
        String column = switch (q.getSortField() == null ? "" : q.getSortField()) {
            case "receivedAt" -> "received_at";
            case "createTime" -> "create_time";
            default -> "update_time";
        };
        String direction = Boolean.TRUE.equals(q.getAsc()) ? "ASC" : "DESC";
        w.last("ORDER BY " + column + " " + direction + ", id " + direction + " LIMIT " + (long) (page - 1) * size + ", " + size);
        return PageResult.of(total, toVos(leadMapper.selectList(w), LeadVO::new)).withStatusCounts(counts);
    }

    private static Integer view(LeadDO l) {
        return l.getStatus() == LeadConstants.STATUS_PENDING && l.getSuggestIgnore() == 1 ? VIEW_SUGGEST_IGNORE : l.getStatus();
    }

    /** 列表除状态外的条件，列表与状态数量共用；关键词先查出的邮件、客户 ID 只查一次 */
    private Supplier<LambdaQueryWrapper<LeadDO>> pageConditions(LeadPageQuery q, Viewer viewer) {
        String kw = StringUtils.hasText(q.getKeyword()) ? q.getKeyword().trim() : null;
        List<Long> messageIds = kw == null ? List.of() : messageMapper.selectList(new LambdaQueryWrapper<LeadMessageDO>()
                        .select(LeadMessageDO::getId)
                        .and(x -> x.like(LeadMessageDO::getSubject, kw).or().like(LeadMessageDO::getSenderAddress, kw))
                        .orderByDesc(LeadMessageDO::getId).last("LIMIT " + KEYWORD_LIMIT))
                .stream().map(LeadMessageDO::getId).toList();
        // 匹配到客户的线索，列表显示的是档案里的名称，也要能搜到
        List<Long> customerIds = kw == null ? List.of() : customerMapper.selectList(new LambdaQueryWrapper<CustomerDO>()
                        .select(CustomerDO::getId)
                        .isNull(CustomerDO::getDeletedAt)
                        .and(x -> x.like(CustomerDO::getName, kw).or().like(CustomerDO::getNameCn, kw))
                        .orderByDesc(CustomerDO::getId).last("LIMIT " + KEYWORD_LIMIT))
                .stream().map(CustomerDO::getId).toList();
        return () -> {
            LambdaQueryWrapper<LeadDO> w = viewer.apply(new LambdaQueryWrapper<LeadDO>().isNull(LeadDO::getDeletedAt))
                    .eq(q.getChannel() != null, LeadDO::getChannel, q.getChannel())
                    .eq(q.getLeadType() != null, LeadDO::getLeadType, q.getLeadType())
                    .and(q.getInquiryKind() != null, x -> inquiryKind(x, q.getInquiryKind()))
                    .eq(q.getOwnerId() != null, LeadDO::getOwnerId, q.getOwnerId())
                    .eq(Boolean.TRUE.equals(q.getMine()), LeadDO::getOwnerId, viewer.selfId() == null ? -1L : viewer.selfId())
                    .eq(Boolean.TRUE.equals(q.getUnassigned()), LeadDO::getOwnerId, 0L)
                    .eq(Boolean.TRUE.equals(q.getSuspect()), LeadDO::getMatchType, LeadConstants.MATCH_SUSPECT)
                    .eq(Boolean.TRUE.equals(q.getUnrecognized()), LeadDO::getRecognizeFailed, 1)
                    .gt(Boolean.TRUE.equals(q.getAuto()), LeadDO::getAutoClass, 0)
                    .isNull(Boolean.TRUE.equals(q.getAuto()), LeadDO::getAutoUndoneAt)
                    .ge(q.getReceivedFrom() != null, LeadDO::getReceivedAt,
                            q.getReceivedFrom() == null ? null : q.getReceivedFrom().atStartOfDay())
                    .lt(q.getReceivedTo() != null, LeadDO::getReceivedAt,
                            q.getReceivedTo() == null ? null : q.getReceivedTo().plusDays(1).atStartOfDay());
            if (kw != null) {
                w.and(x -> {
                    x.like(LeadDO::getContactName, kw).or().like(LeadDO::getCompanyName, kw).or().like(LeadDO::getDemandSummary, kw);
                    if (!messageIds.isEmpty()) {
                        x.or().in(LeadDO::getMessageId, messageIds);
                    }
                    if (!customerIds.isEmpty()) {
                        x.or().in(LeadDO::getMatchCustomerId, customerIds).or().in(LeadDO::getCustomerId, customerIds);
                    }
                });
            }
            return w;
        };
    }

    /** 菜单与快捷筛选上的待处理数量：当前用户可见的，不含建议忽略 */
    public LeadPendingVO pendingCount(boolean mine) {
        Viewer viewer = access.viewer();
        List<LeadDO> leads = leadMapper.selectList(viewer.apply(new LambdaQueryWrapper<LeadDO>().isNull(LeadDO::getDeletedAt))
                .select(LeadDO::getId, LeadDO::getOwnerId, LeadDO::getMatchType, LeadDO::getRecognizeFailed)
                .eq(LeadDO::getStatus, LeadConstants.STATUS_PENDING)
                .eq(LeadDO::getSuggestIgnore, 0)
                .eq(mine, LeadDO::getOwnerId, viewer.selfId() == null ? -1L : viewer.selfId()));
        return new LeadPendingVO(leads.size(),
                leads.stream().filter(l -> l.getOwnerId() == 0).count(),
                leads.stream().filter(l -> l.getMatchType() == LeadConstants.MATCH_SUSPECT).count(),
                leads.stream().filter(l -> l.getRecognizeFailed() == 1).count(),
                leadMapper.selectCount(viewer.apply(new LambdaQueryWrapper<LeadDO>().isNull(LeadDO::getDeletedAt))
                        .gt(LeadDO::getAutoClass, 0)
                        .isNull(LeadDO::getAutoUndoneAt)
                        .eq(mine, LeadDO::getOwnerId, viewer.selfId() == null ? -1L : viewer.selfId())));
    }

    // ---------------------------------------------------------------- 详情

    public LeadVO.Detail detail(Long id) {
        Viewer viewer = access.viewer();
        LeadDO lead = access.require(id, viewer);
        LeadMessageDO m = messageMapper.selectById(lead.getMessageId());
        LeadVO.Detail vo = toVos(List.of(lead), LeadVO.Detail::new).get(0);
        vo.setBodyText(m.getBodyText());
        vo.setRecipients(recipients(m.getRecipients()));
        vo.setAttachments(actions.attachments(m).stream()
                .map(a -> new LeadVO.Attachment(a.fileName(), a.fileSize(), a.supported(), a.inline())).toList());
        vo.setFacts(read(lead.getExtracted(), LeadFacts.class, new LeadFacts()));
        vo.setMatch(match(read(lead.getMatchDetail(), MatchResult.class, MatchResult.unknown())));
        vo.setCanAssign(viewer.assigner());
        vo.setMine(viewer.selfId() != null && Objects.equals(viewer.selfId(), lead.getOwnerId()));
        CustomerDO c = lead.getCustomerId() == null ? null : customerMapper.selectById(lead.getCustomerId());
        vo.setCountryPending(c != null && !StringUtils.hasText(c.getCountry()));
        vo.setSummary(lead.getSummary());
        vo.setTranslation(translations.of(m));
        vo.setSenderRule(rules.ruleOf(m.getSenderAddress()));
        vo.setCanEditRule(viewer.assigner() || permissions.has("crm:lead:mailbox"));
        String domain = SenderCheck.domainOf(m.getSenderAddress());
        vo.setRuleDomain(domain.isEmpty() || ChannelRules.isPublicDomain(domain) || ChannelRules.isPlatformAddress(m.getSenderAddress())
                ? null : domain);
        vo.setUndoBlocked(LeadUndoService.auto(lead) ? undoes.blocked(lead) : null);
        return vo;
    }

    /** 系统里有这个邮箱的用户写姓名，其余写邮箱 */
    private List<String> recipients(String joined) {
        List<String> addresses = Arrays.stream(joined.split(",")).filter(s -> !s.isBlank()).toList();
        if (addresses.isEmpty()) {
            return addresses;
        }
        Map<String, String> names = new HashMap<>();
        for (UserBasicDO u : userMapper.selectList(new LambdaQueryWrapper<UserBasicDO>()
                .select(UserBasicDO::getId, UserBasicDO::getName, UserBasicDO::getEmail)
                .in(UserBasicDO::getEmail, addresses).eq(UserBasicDO::getStatus, 1))) {
            names.put(u.getEmail().toLowerCase(Locale.ROOT), u.getName());
        }
        return addresses.stream().map(a -> names.getOrDefault(a, a)).distinct().toList();
    }

    /** 刚确认完的结果：负责人可能已换成别人，确认人不再有权看详情，所以不查范围，只在确认成功后调用 */
    public LeadVO handled(Long id) {
        return toVos(List.of(leadMapper.selectById(id)), LeadVO::new).get(0);
    }

    /** 附件的限时链接；index 为附件在详情里的序号 */
    public FileLink attachmentLink(Long id, int index, boolean download) {
        LeadDO lead = access.require(id, access.viewer());
        List<LeadAttachment> all = actions.attachments(messageMapper.selectById(lead.getMessageId()));
        if (index < 0 || index >= all.size() || !all.get(index).supported()) {
            throw new BizException("附件不存在或不能在系统里打开");
        }
        LeadAttachment a = all.get(index);
        return storage.link(a.storage(), a.fileKey(), a.fileName(), download);
    }

    /** 补填联系方式后重新匹配，不保存 */
    /** 按原格式显示的邮件：读收信时保存的原始邮件，清理后返回；只有纯文字时 html 为空 */
    public MailHtml.Result mailHtml(Long id) {
        LeadDO lead = access.require(id, access.viewer());
        LeadMessageDO m = messageMapper.selectById(lead.getMessageId());
        if (!StringUtils.hasText(m.getRawFileKey())) {
            return new MailHtml.Result(null, 0, "没有保存原邮件，按文字显示");
        }
        byte[] raw;
        try {
            raw = storage.readAll(m.getRawStorage(), m.getRawFileKey());
        } catch (UncheckedIOException e) {
            log.warn("原始邮件读取失败，messageId={}", m.getId(), e);
            return new MailHtml.Result(null, 0, "原邮件读取失败，按文字显示");
        }
        return MailHtml.of(raw);
    }

    public LeadVO.Match rematch(Long id, LeadActionRequests.Match in) {
        LeadDO lead = access.require(id, access.viewer());
        LeadMessageDO m = messageMapper.selectById(lead.getMessageId());
        return match(matcher.match(new LeadMatcher.Input(in.channel() != null ? in.channel() : lead.getChannel(),
                m.getSenderAddress(), in.contactName(), in.customerName(), in.country(), in.email(), in.phone(), in.whatsapp())));
    }

    private LeadVO.Match match(MatchResult r) {
        LeadVO.Match vo = new LeadVO.Match();
        vo.setType(r.type());
        vo.setChecked(r.checked());
        Map<Long, CustomerDO> customers = byId(r.candidates().stream().map(MatchResult.Candidate::customerId).toList(),
                customerMapper::selectBatchIds, CustomerDO::getId);
        Map<Long, String> owners = activeUserNames(customers.values().stream().map(CustomerDO::getOwnerId));
        Map<Long, LocalDate> inquiries = lastInquiries(customers.keySet());
        vo.setCandidates(r.candidates().stream()
                .filter(c -> customers.containsKey(c.customerId()) && customers.get(c.customerId()).getDeletedAt() == null)
                .map(c -> candidate(customers.get(c.customerId()), c.basis(), owners, inquiries)).toList());
        return vo;
    }

    private static LeadVO.Candidate candidate(CustomerDO c, List<String> basis, Map<Long, String> owners,
                                              Map<Long, LocalDate> inquiries) {
        LeadVO.Candidate vo = new LeadVO.Candidate();
        vo.setCustomerId(c.getId());
        vo.setCustomerCode(c.getCustomerCode());
        vo.setName(LeadActionService.customerName(c));
        vo.setContactName(c.getContactName());
        vo.setCountry(c.getCountry());
        vo.setEmail(StringUtils.hasText(c.getContactEmail()) ? maskEmail(c.getContactEmail()) : "");
        String phone = StringUtils.hasText(c.getContactPhone()) ? c.getContactPhone() : c.getWhatsapp();
        vo.setPhone(StringUtils.hasText(phone) ? maskPhone(phone) : "");
        vo.setSourceChannel(c.getSourceChannel());
        vo.setInPool(Objects.equals(c.getInPool(), 1));
        if (owners.containsKey(c.getOwnerId())) {
            vo.setOwnerId(c.getOwnerId());
            vo.setOwnerName(owners.get(c.getOwnerId()));
        }
        vo.setLastInquiryDate(inquiries.get(c.getId()));
        vo.setCreateTime(c.getCreateTime());
        vo.setBasis(basis);
        return vo;
    }

    /** 候选客户（最多 10 个）各自最近一次询盘的日期 */
    private Map<Long, LocalDate> lastInquiries(Collection<Long> customerIds) {
        Map<Long, LocalDate> out = new HashMap<>();
        for (Long id : customerIds) {
            CustomerInquiryDO i = inquiryMapper.selectOne(new LambdaQueryWrapper<CustomerInquiryDO>()
                    .select(CustomerInquiryDO::getInquiryDate)
                    .eq(CustomerInquiryDO::getCustomerId, id)
                    .isNull(CustomerInquiryDO::getDeletedAt)
                    .orderByDesc(CustomerInquiryDO::getInquiryDate).last("LIMIT 1"));
            if (i != null) {
                out.put(id, i.getInquiryDate());
            }
        }
        return out;
    }

    /** 保留首字母和域名：域名是判断是不是同一家公司的依据 */
    private static String maskEmail(String email) {
        int at = email.indexOf('@');
        return at <= 0 ? "****" : email.charAt(0) + "***" + email.substring(at);
    }

    /** 国外号码长短不一，只留最后 4 位 */
    private static String maskPhone(String phone) {
        String digits = phone.replaceAll("[^0-9]", "");
        return digits.length() <= 4 ? "****" : "****" + digits.substring(digits.length() - 4);
    }

    // ---------------------------------------------------------------- 准确率

    /** 所选日期（处理日期）内人工处理过的线索；建议忽略的不计入，免得广告抬高比例 */
    public List<LeadAccuracyVO> accuracy(LocalDate from, LocalDate to) {
        if (from.isAfter(to) || from.plusYears(1).isBefore(to)) {
            throw new BizException("请选择一年以内的日期");
        }
        return LeadAccuracy.of(leadMapper.selectList(new LambdaQueryWrapper<LeadDO>()
                .select(LeadDO::getId, LeadDO::getChannel, LeadDO::getSuggestOwnerId, LeadDO::getActionChanged,
                        LeadDO::getCustomerChanged, LeadDO::getOwnerChanged)
                .in(LeadDO::getStatus, LeadConstants.STATUS_CREATED, LeadConstants.STATUS_NOTIFIED, LeadConstants.STATUS_IGNORED)
                .ne(LeadDO::getSuggestAction, LeadConstants.ACTION_IGNORE)
                // 自动处理的没有人核对过，不算
                .eq(LeadDO::getAutoClass, 0)
                .ge(LeadDO::getHandledAt, from.atStartOfDay())
                .lt(LeadDO::getHandledAt, to.plusDays(1).atStartOfDay())
                .isNull(LeadDO::getDeletedAt)));
    }

    // ---------------------------------------------------------------- 工具

    /** 与 {@link LeadRules#inquiryKind} 同一口径：处理过的按最终动作，没处理的（最终动作为 0）按匹配结果 */
    private static void inquiryKind(LambdaQueryWrapper<LeadDO> x, int kind) {
        boolean opp = kind == LeadConstants.KIND_OPPORTUNITY;
        List<Integer> finals = opp ? List.of(LeadConstants.ACTION_CUSTOMER_OPPORTUNITY_INQUIRY, LeadConstants.ACTION_CUSTOMER_OPPORTUNITY)
                : List.of(LeadConstants.ACTION_INQUIRY, LeadConstants.ACTION_NOTIFY);
        List<Integer> matches = opp ? List.of(LeadConstants.MATCH_NEW) : List.of(LeadConstants.MATCH_EXISTING, LeadConstants.MATCH_POOL);
        x.eq(LeadDO::getLeadType, LeadConstants.TYPE_INQUIRY)
                .and(y -> y.in(LeadDO::getFinalAction, finals)
                        .or(z -> z.eq(LeadDO::getFinalAction, LeadConstants.ACTION_NONE).in(LeadDO::getMatchType, matches)));
    }

    private <T extends LeadVO> List<T> toVos(List<LeadDO> leads, Supplier<T> factory) {
        Map<Long, LeadMessageDO> messages = messageMapper.selectList(new LambdaQueryWrapper<LeadMessageDO>()
                        .select(LeadMessageDO::getId, LeadMessageDO::getSubject, LeadMessageDO::getSenderName,
                                LeadMessageDO::getSenderAddress, LeadMessageDO::getSenderVerified)
                        .in(LeadMessageDO::getId, leads.stream().map(LeadDO::getMessageId).toList()))
                .stream().collect(Collectors.toMap(LeadMessageDO::getId, Function.identity()));
        Map<Long, CustomerDO> customers = byId(leads.stream().map(LeadQueryService::customerId).toList(),
                customerMapper::selectBatchIds, CustomerDO::getId);
        Map<Long, OpportunityDO> opportunities = byId(leads.stream().map(LeadDO::getOpportunityId).toList(),
                opportunityMapper::selectBatchIds, OpportunityDO::getId);
        Map<Long, CustomerInquiryDO> inquiries = byId(leads.stream().map(LeadDO::getCustomerInquiryId).toList(),
                inquiryMapper::selectBatchIds, CustomerInquiryDO::getId);
        Map<Long, String> users = userNames(leads.stream().flatMap(l -> Stream.of(l.getOwnerId(), l.getHandledBy())));
        return leads.stream().map(l -> {
            T vo = factory.get();
            LeadMessageDO m = messages.get(l.getMessageId());
            vo.setId(l.getId());
            vo.setStatus(l.getStatus());
            vo.setSuggestIgnore(l.getSuggestIgnore() == 1);
            vo.setChannel(l.getChannel());
            vo.setLeadType(l.getLeadType());
            vo.setInquiryKind(LeadRules.inquiryKind(l.getLeadType(), l.getFinalAction(), l.getMatchType()));
            vo.setContentKind(l.getContentKind());
            vo.setRecognizeFailed(l.getRecognizeFailed() == 1);
            vo.setSenderUnverified(m.getSenderVerified() != 1
                    || ChannelRules.suspicious(m.getSenderName(), m.getSenderAddress(), true));
            vo.setSubject(m.getSubject());
            vo.setSenderName(m.getSenderName());
            vo.setSenderAddress(m.getSenderAddress());
            vo.setContactName(l.getContactName());
            vo.setCompanyName(l.getCompanyName());
            vo.setDemandSummary(l.getDemandSummary());
            vo.setMatchType(l.getMatchType());
            vo.setSuggestAction(l.getSuggestAction());
            vo.setFinalAction(l.getFinalAction());
            CustomerDO c = customers.get(customerId(l));
            vo.setCountry(c != null ? c.getCountry()
                    : LeadFacts.value(read(l.getExtracted(), LeadFacts.class, new LeadFacts()).getCountry()));
            vo.setCandidateCount(read(l.getMatchDetail(), MatchResult.class, MatchResult.unknown()).candidates().size());
            if (c != null) {
                vo.setCustomerId(c.getId());
                vo.setCustomerName(LeadActionService.customerName(c));
            }
            vo.setOwnerId(l.getOwnerId());
            vo.setOwnerName(users.get(l.getOwnerId()));
            vo.setIgnoreReason(l.getIgnoreReason());
            vo.setIgnoreNote(l.getIgnoreNote());
            vo.setOpportunityId(l.getOpportunityId());
            OpportunityDO o = opportunities.get(l.getOpportunityId());
            vo.setOpportunityCode(o == null ? null : o.getOpportunityCode());
            vo.setCustomerInquiryId(l.getCustomerInquiryId());
            CustomerInquiryDO i = inquiries.get(l.getCustomerInquiryId());
            vo.setInquiryCode(i == null ? null : i.getInquiryCode());
            vo.setInquiryStatus(i == null ? null : i.getStatus());
            vo.setHandledByName(users.get(l.getHandledBy()));
            vo.setHandledAt(l.getHandledAt());
            vo.setAuto(LeadUndoService.auto(l));
            vo.setUndoUntil(LeadUndoService.auto(l) ? LeadUndoService.deadline(l) : null);
            vo.setAutoFailReason(l.getStatus() == LeadConstants.STATUS_PENDING ? l.getAutoFailReason() : "");
            vo.setReceivedAt(l.getReceivedAt());
            vo.setCreateTime(l.getCreateTime());
            vo.setCreateBy(l.getCreateBy());
            vo.setUpdateTime(l.getUpdateTime());
            vo.setUpdateBy(l.getUpdateBy());
            return vo;
        }).toList();
    }

    private static Long customerId(LeadDO l) {
        return l.getCustomerId() != null ? l.getCustomerId() : l.getMatchCustomerId();
    }

    private Map<Long, String> userNames(Stream<Long> ids) {
        return users(ids).stream().collect(Collectors.toMap(u -> u.getId().longValue(), UserBasicDO::getName));
    }

    private Map<Long, String> activeUserNames(Stream<Long> ids) {
        return users(ids).stream().filter(u -> Objects.equals(u.getStatus(), 1))
                .collect(Collectors.toMap(u -> u.getId().longValue(), UserBasicDO::getName));
    }

    private List<UserBasicDO> users(Stream<Long> ids) {
        List<Integer> wanted = ids.filter(i -> i != null && i > 0).distinct().map(Long::intValue).toList();
        return wanted.isEmpty() ? List.of() : userMapper.selectBatchIds(wanted);
    }

    private static <T> Map<Long, T> byId(Collection<Long> ids, Function<Collection<Long>, List<T>> load, Function<T, Long> key) {
        List<Long> wanted = ids.stream().filter(Objects::nonNull).distinct().toList();
        // 用 HashMap：查找的键可能为 null
        Map<Long, T> out = new HashMap<>();
        if (!wanted.isEmpty()) {
            load.apply(wanted).forEach(t -> out.put(key.apply(t), t));
        }
        return out;
    }

    private <T> T read(String json, Class<T> type, T empty) {
        if (!StringUtils.hasText(json)) {
            return empty;
        }
        try {
            return objectMapper.readValue(json, type);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("线索识别结果读取失败", e);
        }
    }
}
