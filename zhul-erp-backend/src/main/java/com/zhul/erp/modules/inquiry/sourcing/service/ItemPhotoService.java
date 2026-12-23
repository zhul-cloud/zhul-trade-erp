package com.zhul.erp.modules.inquiry.sourcing.service;

import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.utils.MigratedGuard;
import com.zhul.erp.modules.attachment.dto.AttachmentVO;
import com.zhul.erp.modules.attachment.entity.BizAttachmentDO;
import com.zhul.erp.modules.attachment.service.AttachmentService;
import com.zhul.erp.modules.inquiry.constants.InquiryConstants;
import com.zhul.erp.modules.inquiry.customerinquiry.entity.CustomerInquiryDO;
import com.zhul.erp.modules.inquiry.customerinquiry.repository.CustomerInquiryMapper;
import com.zhul.erp.modules.inquiry.item.entity.InquiryItemDO;
import com.zhul.erp.modules.inquiry.item.repository.InquiryItemMapper;
import com.zhul.erp.modules.inquiry.sourcing.entity.SourcingTaskDO;
import com.zhul.erp.modules.inquiry.sourcing.service.impl.SourcingProgress;
import com.zhul.erp.modules.inquiry.sourcing.support.SourcingNotices;
import com.zhul.erp.modules.inquiry.sourcing.support.TaskTrail;
import com.zhul.erp.modules.inquiry.support.CurrentUserResolver;
import com.zhul.erp.modules.media.service.MediaIndexer;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * 型号实物图（spec inquiry/sourcing-quote「上传型号实物图」）：挂在询盘型号上，与回价分开，
 * 型号报给客户后仍可补传；不改价格、回价附件与任务状态。
 */
@Service
@RequiredArgsConstructor
public class ItemPhotoService {

    private static final int MAX = AttachmentService.MAX_PER_OWNER.get(AttachmentService.SOURCING_PHOTO);

    private final MyTaskService myTasks;
    private final InquiryItemMapper itemMapper;
    private final CustomerInquiryMapper inquiryMapper;
    private final AttachmentService attachments;
    private final MediaIndexer media;
    private final SourcingProgress progress;
    private final TaskTrail trail;
    private final SourcingNotices notices;
    private final CurrentUserResolver currentUser;

    /** 能否上传、删除：型号已回价，询盘没有取消，不是历史迁移的任务 */
    public static boolean editable(SourcingTaskDO task, InquiryItemDO item, CustomerInquiryDO inquiry) {
        return Objects.equals(item.getQuoteStatus(), InquiryConstants.ITEM_PRICED) && !MigratedGuard.isMigrated(task.getMigrated())
                && inquiry != null && inquiry.getStatus() != InquiryConstants.STATUS_CANCELLED;
    }

    /** 把上传好的图片挂到型号上，返回这个型号的全部实物图 */
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public List<AttachmentVO> add(Long taskId, Long itemId, List<Long> attachmentIds) {
        Target t = requireEditable(taskId, itemId);
        List<Long> ids = attachmentIds.stream().filter(Objects::nonNull).distinct().toList();
        attachments.attach(AttachmentService.SOURCING_PHOTO, itemId, ids, MAX, "每个型号最多 " + MAX + " 张实物图");
        index(t);
        trail.record(t.task(), t.task().getStatus(), t.task().getStatus(), "上传实物图",
                t.item().getConfirmedModel() + "，" + ids.size() + " 张");
        notices.photosUploaded(t.inquiry(), t.item());
        return attachments.listOf(AttachmentService.SOURCING_PHOTO, itemId);
    }

    /** 只能删除自己上传的；素材库同时移出 */
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public List<AttachmentVO> remove(Long taskId, Long itemId, Long attachmentId) {
        Target t = requireEditable(taskId, itemId);
        BizAttachmentDO a = attachments.require(attachmentId);
        if (!Objects.equals(a.getUploadedBy(), currentUser.resolve())) {
            throw new BizException("只能删除自己上传的实物图");
        }
        attachments.remove(AttachmentService.SOURCING_PHOTO, itemId, attachmentId);
        index(t);
        trail.record(t.task(), t.task().getStatus(), t.task().getStatus(), "删除实物图", t.item().getConfirmedModel());
        return attachments.listOf(AttachmentService.SOURCING_PHOTO, itemId);
    }

    private record Target(SourcingTaskDO task, InquiryItemDO item, CustomerInquiryDO inquiry) {
    }

    /** 锁询盘单后再判断，避免与取消询盘、撤回回价交错 */
    private Target requireEditable(Long taskId, Long itemId) {
        SourcingTaskDO task = myTasks.myTask(taskId);
        MigratedGuard.requireEditable(task.getMigrated());
        progress.lock(task.getCustomerInquiryId());
        CustomerInquiryDO inquiry = inquiryMapper.selectById(task.getCustomerInquiryId());
        InquiryItemDO item = itemMapper.selectById(itemId);
        if (item == null || item.getDeletedAt() != null || !Objects.equals(item.getSourcingTaskId(), taskId)) {
            throw new BizException("型号不在这个询价任务里");
        }
        if (!editable(task, item, inquiry)) {
            throw new BizException(inquiry == null || inquiry.getStatus() == InquiryConstants.STATUS_CANCELLED
                    ? "询盘单已取消，不能修改实物图" : "型号回价后才能上传实物图");
        }
        return new Target(task, item, inquiry);
    }

    private void index(Target t) {
        media.indexSourcingPhotos(t.item().getTenantId(), Map.of(t.item().getId(),
                new MediaIndexer.ModelRef(t.item().getBrand(), t.item().getConfirmedModel())));
    }
}
