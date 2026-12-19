package com.zhul.erp.modules.lead.service;

import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.security.DataScope;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.crm.entity.OpportunityDO;
import com.zhul.erp.modules.crm.repository.OpportunityMapper;
import com.zhul.erp.modules.inquiry.customerinquiry.entity.CustomerInquiryDO;
import com.zhul.erp.modules.inquiry.customerinquiry.repository.CustomerInquiryMapper;
import com.zhul.erp.modules.lead.constants.LeadAutoClass;
import com.zhul.erp.modules.lead.constants.LeadConstants;
import com.zhul.erp.modules.lead.dto.LeadConfirmRequest;
import com.zhul.erp.modules.lead.entity.LeadDO;
import com.zhul.erp.modules.lead.entity.LeadMessageDO;
import com.zhul.erp.modules.lead.repository.LeadMapper;
import com.zhul.erp.modules.lead.repository.LeadMessageMapper;
import com.zhul.erp.modules.lead.service.LeadAccess.Viewer;
import com.zhul.erp.modules.lead.support.LeadAutoRules;
import com.zhul.erp.modules.lead.support.LeadFacts;
import com.zhul.erp.modules.masterdata.entity.CustomerDO;
import com.zhul.erp.modules.masterdata.repository.CustomerMapper;
import com.zhul.erp.modules.system.service.LogService;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validator;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.util.StringUtils;

