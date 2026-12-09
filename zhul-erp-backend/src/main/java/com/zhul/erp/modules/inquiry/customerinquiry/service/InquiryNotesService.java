package com.zhul.erp.modules.inquiry.customerinquiry.service;

import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.utils.MigratedGuard;
import com.zhul.erp.framework.security.DataScopeResolver;
import com.zhul.erp.framework.security.SecurityUtils;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.attachment.dto.AttachmentVO;
import com.zhul.erp.modules.attachment.service.AttachmentService;
import com.zhul.erp.modules.inquiry.customerinquiry.entity.CustomerInquiryDO;
import com.zhul.erp.modules.inquiry.customerinquiry.repository.CustomerInquiryMapper;
import com.zhul.erp.modules.system.doclog.DocNotesVO;
import com.zhul.erp.modules.system.service.LogService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * 询盘单的备注与补充附件（openspec quote-pi-inquiry-docs）：备注用询盘单现有的备注（只在系统内显示）；
 * 补充附件存业务附件表（归属 CUSTOMER_INQUIRY），与录入、追加时的原始附件（customer_inquiry_attachment）分开，
 * 不参与 AI 解析、不触发重新解析，也不计入询盘大附件的大小合计。能看到询盘单的人能看，历史迁移的只读。
 * 只写备注与附件，不动询盘的状态、型号与解析；事务边界在本服务的每个方法。
 */
@Service
@RequiredArgsConstructor
public class InquiryNotesService {

    private static final int REMARK_MAX = 500;
    private static final String MENU = "询盘单";

    private final CustomerInquiryMapper inquiryMapper;
    private final AttachmentService attachments;
    private final DataScopeResolver dataScopeResolver;
    private final LogService logService;

    /** 历史迁移的询盘单只读 */
    public static boolean editable(CustomerInquiryDO inquiry) {
        return !MigratedGuard.isMigrated(inquiry.getMigrated());
    }

    public List<AttachmentVO> files(Long id) {
        return attachments.listOf(AttachmentService.CUSTOMER_INQUIRY, id);
    }

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public DocNotesVO saveRemark(Long id, String remark) {
        CustomerInquiryDO inquiry = lockEditable(id);
        String text = remark == null ? "" : remark.trim();
        if (text.length() > REMARK_MAX) {
            throw new BizException("备注最多 " + REMARK_MAX + " 字");
        }
        String before = Objects.requireNonNullElse(inquiry.getRemark(), "");
        if (!before.equals(text)) {
            inquiryMapper.update(null, new LambdaUpdateWrapper<CustomerInquiryDO>()
                    .eq(CustomerInquiryDO::getId, id)
                    .set(CustomerInquiryDO::getRemark, text)
                    .set(CustomerInquiryDO::getUpdateTime, LocalDateTime.now())
                    .set(CustomerInquiryDO::getUpdateBy, SecurityUtils.getCurrentUsername()));
            logService.recordOperateLog(MENU, "修改备注", Map.of("inquiryCode", inquiry.getInquiryCode(), "备注", before),
                    Map.of("inquiryCode", inquiry.getInquiryCode(), "备注", text));
        }
        return notes(id);
    }

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public DocNotesVO attach(Long id, List<Long> ids) {
        CustomerInquiryDO inquiry = lockEditable(id);
        attachments.attach(AttachmentService.CUSTOMER_INQUIRY, id, ids);
        logService.recordOperateLog(MENU, "上传补充附件", null, Map.of("inquiryCode", inquiry.getInquiryCode(), "count", ids.size()));
        return notes(id);
    }

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public DocNotesVO removeAttachment(Long id, Long attachmentId) {
        CustomerInquiryDO inquiry = lockEditable(id);
        attachments.remove(AttachmentService.CUSTOMER_INQUIRY, id, attachmentId);
        logService.recordOperateLog(MENU, "删除补充附件",
                Map.of("inquiryCode", inquiry.getInquiryCode(), "attachmentId", attachmentId), null);
        return notes(id);
    }

    private DocNotesVO notes(Long id) {
        CustomerInquiryDO inquiry = visible(id);
        return DocNotesVO.of(inquiry.getRemark(), files(id), editable(inquiry));
    }

    /** 与询盘详情一致：本租户、负责人在当前用户的数据范围内 */
    private CustomerInquiryDO visible(Long id) {
        CustomerInquiryDO inquiry = id == null ? null : inquiryMapper.selectById(id);
        Integer tenantId = TenantContext.getTenantId();
        if (inquiry == null || inquiry.getDeletedAt() != null || !Objects.equals(inquiry.getTenantId(), tenantId == null ? 0 : tenantId)
                || !dataScopeResolver.current().canSee(inquiry.getOwnerId())) {
            throw new BizException("询盘单不存在");
        }
        return inquiry;
    }

    private CustomerInquiryDO lockEditable(Long id) {
        visible(id);
        inquiryMapper.lockById(id);
        CustomerInquiryDO inquiry = visible(id);
        MigratedGuard.requireEditable(inquiry.getMigrated());
        return inquiry;
    }
}
