package com.zhul.erp.modules.lead.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.storage.FileStorageService;
import com.zhul.erp.framework.storage.StorageArea;
import com.zhul.erp.modules.crm.dto.RegisterOpportunityRequest;
import com.zhul.erp.modules.crm.entity.OpportunityDO;
import com.zhul.erp.modules.crm.repository.OpportunityMapper;
import com.zhul.erp.modules.crm.service.OpportunityService;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.AttachmentRef;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.SubmitCustomerInquiryRequest;
import com.zhul.erp.modules.inquiry.customerinquiry.service.CustomerInquiryService;
import com.zhul.erp.modules.lead.constants.LeadConstants;
import com.zhul.erp.modules.lead.dto.LeadConfirmRequest;
import com.zhul.erp.modules.lead.entity.LeadDO;
import com.zhul.erp.modules.lead.entity.LeadMessageDO;
import com.zhul.erp.modules.lead.repository.LeadMapper;
import com.zhul.erp.modules.lead.repository.LeadMessageMapper;
import com.zhul.erp.modules.lead.service.LeadAccess.Viewer;
import com.zhul.erp.modules.lead.support.LeadAttachment;
import com.zhul.erp.modules.masterdata.constants.CustomerConstants;
import com.zhul.erp.modules.masterdata.entity.CustomerDO;
import com.zhul.erp.modules.masterdata.repository.CustomerMapper;
import com.zhul.erp.modules.masterdata.service.CustomerService;
import com.zhul.erp.modules.system.entity.UserBasicDO;
import com.zhul.erp.modules.system.repository.UserBasicMapper;
import com.zhul.erp.modules.system.service.LogService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * 线索的处理：确认建单、只提醒、分配、忽略与恢复、重新识别（design 决策 7）。
 * 每个动作先用条件更新抢到线索再往下做，两个人同时处理时后一个人看到「已由 xxx 处理」；
 * 确认建单在一个事务里建客户、商机、询盘，任一步失败全部回滚，线索仍为待处理。
 */
@Service
@RequiredArgsConstructor
public class LeadActionService {

    private static final String MENU = "线索管理";
    private static final int RAW_MAX = 20_000;

    private final LeadMapper leadMapper;
    private final LeadMessageMapper messageMapper;
    private final LeadAccess access;
    private final LeadRecognitionService recognition;
    private final LeadTranslateService translator;
    private final LeadNotices notices;
    private final CustomerMapper customerMapper;
    private final CustomerService customerService;
    private final OpportunityMapper opportunityMapper;
    private final OpportunityService opportunityService;
    private final CustomerInquiryService inquiryService;
    private final UserBasicMapper userMapper;
    private final FileStorageService storage;
    private final ObjectMapper objectMapper;
    private final LogService logService;
    private final LeadUndoService undoes;

    // ---------------------------------------------------------------- 确认

    @Transactional(rollbackFor = Exception.class)
    public void confirm(Long id, LeadConfirmRequest req) {
        Viewer viewer = access.viewer();
        confirm(access.require(id, viewer), req, viewer);
    }

    /** 确认的核心：人工确认传登录人，自动处理传系统；须在事务里调用 */
    void confirm(LeadDO lead, LeadConfirmRequest req, Viewer viewer) {
        int action = req.getAction();
        boolean isNew = req.getCustomerId() == null;
        requireAction(action, isNew);
        int channel = req.getChannel() != null ? req.getChannel() : lead.getChannel();
        take(lead, LeadConstants.STATUS_PENDING, action == LeadConstants.ACTION_NOTIFY ? LeadConstants.STATUS_NOTIFIED
                : LeadConstants.STATUS_CREATED, viewer);

        CustomerDO customer = isNew ? null : requireCustomer(req.getCustomerId());
        long owner = customer == null ? chosenOwner(lead, req, viewer) : ownerOf(customer, lead, req, viewer, action);
        LeadMessageDO message = messageMapper.selectById(lead.getMessageId());
        Long customerId = req.getCustomerId();
        Long opportunityId = null;
        Long inquiryId = null;
        if (customer != null && Objects.equals(customer.getInPool(), 1)) {
            customerService.claimForLead(customerId, owner);
        }
        if (isNew) {
            requireChannel(channel);
            opportunityId = opportunityService.registerFromLead(opportunity(req, channel, lead), owner);
            customerId = opportunityMapper.selectById(opportunityId).getCustomerId();
        } else if (action == LeadConstants.ACTION_INQUIRY) {
            opportunityId = activeOpportunity(customerId);
        }
        if (action == LeadConstants.ACTION_CUSTOMER_OPPORTUNITY_INQUIRY || action == LeadConstants.ACTION_INQUIRY) {
            requireChannel(channel);
            inquiryId = inquiryService.submitFromLead(inquiry(customerId, opportunityId, channel, lead, message), owner).getId();
        }
        finish(lead, action, channel, customerId, isNew, owner, opportunityId, inquiryId);
        if (action == LeadConstants.ACTION_NOTIFY && !Objects.equals(owner, viewer.selfId())) {
            notices.customerMessage(lead, customerName(customer), owner);
        }
    }

