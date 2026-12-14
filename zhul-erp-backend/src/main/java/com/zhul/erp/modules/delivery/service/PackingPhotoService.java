package com.zhul.erp.modules.delivery.service;

import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.modules.delivery.dto.PackingPhotoRequest;
import com.zhul.erp.modules.delivery.dto.ShippingDetailVO;
import com.zhul.erp.modules.delivery.support.DeliveryConstants;
import com.zhul.erp.modules.logistics.entity.OutboundOrderDO;
import com.zhul.erp.modules.logistics.service.OutboundService;
import com.zhul.erp.modules.system.constants.DocumentType;
import com.zhul.erp.modules.system.doclog.DocLogs;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/** 业务员在发货清单抽屉里上传、归箱、删除箱照（不拦导出，见决策 7） */
@Service
@RequiredArgsConstructor
public class PackingPhotoService {

    private final DeliveryService delivery;
    private final PackingPhotos photos;
    private final OutboundService outbounds;
    private final DocLogs docLogs;

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public ShippingDetailVO assign(Long outboundId, PackingPhotoRequest req) {
        List<OutboundOrderDO> group = lockGroup(outboundId);
        int slot = req.getSlot();
        if (slot == DeliveryConstants.SLOT_BOX && req.getBoxNo() == null) {
            throw new BizException("请选择第几箱");
        }
        photos.assign(group, req.getAttachmentIds(), slot, req.getBoxNo());
        String where = slot == DeliveryConstants.SLOT_BOX ? "第 " + req.getBoxNo() + " 箱箱照"
                : slot == DeliveryConstants.SLOT_GROUP ? "整批合照" : "未归箱";
        docLogs.add(DocumentType.OB, group.get(0).getId(), "整理箱照", req.getAttachmentIds().size() + " 张归到" + where);
        return delivery.shipping(outboundId);
    }

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public ShippingDetailVO remove(Long outboundId, Long attachmentId) {
        List<OutboundOrderDO> group = lockGroup(outboundId);
        photos.remove(group, attachmentId);
        docLogs.add(DocumentType.OB, group.get(0).getId(), "删除箱照", "1 张");
        return delivery.shipping(outboundId);
    }

    /** 与仓库重新打包互斥：按 ID 顺序锁住整组，锁后再按数据范围确认 */
    private List<OutboundOrderDO> lockGroup(Long outboundId) {
        List<OutboundOrderDO> group = delivery.visibleGroup(outboundId);
        group.forEach(o -> outbounds.lock(o.getId()));
        return delivery.visibleGroup(outboundId);
    }
}
