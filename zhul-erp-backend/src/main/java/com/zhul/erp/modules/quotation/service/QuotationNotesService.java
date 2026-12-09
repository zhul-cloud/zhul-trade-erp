package com.zhul.erp.modules.quotation.service;

import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.security.SecurityUtils;
import com.zhul.erp.modules.attachment.dto.AttachmentVO;
import com.zhul.erp.modules.attachment.service.AttachmentService;
import com.zhul.erp.modules.quotation.constants.QuotationConstants;
import com.zhul.erp.modules.quotation.entity.QuotationDO;
import com.zhul.erp.modules.quotation.repository.QuotationMapper;
import com.zhul.erp.modules.quotation.support.QuotationStore;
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
 * 报价单的内部备注与附件（openspec quote-pi-inquiry-docs）：整张报价单一份，不随版本复制、不参与版本对比，
 * 不进文字报价、导出、预览与 PDF。能看到报价单的人能看，能编辑的人任何版本状态下都能改，已作废的只读。
 * 只写内部备注与附件，不动报价单的状态、版本与金额；事务边界在本服务的每个方法。
 */
@Service
@RequiredArgsConstructor
public class QuotationNotesService {

    private static final int REMARK_MAX = 500;

    private final QuotationStore store;
    private final QuotationMapper quotationMapper;
    private final AttachmentService attachments;
    private final LogService logService;

    /** 已作废的报价单只读，其余状态都能改（发送后补客户签回件是主要场景） */
    public static boolean editable(QuotationDO q) {
        return q.getStatus() != QuotationConstants.STATUS_VOID;
    }

    public List<AttachmentVO> files(Long id) {
        return attachments.listOf(AttachmentService.QUOTATION, id);
    }

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public DocNotesVO saveInternalRemark(Long id, String remark) {
        QuotationDO q = lockEditable(id);
        String text = remark == null ? "" : remark.trim();
        if (text.length() > REMARK_MAX) {
            throw new BizException("内部备注最多 " + REMARK_MAX + " 字");
        }
        String before = Objects.requireNonNullElse(q.getInternalRemark(), "");
        if (!before.equals(text)) {
            // 条件更新只写这一列：实体上有 ALWAYS 策略的列，传实体会把它们写成空
            quotationMapper.update(null, new LambdaUpdateWrapper<QuotationDO>()
                    .eq(QuotationDO::getId, id)
                    .set(QuotationDO::getInternalRemark, text)
                    .set(QuotationDO::getUpdateTime, LocalDateTime.now())
                    .set(QuotationDO::getUpdateBy, SecurityUtils.getCurrentUsername()));
            logService.recordOperateLog(QuotationConstants.MENU, "修改内部备注",
                    Map.of("quotationNo", q.getQuotationNo(), "internalRemark", before),
                    Map.of("quotationNo", q.getQuotationNo(), "internalRemark", text));
        }
        return notes(id);
    }

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public DocNotesVO attach(Long id, List<Long> ids) {
        QuotationDO q = lockEditable(id);
        attachments.attach(AttachmentService.QUOTATION, id, ids);
        logService.recordOperateLog(QuotationConstants.MENU, "上传附件", null,
                Map.of("quotationNo", q.getQuotationNo(), "count", ids.size()));
        return notes(id);
    }

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public DocNotesVO removeAttachment(Long id, Long attachmentId) {
        QuotationDO q = lockEditable(id);
        attachments.remove(AttachmentService.QUOTATION, id, attachmentId);
        logService.recordOperateLog(QuotationConstants.MENU, "删除附件",
                Map.of("quotationNo", q.getQuotationNo(), "attachmentId", attachmentId), null);
        return notes(id);
    }

    private DocNotesVO notes(Long id) {
        QuotationDO q = store.visible(id);
        return DocNotesVO.of(q.getInternalRemark(), files(id), editable(q));
    }

    /** 锁住报价单行后再读，与状态变更串行：作废之后不能再改 */
    private QuotationDO lockEditable(Long id) {
        store.visible(id);
        quotationMapper.lockById(id);
        QuotationDO q = store.visible(id);
        if (!editable(q)) {
            throw new BizException("报价单已作废，备注与附件不能再改");
        }
        return q;
    }
}