import java.time.LocalDateTime;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * 线索自动处理（openspec lead-auto-process 决策 2、3）：识别事务提交后，在线程池里另起事务，以系统身份走与人工确认相同的建单流程。
 * 没有把握的不处理；没有完成的整体回滚，线索留在待处理并写明原因。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class LeadAutoProcessor implements DisposableBean {

    /** 首次识别完成、所属类别已开启的线索 */
    public record Recognized(int tenantId, Long leadId) {
    }

    private static final String MENU = "线索管理";
    private static final int REASON_MAX = 200;
    /** 系统：不受数据范围限制，处理人记为 0（显示「系统」） */
    private static final Viewer SYSTEM = new Viewer(true, DataScope.all(null));

    private final LeadMapper leadMapper;
    private final LeadMessageMapper messageMapper;
    private final CustomerMapper customerMapper;
    private final OpportunityMapper opportunityMapper;
    private final CustomerInquiryMapper inquiryMapper;
    private final LeadActionService actions;
    private final LeadRecognitionService recognition;
    private final LeadAutoSettings settings;
    private final LeadNotices notices;
    private final LogService logService;
    private final Validator validator;
    private final ObjectMapper objectMapper;
    private final TransactionTemplate tx;

    private final AtomicInteger threadNo = new AtomicInteger();
    private final ThreadPoolExecutor pool = new ThreadPoolExecutor(2, 2, 60, TimeUnit.SECONDS, new ArrayBlockingQueue<>(500), r -> {
        Thread t = new Thread(r, "lead-auto-pool-" + threadNo.incrementAndGet());
        t.setDaemon(true);
        return t;
    });

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onRecognized(Recognized e) {
        try {
            pool.execute(() -> process(e.tenantId(), e.leadId()));
        } catch (RejectedExecutionException ex) {
            log.warn("线索自动处理排队已满，留给人工处理，leadId={}", e.leadId(), ex);
        }
    }

    public void process(int tenantId, Long leadId) {
        TenantContext.runAs(tenantId, () -> {
            try {
                tx.executeWithoutResult(s -> run(leadId));
            } catch (BizException e) {
                fail(leadId, e.getMessage());
            } catch (RuntimeException e) {
                log.error("线索自动处理出错，leadId={}", leadId, e);
                fail(leadId, "系统出错");
            }
        });
    }

    private void run(Long leadId) {
        LeadDO lead = leadMapper.selectById(leadId);
        if (lead == null || lead.getDeletedAt() != null || lead.getStatus() != LeadConstants.STATUS_PENDING) {
            return;
        }
        LeadAutoClass type = LeadAutoClass.of(lead.getSuggestAction(), lead.getLeadType());
        LeadMessageDO message = messageMapper.selectById(lead.getMessageId());
        LeadFacts facts = facts(lead);
        CustomerDO customer = lead.getMatchCustomerId() == null ? null : customerMapper.selectById(lead.getMatchCustomerId());
        long owner = recognition.activeUser(customer == null ? lead.getSuggestOwnerId() : customer.getOwnerId());
        if (!settings.enabled(type) || !LeadAutoRules.confident(type, lead, message, facts, customer, owner)) {
            return;
        }
        if (type == LeadAutoClass.IGNORE) {
            if (actions.ignoreOne(lead, null, null, SYSTEM) == 0) {
                return;
            }
        } else {
            actions.confirm(lead, request(lead, facts), SYSTEM);
        }
        leadMapper.update(null, new LambdaUpdateWrapper<LeadDO>()
                .eq(LeadDO::getId, leadId)
                .set(LeadDO::getAutoClass, type.code())
                .set(LeadDO::getAutoProcessedAt, LocalDateTime.now()));
        LeadDO done = leadMapper.selectById(leadId);
        String docs = docs(done);
        logService.recordOperateLog(MENU, "自动处理线索", Map.of("leadId", leadId), Map.of("leadId", leadId, "类别", type.label(), "单据", docs));
        if (done.getStatus() == LeadConstants.STATUS_CREATED) {
            notices.autoCreated(done, message, type, docs);
        }
    }

    /** 与详情页默认填好的内容相同：识别结果原样提交 */
    private LeadConfirmRequest request(LeadDO lead, LeadFacts facts) {
        LeadConfirmRequest r = new LeadConfirmRequest();
        r.setAction(lead.getSuggestAction());
        r.setCustomerId(lead.getMatchCustomerId());
        r.setOwnerId(lead.getSuggestOwnerId());
        r.setChannel(lead.getChannel());
        r.setDemand(text(lead.getDemandSummary()));
        if (lead.getMatchCustomerId() == null) {
            r.setContactName(LeadAutoRules.contactOf(facts));
            r.setCustomerName(text(LeadFacts.value(facts.getCompany())));
            r.setCountry(text(LeadFacts.value(facts.getCountry())));
            r.setEmail(text(LeadFacts.value(facts.getEmail())));
            r.setPhone(text(LeadFacts.value(facts.getPhone())));
            r.setWhatsapp(text(LeadFacts.value(facts.getWhatsapp())));
            r.setWebsite(text(LeadFacts.value(facts.getWebsite())));
            r.setAddress(text(LeadFacts.value(facts.getAddress())));
        }
        // 接口入参的校验在 Controller 上，这里不经过接口，自己校验
        String invalid = validator.validate(r).stream().map(ConstraintViolation::getMessage).sorted().collect(Collectors.joining("；"));
        if (!invalid.isEmpty()) {
            throw new BizException(invalid);
        }
        return r;
    }

    private void fail(Long leadId, String reason) {
        String text = reason == null ? "系统出错" : reason.length() > REASON_MAX ? reason.substring(0, REASON_MAX) : reason;
        int n = leadMapper.update(null, new LambdaUpdateWrapper<LeadDO>()
                .eq(LeadDO::getId, leadId)
                // 已被人抢先处理的不算失败
                .eq(LeadDO::getStatus, LeadConstants.STATUS_PENDING)
                .set(LeadDO::getAutoFailReason, text));
        if (n > 0) {
            log.warn("线索自动处理没有完成，留给人工处理，leadId={}，原因={}", leadId, text);
            logService.recordOperateLog(MENU, "自动处理线索没有完成", Map.of("leadId", leadId), Map.of("leadId", leadId, "原因", text));
        }
    }

    private String docs(LeadDO lead) {
        OpportunityDO o = lead.getFinalAction() == LeadConstants.ACTION_INQUIRY || lead.getOpportunityId() == null ? null
                : opportunityMapper.selectById(lead.getOpportunityId());
        CustomerInquiryDO i = lead.getCustomerInquiryId() == null ? null : inquiryMapper.selectById(lead.getCustomerInquiryId());
        return Stream.of(o == null ? null : "商机 " + o.getOpportunityCode(), i == null ? null : "询盘 " + i.getInquiryCode())
                .filter(Objects::nonNull).collect(Collectors.joining("、"));
    }

    private LeadFacts facts(LeadDO lead) {
        if (!StringUtils.hasText(lead.getExtracted())) {
            return new LeadFacts();
        }
        try {
            return objectMapper.readValue(lead.getExtracted(), LeadFacts.class);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("线索识别结果读取失败，leadId=" + lead.getId(), e);
        }
    }

    private static String text(String s) {
        return StringUtils.hasText(s) ? s.trim() : null;
    }

    @Override
    public void destroy() {
        pool.shutdown();
    }
}
