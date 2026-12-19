package com.zhul.erp.modules.lead.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.modules.crm.constants.OpportunityConstants;
import com.zhul.erp.modules.crm.entity.OpportunityStageLogDO;
import com.zhul.erp.modules.crm.followup.constants.FollowupConstants;
import com.zhul.erp.modules.crm.followup.entity.CustomerFollowupDO;
import com.zhul.erp.modules.crm.followup.repository.CustomerFollowupMapper;
import com.zhul.erp.modules.crm.repository.OpportunityMapper;
import com.zhul.erp.modules.crm.repository.OpportunityStageLogMapper;
import com.zhul.erp.modules.crm.service.OpportunityService;
import com.zhul.erp.modules.inquiry.customerinquiry.repository.CustomerInquiryMapper;
import com.zhul.erp.modules.inquiry.customerinquiry.service.CustomerInquiryService;
import com.zhul.erp.modules.lead.constants.LeadAutoClass;
import com.zhul.erp.modules.lead.constants.LeadConstants;
import com.zhul.erp.modules.lead.entity.LeadDO;
import com.zhul.erp.modules.lead.repository.LeadMapper;
import com.zhul.erp.modules.lead.support.LeadAutoRules;
import com.zhul.erp.modules.masterdata.repository.CustomerMapper;
import com.zhul.erp.modules.masterdata.service.CustomerService;
import com.zhul.erp.modules.system.service.LogService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

/**
 * 撤销自动处理（openspec lead-auto-process 决策 7）：线索回到待处理；自动建的询盘、商机和新客户在同一事务里作废（软删除），
 * 任一已有后续业务就整体不撤销。撤销后检查这一类要不要自动关闭。
 */
@Service
@RequiredArgsConstructor
public class LeadUndoService {

    private static final Map<String, String> KINDS = Map.of("TASK", "询价任务", "QUOTATION", "报价", "PI", "PI", "ORDER", "销售订单");

    private final LeadAccess access;
    private final LeadMapper leadMapper;
    private final LeadAutoSettings settings;
    private final CustomerInquiryMapper inquiryMapper;
    private final OpportunityMapper opportunityMapper;
    private final OpportunityStageLogMapper stageLogs;
    private final CustomerFollowupMapper followups;
    private final CustomerMapper customerMapper;
    private final CustomerInquiryService inquiryService;
    private final OpportunityService opportunityService;
    private final CustomerService customerService;
    private final LogService logService;

    /** 自动处理后还没撤销的 */
    static boolean auto(LeadDO lead) {
        return lead.getAutoClass() > 0 && lead.getAutoUndoneAt() == null;
    }

    static LocalDateTime deadline(LeadDO lead) {
        return lead.getAutoProcessedAt().plusDays(LeadAutoRules.UNDO_DAYS);
    }

    /** 返回因撤销太多而自动关闭的类别名称，没关闭时为 null */
    @Transactional(rollbackFor = Exception.class)
    public String undo(Long id) {
        LeadDO lead = access.require(id, access.viewer());
        if (!auto(lead)) {
            throw new BizException("这条线索不是自动处理的，或已经撤销，请刷新后再看");
        }
        if (LocalDateTime.now().isAfter(deadline(lead))) {
            throw new BizException("已超过 7 天，不能撤销");
        }
        return apply(lead);
    }

    /** 已有后续业务、不能撤销的原因；可以撤销时为 null */
    String blocked(LeadDO lead) {
        if (lead.getCustomerInquiryId() != null) {
            List<String> kinds = inquiryMapper.selectDownstream(lead.getTenantId(), lead.getCustomerInquiryId()).stream()
                    .map(d -> KINDS.getOrDefault(d.getKind(), "单据")).distinct().toList();
            if (!kinds.isEmpty()) {
                return "询盘已有" + String.join("、", kinds) + "，请在询盘里处理";
            }
        }
        if (!createdCustomer(lead)) {
            return null;
        }
        // 登记和建询盘时的自动推进由系统记录，其余的阶段变动都是人做的
        if (stageLogs.selectCount(new LambdaQueryWrapper<OpportunityStageLogDO>()
                .eq(OpportunityStageLogDO::getOpportunityId, lead.getOpportunityId())
                .notIn(OpportunityStageLogDO::getCreateBy, "sys", OpportunityConstants.OPERATOR_SYSTEM)) > 0) {
            return "商机已有跟进，请在商机里处理";
        }
        boolean otherInquiry = opportunityMapper.selectLinkedInquiries(lead.getTenantId(), lead.getOpportunityId()).stream()
                .anyMatch(i -> !i.getId().equals(lead.getCustomerInquiryId()));
        if (otherInquiry) {
            return "商机已有其他询盘，请在商机里处理";
        }
        if (followups.selectCount(new LambdaQueryWrapper<CustomerFollowupDO>()
                .eq(CustomerFollowupDO::getCustomerId, lead.getCustomerId())
                .eq(CustomerFollowupDO::getRecordType, FollowupConstants.RECORD_USER)
                .isNull(CustomerFollowupDO::getDeletedAt)) > 0) {
            return "客户已有跟进记录，请在客户里处理";
        }
        return null;
    }

    static boolean createdCustomer(LeadDO lead) {
        return lead.getFinalAction() == LeadConstants.ACTION_CUSTOMER_OPPORTUNITY
                || lead.getFinalAction() == LeadConstants.ACTION_CUSTOMER_OPPORTUNITY_INQUIRY;
    }

    /** 恢复自动忽略的线索也走这里，照样计入撤销比例 */
    String apply(LeadDO lead) {
        if (createdCustomer(lead)) {
            customerMapper.lockById(lead.getCustomerId());
        }
        String blocked = blocked(lead);
        if (blocked != null) {
            throw new BizException(blocked);
        }
        LocalDateTime now = LocalDateTime.now();
        int n = leadMapper.update(null, LeadActionService.reopened(lead.getId(), 0)
                .eq(LeadDO::getStatus, lead.getStatus())
                .isNull(LeadDO::getAutoUndoneAt)
                .set(LeadDO::getAutoUndoneAt, now)
                .set(LeadDO::getCustomerId, null)
                .set(LeadDO::getOpportunityId, null)
                .set(LeadDO::getCustomerInquiryId, null)
                .set(LeadDO::getCustomerChanged, 0)
                .set(LeadDO::getOwnerChanged, 0));
        if (n == 0) {
            throw new BizException("这条线索已经撤销，请刷新后再看");
        }
        if (lead.getCustomerInquiryId() != null) {
            inquiryService.deleteFromLead(lead.getCustomerInquiryId());
        }
        if (createdCustomer(lead)) {
            opportunityService.deleteFromLead(lead.getOpportunityId());
            customerService.deleteFromLead(lead.getCustomerId());
        }
        LeadAutoClass type = LeadAutoClass.of(lead.getAutoClass());
        logService.recordOperateLog("线索管理", "撤销自动处理", Map.of("leadId", lead.getId(), "类别", type.label()), Map.of("leadId", lead.getId()));
        return settings.stopIfUndoneTooMany(type) ? type.label() : null;
    }
}
