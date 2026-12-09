package com.zhul.erp.modules.sales.service;

import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.security.PermissionChecker;
import com.zhul.erp.framework.security.SecurityUtils;
import com.zhul.erp.modules.attachment.dto.AttachmentVO;
import com.zhul.erp.modules.attachment.service.AttachmentService;
import com.zhul.erp.modules.sales.constants.SalesConstants;
import com.zhul.erp.modules.sales.entity.ProformaInvoiceDO;
import com.zhul.erp.modules.sales.repository.ProformaInvoiceMapper;
import com.zhul.erp.modules.sales.support.PiStore;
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
 * PI 的内部备注与附件（openspec quote-pi-inquiry-docs）：整张 PI 一份，不随版本复制、不参与版本对比，不进导出、预览与 PDF。
 * 能看到 PI 的人能看；有 PI 菜单的人可以改（已发送、已收款、已关闭的也可以），已作废的只读。
 * 只写内部备注与附件，不动 PI 的状态、版本、金额与收款；事务边界在本服务的每个方法。
 */
@Service
@RequiredArgsConstructor
public class PiNotesService {

    private static final int REMARK_MAX = 500;
    private static final String MENU_PATH = "/sales/pi";

    private final PiStore store;
    private final ProformaInvoiceMapper piMapper;
    private final AttachmentService attachments;
    private final PermissionChecker perm;
    private final LogService logService;

    /** 已作废的只读；收款台打开 PI 详情的人（没有 PI 菜单）只能看 */
    public boolean editable(ProformaInvoiceDO pi) {
        return pi.getStatus() != SalesConstants.PI_VOID && perm.canAccessMenu(MENU_PATH);
    }

    public List<AttachmentVO> files(Long id) {
        return attachments.listOf(AttachmentService.PI, id);
    }

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public DocNotesVO saveInternalRemark(Long id, String remark) {
        ProformaInvoiceDO pi = lockEditable(id);
        String text = remark == null ? "" : remark.trim();
        if (text.length() > REMARK_MAX) {
            throw new BizException("内部备注最多 " + REMARK_MAX + " 字");
        }
        String before = Objects.requireNonNullElse(pi.getInternalRemark(), "");
        if (!before.equals(text)) {
            // 条件更新只写这一列：实体上有 ALWAYS 策略的列，传实体会把它们写成空
            piMapper.update(null, new LambdaUpdateWrapper<ProformaInvoiceDO>()
                    .eq(ProformaInvoiceDO::getId, id)
                    .set(ProformaInvoiceDO::getInternalRemark, text)
                    .set(ProformaInvoiceDO::getUpdateTime, LocalDateTime.now())
                    .set(ProformaInvoiceDO::getUpdateBy, SecurityUtils.getCurrentUsername()));
            logService.recordOperateLog(SalesConstants.MENU_PI, "修改内部备注",
                    Map.of("piNo", pi.getPiNo(), "internalRemark", before), Map.of("piNo", pi.getPiNo(), "internalRemark", text));
        }
        return notes(id);
    }

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public DocNotesVO attach(Long id, List<Long> ids) {
        ProformaInvoiceDO pi = lockEditable(id);
        attachments.attach(AttachmentService.PI, id, ids);
        logService.recordOperateLog(SalesConstants.MENU_PI, "上传附件", null, Map.of("piNo", pi.getPiNo(), "count", ids.size()));
        return notes(id);
    }

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public DocNotesVO removeAttachment(Long id, Long attachmentId) {
        ProformaInvoiceDO pi = lockEditable(id);
        attachments.remove(AttachmentService.PI, id, attachmentId);
        logService.recordOperateLog(SalesConstants.MENU_PI, "删除附件",
                Map.of("piNo", pi.getPiNo(), "attachmentId", attachmentId), null);
        return notes(id);
    }

    private DocNotesVO notes(Long id) {
        ProformaInvoiceDO pi = store.visible(id);
        return DocNotesVO.of(pi.getInternalRemark(), files(id), editable(pi));
    }

    /** 锁住 PI 行后再读，与作废串行：作废之后不能再改 */
    private ProformaInvoiceDO lockEditable(Long id) {
        ProformaInvoiceDO pi = store.lockVisible(id);
        if (pi.getStatus() == SalesConstants.PI_VOID) {
            throw new BizException("PI 已作废，备注与附件不能再改");
        }
        return pi;
    }
}