    /** 客户进行中的商机（最多一条）；分配人可能看不到它，所以不按数据范围查 */
    private Long activeOpportunity(Long customerId) {
        OpportunityDO o = opportunityMapper.selectOne(new LambdaQueryWrapper<OpportunityDO>()
                .select(OpportunityDO::getId)
                .eq(OpportunityDO::getCustomerId, customerId)
                .isNull(OpportunityDO::getClosedAt)
                .isNull(OpportunityDO::getDeletedAt)
                .orderByDesc(OpportunityDO::getId)
                .last("LIMIT 1"));
        return o == null ? null : o.getId();
    }

    private static void requireAction(int action, boolean isNew) {
        boolean ok = isNew
                ? action == LeadConstants.ACTION_CUSTOMER_OPPORTUNITY_INQUIRY || action == LeadConstants.ACTION_CUSTOMER_OPPORTUNITY
                : action == LeadConstants.ACTION_INQUIRY || action == LeadConstants.ACTION_NOTIFY;
        if (!ok) {
            throw new BizException(isNew ? "新客户请选择建客户和商机" : "已有客户请选择建询盘或只提醒");
        }
    }

    private static void requireChannel(int channel) {
        if (channel <= 0) {
            throw new BizException("请选择来源渠道");
        }
    }

    private CustomerDO requireCustomer(Long id) {
        CustomerDO c = customerMapper.selectById(id);
        if (c == null || c.getDeletedAt() != null) {
            throw new BizException("客户不存在或已删除，请重新选择");
        }
        return c;
    }

    /** 已有客户归客户负责人；公海客户、负责人停用的客户由分配人指定，只提醒必须有客户负责人 */
    private long ownerOf(CustomerDO c, LeadDO lead, LeadConfirmRequest req, Viewer viewer, int action) {
        boolean pool = Objects.equals(c.getInPool(), 1);
        long owner = pool ? 0 : recognition.activeUser(c.getOwnerId());
        if (owner > 0) {
            // 页面上看到的负责人已经变了（如公海客户刚被认领）：先告诉确认人，核对后再确认
            if (req.getOwnerId() != null && req.getOwnerId() != owner) {
                throw ownerMoved(c, owner, lead);
            }
            return owner;
        }
        if (action == LeadConstants.ACTION_NOTIFY) {
            throw new BizException("这个客户没有负责人可以提醒，请改为建询盘并指定负责人");
        }
        if (!viewer.assigner()) {
            throw new BizException(pool ? "公海客户要由线索分配人指定负责人" : "这个客户的负责人已停用，请联系线索分配人");
        }
        return chosenOwner(lead, req, viewer);
    }

    private BizException ownerMoved(CustomerDO c, long owner, LeadDO lead) {
        String name = userMapper.selectById((int) owner).getName();
        boolean claimed = lead.getMatchType() == LeadConstants.MATCH_POOL && Objects.equals(lead.getMatchCustomerId(), c.getId());
        return BizException.of(CustomerConstants.ERROR_CLAIMED,
                claimed ? "该客户已被 " + name + " 认领，请核对负责人后重新确认" : "该客户现在由 " + name + " 负责，请核对后重新确认",
                Map.of("customerId", c.getId(), "ownerId", owner, "ownerName", name));
    }

    private long chosenOwner(LeadDO lead, LeadConfirmRequest req, Viewer viewer) {
        Long owner = req.getOwnerId() == null ? lead.getOwnerId() : req.getOwnerId();
        if (!viewer.assigner() && !Objects.equals(owner, lead.getOwnerId())) {
            throw new BizException("没有分配线索的权限，不能更换负责人");
        }
        return requireOwner(owner);
    }

    private long requireOwner(Long owner) {
        if (owner == null || owner <= 0) {
            throw new BizException("请先指定负责人");
        }
        if (recognition.activeUser(owner) == 0) {
            throw new BizException("负责人不存在或已停用，请重新选择");
        }
        return owner;
    }

    private static RegisterOpportunityRequest opportunity(LeadConfirmRequest req, int channel, LeadDO lead) {
        if (!StringUtils.hasText(req.getContactName())) {
            throw new BizException("请填写联系人名称");
        }
        RegisterOpportunityRequest r = new RegisterOpportunityRequest();
        r.setContactName(req.getContactName());
        r.setCustomerName(req.getCustomerName());
        r.setCountry(req.getCountry());
        r.setSourceChannel(channel);
        r.setFirstContactDate(lead.getReceivedAt().toLocalDate());
        r.setEmail(req.getEmail());
        r.setPhone(req.getPhone());
        r.setWhatsapp(req.getWhatsapp());
        r.setWebsite(req.getWebsite());
        r.setAddress(req.getAddress());
        r.setDemandSummary(req.getDemand());
        r.setBusinessUnitId(req.getBusinessUnitId());
        return r;
    }

    private SubmitCustomerInquiryRequest inquiry(Long customerId, Long opportunityId, int channel, LeadDO lead, LeadMessageDO m) {
        SubmitCustomerInquiryRequest r = new SubmitCustomerInquiryRequest();
        r.setCustomerId(customerId);
        r.setOpportunityId(opportunityId);
        r.setSource(channel);
        r.setInquiryDate(lead.getReceivedAt().toLocalDate());
        r.setQuoteDeadline(LocalDate.now());
        r.setUrgent(false);
        String raw = StringUtils.hasText(m.getBodyText()) ? m.getBodyText() : m.getSubject();
        r.setRawContent(raw.length() > RAW_MAX ? raw.substring(0, RAW_MAX) : raw);
        List<AttachmentRef> refs = new ArrayList<>();
        for (LeadAttachment a : attachments(m)) {
            if (a.supported()) {
                AttachmentRef ref = new AttachmentRef();
                ref.setFileKey(storage.copy(a.storage(), a.fileKey(), StorageArea.INQUIRY, lead.getTenantId(), a.fileName()).fileKey());
                ref.setFileName(a.fileName());
                refs.add(ref);
            }
        }
        r.setAttachments(refs);
        return r;
    }

    List<LeadAttachment> attachments(LeadMessageDO m) {
        if (!StringUtils.hasText(m.getAttachments())) {
            return List.of();
        }
        try {
            return objectMapper.readValue(m.getAttachments(), new TypeReference<>() {
            });
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("附件信息读取失败，messageId=" + m.getId(), e);
        }
    }

    private void finish(LeadDO lead, int action, int channel, Long customerId, boolean isNew, long owner, Long opportunityId, Long inquiryId) {
        // 系统给出的建议与最终结果逐项比较；没给出客户判断（疑似重复、未识别）的算改过
        boolean sameCustomer = switch (lead.getMatchType()) {
            case LeadConstants.MATCH_NEW -> isNew;
            case LeadConstants.MATCH_EXISTING, LeadConstants.MATCH_POOL -> Objects.equals(customerId, lead.getMatchCustomerId());
            default -> false;
        };
        boolean ownerChanged = lead.getSuggestOwnerId() > 0 && lead.getSuggestOwnerId() != owner;
        leadMapper.update(null, new LambdaUpdateWrapper<LeadDO>()
                .eq(LeadDO::getId, lead.getId())
                .set(LeadDO::getFinalAction, action)
                .set(LeadDO::getChannel, channel)
                .set(LeadDO::getCustomerId, customerId)
                .set(LeadDO::getOwnerId, owner)
                .set(LeadDO::getOpportunityId, opportunityId)
                .set(LeadDO::getCustomerInquiryId, inquiryId)
                .set(LeadDO::getActionChanged, action == lead.getSuggestAction() ? 0 : 1)
                .set(LeadDO::getCustomerChanged, sameCustomer ? 0 : 1)
                .set(LeadDO::getOwnerChanged, ownerChanged ? 1 : 0));
    }

    // ---------------------------------------------------------------- 分配、忽略、恢复、重新识别

    @Transactional(rollbackFor = Exception.class)
    public void assign(Long id, Long ownerId) {
        Viewer viewer = access.viewer();
        LeadDO lead = access.require(id, viewer);
        long owner = requireOwner(ownerId);
        int n = leadMapper.update(null, new LambdaUpdateWrapper<LeadDO>()
                .eq(LeadDO::getId, id)
                .eq(LeadDO::getStatus, LeadConstants.STATUS_PENDING)
                .set(LeadDO::getOwnerId, owner)
                .set(LeadDO::getSuggestIgnore, 0)
                .set(LeadDO::getUpdateTime, LocalDateTime.now()));
        if (n == 0) {
            throw handled(id);
        }
        logService.recordOperateLog(MENU, "分配线索", Map.of("leadId", id, "ownerId", lead.getOwnerId()), Map.of("leadId", id, "ownerId", owner));
        if (!Objects.equals(owner, lead.getOwnerId()) && !Objects.equals(owner, viewer.selfId())) {
            lead.setOwnerId(owner);
            notices.pending(lead, messageMapper.selectById(lead.getMessageId()));
        }
    }

    /** 忽略；reason 为空时按类型自动取（只用于「建议忽略」）。返回实际忽略的条数，已被处理的跳过 */
    @Transactional(rollbackFor = Exception.class)
    public int ignore(List<Long> ids, Integer reason, String note) {
        if (reason != null && !LeadConstants.IGNORE_REASONS.containsKey(reason)) {
            throw new BizException("请选择忽略原因");
        }
        Viewer viewer = access.viewer();
        int done = 0;
        for (Long id : ids.stream().distinct().sorted().toList()) {
            LeadDO lead = access.require(id, viewer);
            if (reason == null && lead.getSuggestIgnore() != 1) {
                throw new BizException("请选择忽略原因");
            }
            int n = ignoreOne(lead, reason, note, viewer);
            if (n == 0 && ids.size() == 1) {
                throw handled(id);
            }
            done += n;
        }
        return done;
    }

    /** 忽略一条待处理的线索；已被处理的返回 0 */
    int ignoreOne(LeadDO lead, Integer reason, String note, Viewer viewer) {
        return leadMapper.update(null, handledBy(viewer, LeadConstants.STATUS_IGNORED, lead.getId(), LeadConstants.STATUS_PENDING)
                .set(LeadDO::getFinalAction, LeadConstants.ACTION_IGNORE)
                .set(LeadDO::getIgnoreReason, reason != null ? reason : reasonOf(lead.getLeadType()))
                .set(LeadDO::getIgnoreNote, StringUtils.hasText(note) ? note.trim() : "")
                .set(LeadDO::getActionChanged, lead.getSuggestAction() == LeadConstants.ACTION_IGNORE ? 0 : 1));
    }

    private static int reasonOf(int type) {
        return switch (type) {
            case LeadConstants.TYPE_AD -> LeadConstants.IGNORE_AD;
            case LeadConstants.TYPE_PLATFORM_NOTICE -> LeadConstants.IGNORE_PLATFORM_NOTICE;
            default -> LeadConstants.IGNORE_OTHER;
        };
    }

    /** 已忽略的恢复为待处理；「建议忽略」里的也可以直接转为待处理 */
    @Transactional(rollbackFor = Exception.class)
    public void restore(Long id) {
        LeadDO lead = access.require(id, access.viewer());
        if (lead.getStatus() == LeadConstants.STATUS_IGNORED && LeadUndoService.auto(lead)) {
            undoes.apply(lead);
            return;
        }
        int n = leadMapper.update(null, reopened(id, 0)
                .and(w -> w.eq(LeadDO::getStatus, LeadConstants.STATUS_IGNORED)
                        .or(x -> x.eq(LeadDO::getStatus, LeadConstants.STATUS_PENDING).eq(LeadDO::getSuggestIgnore, 1))));
        if (n == 0) {
            throw new BizException("只有已忽略的线索可以恢复，请刷新后再看");
        }
        logService.recordOperateLog(MENU, "恢复线索", Map.of("leadId", id, "ignoreReason", LeadConstants.IGNORE_REASONS.getOrDefault(lead.getIgnoreReason(), "")), Map.of("leadId", id));
    }

    /** 撤销批量忽略：系统建议忽略的回到「建议忽略」，不混进待处理 */
    @Transactional(rollbackFor = Exception.class)
    public void undoIgnore(List<Long> ids) {
        Viewer viewer = access.viewer();
        for (Long id : ids.stream().distinct().sorted().toList()) {
            access.require(id, viewer);
            leadMapper.update(null, reopened(id, 1)
                    .eq(LeadDO::getStatus, LeadConstants.STATUS_IGNORED)
                    .eq(LeadDO::getSuggestAction, LeadConstants.ACTION_IGNORE)
                    // 自动忽略的走「撤销」，要计入撤销比例
                    .and(w -> w.eq(LeadDO::getAutoClass, 0).or().isNotNull(LeadDO::getAutoUndoneAt)));
        }
    }

    static LambdaUpdateWrapper<LeadDO> reopened(Long id, int suggestIgnore) {
        return new LambdaUpdateWrapper<LeadDO>()
                .eq(LeadDO::getId, id)
                .set(LeadDO::getStatus, LeadConstants.STATUS_PENDING)
                .set(LeadDO::getSuggestIgnore, suggestIgnore)
                .set(LeadDO::getFinalAction, 0)
                .set(LeadDO::getIgnoreReason, 0)
                .set(LeadDO::getIgnoreNote, "")
                .set(LeadDO::getActionChanged, 0)
                .set(LeadDO::getHandledBy, 0L)
                .set(LeadDO::getHandledAt, null)
                .set(LeadDO::getUpdateTime, LocalDateTime.now());
    }

    @Transactional(rollbackFor = Exception.class)
    public void recognizeAgain(Long id) {
        LeadDO lead = access.require(id, access.viewer());
        int n = leadMapper.update(null, new LambdaUpdateWrapper<LeadDO>()
                .eq(LeadDO::getId, id)
                .eq(LeadDO::getStatus, LeadConstants.STATUS_PENDING)
                .set(LeadDO::getStatus, LeadConstants.STATUS_RECOGNIZING)
                .set(LeadDO::getUpdateTime, LocalDateTime.now()));
        if (n == 0) {
            throw lead.getStatus() == LeadConstants.STATUS_RECOGNIZING ? new BizException("正在识别，请稍候") : handled(id);
        }
        LeadMessageDO message = messageMapper.selectById(lead.getMessageId());
        translator.reset(message);
        recognition.start(lead, message);
    }

    // ---------------------------------------------------------------- 工具

    private void take(LeadDO lead, int from, int to, Viewer viewer) {
        if (leadMapper.update(null, handledBy(viewer, to, lead.getId(), from)) == 0) {
            throw handled(lead.getId());
        }
    }

    private static LambdaUpdateWrapper<LeadDO> handledBy(Viewer viewer, int to, Long id, int from) {
        return new LambdaUpdateWrapper<LeadDO>()
                .eq(LeadDO::getId, id)
                .eq(LeadDO::getStatus, from)
                .set(LeadDO::getStatus, to)
                .set(LeadDO::getHandledBy, viewer.selfId() == null ? 0L : viewer.selfId())
                .set(LeadDO::getHandledAt, LocalDateTime.now())
                .set(LeadDO::getUpdateTime, LocalDateTime.now());
    }

    /** 没抢到：说明被谁处理了 */
    private BizException handled(Long id) {
        LeadDO now = leadMapper.selectById(id);
        if (now.getStatus() == LeadConstants.STATUS_RECOGNIZING) {
            return new BizException("这条线索正在识别，请稍候");
        }
        UserBasicDO u = now.getHandledBy() > 0 ? userMapper.selectById(now.getHandledBy().intValue()) : null;
        return BizException.of("LEAD_HANDLED", u == null ? "这条线索已处理" : "这条线索已由 " + u.getName() + " 处理");
    }

    static String customerName(CustomerDO c) {
        return StringUtils.hasText(c.getName()) ? c.getName() : StringUtils.hasText(c.getContactName()) ? c.getContactName() : c.getCustomerCode();
    }
}
