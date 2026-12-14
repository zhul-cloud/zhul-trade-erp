package com.zhul.erp.modules.delivery.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.modules.attachment.entity.BizAttachmentDO;
import com.zhul.erp.modules.attachment.repository.BizAttachmentMapper;
import com.zhul.erp.modules.attachment.service.AttachmentService;
import com.zhul.erp.modules.delivery.dto.PhotoVO;
import com.zhul.erp.modules.delivery.entity.PackingPhotoSlotDO;
import com.zhul.erp.modules.delivery.repository.PackingPhotoSlotMapper;
import com.zhul.erp.modules.delivery.support.DeliveryConstants;
import com.zhul.erp.modules.logistics.entity.OutboundBoxDO;
import com.zhul.erp.modules.logistics.entity.OutboundBoxItemDO;
import com.zhul.erp.modules.logistics.entity.OutboundOrderDO;
import com.zhul.erp.modules.logistics.entity.OutboundOrderItemDO;
import com.zhul.erp.modules.logistics.repository.OutboundOrderItemMapper;
import com.zhul.erp.modules.logistics.repository.OutboundOrderMapper;
import com.zhul.erp.modules.logistics.support.OutboundBoxes;
import com.zhul.erp.modules.media.dto.AttachmentModelsRequest;
import com.zhul.erp.modules.media.dto.ModelRefRequest;
import com.zhul.erp.modules.media.service.MediaIndexer;
import com.zhul.erp.modules.sales.support.PiStore;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.stream.Collectors;

/**
 * 打包照片归箱（决策 7）：照片仍是挂在出库单（合并打包为组内第一张）上的打包照片，packing_photo_slot 记它是哪一箱的箱照
 * 或整批合照，没有记录的为「未归箱」。箱照进素材库只标这一箱里的型号，合照与未归箱的标全部型号。
 * <p>
 * 重新打包时按箱子的内容比对：同一箱号的尺寸、重量、箱内型号与数量都没变的，箱照保留；变了的箱照回到未归箱。
 * 拆开合并打包时整组的归箱都清掉。
 */
@Component
@RequiredArgsConstructor
public class PackingPhotos {

    private final PackingPhotoSlotMapper slotMapper;
    private final BizAttachmentMapper attachmentMapper;
    private final AttachmentService attachments;
    private final MediaIndexer media;
    private final OutboundBoxes outboundBoxes;
    private final OutboundOrderMapper outboundMapper;
    private final OutboundOrderItemMapper outboundItemMapper;

    /** 列表用：有箱照的箱号、合照张数、未归箱张数 */
    public record Summary(Set<Integer> boxesWithPhoto, int group, int unassigned) {
        static final Summary EMPTY = new Summary(Set.of(), 0, 0);
    }

    /** 抽屉用：箱号 → 箱照、合照、未归箱 */
    public record Photos(Map<Integer, List<PhotoVO>> boxes, List<PhotoVO> group, List<PhotoVO> unassigned) {
    }

    public Map<Long, Summary> summaries(Collection<Long> anchorIds) {
        if (anchorIds.isEmpty()) {
            return Map.of();
        }
        Map<Long, List<BizAttachmentDO>> files = images(anchorIds);
        Map<Long, PackingPhotoSlotDO> slots = slotsOf(files.values().stream().flatMap(List::stream).map(BizAttachmentDO::getId).toList());
        Map<Long, Summary> out = new HashMap<>();
        files.forEach((anchor, list) -> {
            Set<Integer> boxes = new HashSet<>();
            int group = 0;
            int unassigned = 0;
            for (BizAttachmentDO a : list) {
                PackingPhotoSlotDO s = slots.get(a.getId());
                if (s == null) {
                    unassigned++;
                } else if (s.getSlot() == DeliveryConstants.SLOT_GROUP) {
                    group++;
                } else {
                    boxes.add(s.getBoxNo());
                }
            }
            out.put(anchor, new Summary(boxes, group, unassigned));
        });
        return out;
    }

    public Photos photosOf(Long anchorId) {
        List<BizAttachmentDO> list = images(List.of(anchorId)).getOrDefault(anchorId, List.of());
        Map<Long, PackingPhotoSlotDO> slots = slotsOf(list.stream().map(BizAttachmentDO::getId).toList());
        Map<Integer, List<PhotoVO>> boxes = new TreeMap<>();
        List<PhotoVO> group = new ArrayList<>();
        List<PhotoVO> unassigned = new ArrayList<>();
        for (BizAttachmentDO a : list) {
            PackingPhotoSlotDO s = slots.get(a.getId());
            PhotoVO p = new PhotoVO();
            p.setAttachmentId(a.getId());
            p.setFileName(a.getFileName());
            p.setUrl(attachments.link(a, false).url());
            if (s == null) {
                unassigned.add(p);
            } else if (s.getSlot() == DeliveryConstants.SLOT_GROUP) {
                p.setSlot(DeliveryConstants.SLOT_GROUP);
                group.add(p);
            } else {
                p.setSlot(DeliveryConstants.SLOT_BOX);
                p.setBoxNo(s.getBoxNo());
                boxes.computeIfAbsent(s.getBoxNo(), k -> new ArrayList<>()).add(p);
            }
        }
        return new Photos(boxes, group, unassigned);
    }

    /**
     * 把照片归到某一箱、合照或未归箱：新上传的先挂到出库单（组）上（受打包照片数量上限约束），再记归属、重新标型号
     */
    public void assign(List<OutboundOrderDO> group, List<Long> attachmentIds, int slot, Integer boxNo) {
        OutboundOrderDO anchor = group.get(0);
        Map<Integer, OutboundBoxDO> boxes = boxesOf(anchor);
        if (slot == DeliveryConstants.SLOT_BOX && (boxNo == null || !boxes.containsKey(boxNo))) {
            throw new BizException("没有第 " + boxNo + " 箱，请刷新后重试");
        }
        List<Long> ids = attachmentIds.stream().filter(Objects::nonNull).distinct().toList();
        attachments.attach(AttachmentService.PACKING, anchor.getId(), ids);
        for (BizAttachmentDO a : attachmentMapper.selectBatchIds(ids)) {
            if (a.getKind() == null || a.getKind() != AttachmentService.IMAGE) {
                throw new BizException("箱照只能是图片");
            }
        }
        // 归属表按附件唯一：删过的行复用，免得撞唯一键
        Map<Long, PackingPhotoSlotDO> existing = slotMapper.selectList(new LambdaQueryWrapper<PackingPhotoSlotDO>()
                        .eq(PackingPhotoSlotDO::getTenantId, PiStore.tenantId())
                        .in(PackingPhotoSlotDO::getAttachmentId, ids))
                .stream().collect(Collectors.toMap(PackingPhotoSlotDO::getAttachmentId, x -> x, (a, b) -> a));
        for (Long id : ids) {
            PackingPhotoSlotDO s = existing.get(id);
            if (slot == 0) {
                if (s != null && s.getDeletedAt() == null) {
                    softDelete(s);
                }
                continue;
            }
            Integer no = slot == DeliveryConstants.SLOT_BOX ? boxNo : null;
            if (s == null) {
                s = new PackingPhotoSlotDO();
                s.setTenantId(PiStore.tenantId());
                s.setAttachmentId(id);
                s.setOutboundId(anchor.getId());
                s.setSlot(slot);
                s.setBoxNo(no);
                slotMapper.insert(s);
            } else {
                slotMapper.update(null, new LambdaUpdateWrapper<PackingPhotoSlotDO>()
                        .set(PackingPhotoSlotDO::getOutboundId, anchor.getId())
                        .set(PackingPhotoSlotDO::getSlot, slot)
                        .set(PackingPhotoSlotDO::getBoxNo, no)
                        .set(PackingPhotoSlotDO::getDeletedAt, null)
                        .set(PackingPhotoSlotDO::getUpdateTime, LocalDateTime.now())
                        .eq(PackingPhotoSlotDO::getId, s.getId()));
            }
        }
        retag(group, boxes, Set.copyOf(ids));
    }

    /** 删除一张打包照片（软删除），它的归箱一并去掉 */
    public void remove(List<OutboundOrderDO> group, Long attachmentId) {
        OutboundOrderDO anchor = group.get(0);
        attachments.remove(AttachmentService.PACKING, anchor.getId(), attachmentId);
        PackingPhotoSlotDO s = slotsOf(List.of(attachmentId)).get(attachmentId);
        if (s != null) {
            softDelete(s);
        }
        retag(group, boxesOf(anchor), Set.of());
    }

    // ---------------------------------------------------------------- 重新打包、拆开

    /** 箱号 → 箱子内容的签名（尺寸、重量、箱内出库行与数量）；重新打包前取一次，打包后交给 {@link #afterRepack} 比对 */
    public Map<Integer, String> signatures(OutboundOrderDO anchor) {
        Map<Integer, OutboundBoxDO> boxes = boxesOf(anchor);
        Map<Long, List<OutboundBoxItemDO>> contents = outboundBoxes.contents(boxes.values().stream().map(OutboundBoxDO::getId).toList());
        Map<Integer, String> out = new HashMap<>();
        boxes.forEach((no, b) -> out.put(no, b.getLength() + "x" + b.getWidth() + "x" + b.getHeight() + "|" + b.getGrossWeight()
                + "|" + b.getNetWeight() + "|" + contents.getOrDefault(b.getId(), List.of()).stream()
                .map(x -> x.getOutboundItemId() + ":" + x.getQuantity()).sorted().collect(Collectors.joining(","))));
        return out;
    }

    /** 重新打包后：内容变了或已不存在的箱子，它的箱照回到未归箱并改标全部型号；没变的箱照保留并按箱内型号重新标注 */
    public void afterRepack(Long anchorId, Map<Integer, String> before) {
        OutboundOrderDO anchor = outboundMapper.selectById(anchorId);
        if (anchor == null) {
            return;
        }
        List<OutboundOrderDO> group = groupOf(anchor);
        Map<Integer, String> after = signatures(anchor);
        Set<Long> dropped = new HashSet<>();
        for (PackingPhotoSlotDO s : slotRows(anchorId)) {
            if (s.getSlot() != DeliveryConstants.SLOT_BOX) {
                continue;
            }
            String now = after.get(s.getBoxNo());
            if (now == null || !now.equals(before.get(s.getBoxNo()))) {
                softDelete(s);
                dropped.add(s.getAttachmentId());
            }
        }
        retag(group, boxesOf(anchor), dropped);
    }

    /** 拆开合并打包：箱子作废，整组的归箱都清掉（照片仍挂在原来的单上，为未归箱） */
    public void clear(Long anchorId) {
        slotRows(anchorId).forEach(this::softDelete);
    }

    // ---------------------------------------------------------------- 内部

    /**
     * 按归箱重新标型号：箱照标这一箱的型号；合照、刚改为未归箱的（changed 里没有归箱的）标全部型号；
     * 其余未归箱的照片沿用已有标注（仓库打包时可能手动标过）
     */
    private void retag(List<OutboundOrderDO> group, Map<Integer, OutboundBoxDO> boxes, Set<Long> changed) {
        OutboundOrderDO anchor = group.get(0);
        List<OutboundOrderItemDO> items = outboundItemMapper.selectList(new LambdaQueryWrapper<OutboundOrderItemDO>()
                .in(OutboundOrderItemDO::getOutboundId, group.stream().map(OutboundOrderDO::getId).toList())
                .isNull(OutboundOrderItemDO::getDeletedAt));
        if (items.isEmpty()) {
            return;
        }
        Map<Long, OutboundOrderItemDO> byId = items.stream().collect(Collectors.toMap(OutboundOrderItemDO::getId, x -> x));
        List<MediaIndexer.ModelRef> all = items.stream().map(i -> new MediaIndexer.ModelRef(i.getBrand(), i.getModel())).toList();
        Map<Long, List<OutboundBoxItemDO>> contents = outboundBoxes.contents(boxes.values().stream().map(OutboundBoxDO::getId).toList());
        List<BizAttachmentDO> files = images(List.of(anchor.getId())).getOrDefault(anchor.getId(), List.of());
        Map<Long, PackingPhotoSlotDO> slots = slotsOf(files.stream().map(BizAttachmentDO::getId).toList());
        List<AttachmentModelsRequest> tags = new ArrayList<>();
        for (BizAttachmentDO a : files) {
            PackingPhotoSlotDO s = slots.get(a.getId());
            List<MediaIndexer.ModelRef> models;
            if (s != null && s.getSlot() == DeliveryConstants.SLOT_BOX && boxes.containsKey(s.getBoxNo())) {
                models = contents.getOrDefault(boxes.get(s.getBoxNo()).getId(), List.of()).stream()
                        .map(x -> byId.get(x.getOutboundItemId())).filter(Objects::nonNull)
                        .map(i -> new MediaIndexer.ModelRef(i.getBrand(), i.getModel())).toList();
            } else if (s != null || changed.contains(a.getId())) {
                models = all;
            } else {
                continue;
            }
            if (models.isEmpty()) {
                continue;
            }
            AttachmentModelsRequest t = new AttachmentModelsRequest();
            t.setAttachmentId(a.getId());
            Map<String, ModelRefRequest> unique = new LinkedHashMap<>();
            for (MediaIndexer.ModelRef m : models) {
                ModelRefRequest r = new ModelRefRequest();
                r.setBrand(m.brand());
                r.setModel(m.model());
                unique.putIfAbsent(MediaIndexer.key(m.brand(), m.model()), r);
            }
            t.setModels(new ArrayList<>(unique.values()));
            tags.add(t);
        }
        media.indexDocument(AttachmentService.PACKING, anchor.getId(), anchor.getTenantId(), all, tags);
    }

    private List<OutboundOrderDO> groupOf(OutboundOrderDO anchor) {
        if (anchor.getPackId() == null) {
            return List.of(anchor);
        }
        return outboundMapper.selectList(new LambdaQueryWrapper<OutboundOrderDO>()
                .eq(OutboundOrderDO::getPackId, anchor.getPackId())
                .isNull(OutboundOrderDO::getDeletedAt)
                .orderByAsc(OutboundOrderDO::getId));
    }

    private Map<Integer, OutboundBoxDO> boxesOf(OutboundOrderDO anchor) {
        return outboundBoxes.byOutbound(List.of(anchor)).getOrDefault(anchor.getId(), List.of()).stream()
                .collect(Collectors.toMap(OutboundBoxDO::getBoxNo, b -> b, (a, b) -> a, TreeMap::new));
    }

    private Map<Long, List<BizAttachmentDO>> images(Collection<Long> anchorIds) {
        if (anchorIds.isEmpty()) {
            return Map.of();
        }
        return attachmentMapper.selectList(new LambdaQueryWrapper<BizAttachmentDO>()
                        .eq(BizAttachmentDO::getTenantId, PiStore.tenantId())
                        .eq(BizAttachmentDO::getOwnerType, AttachmentService.PACKING)
                        .in(BizAttachmentDO::getOwnerId, anchorIds)
                        .eq(BizAttachmentDO::getKind, AttachmentService.IMAGE)
                        .isNull(BizAttachmentDO::getDeletedAt)
                        .orderByAsc(BizAttachmentDO::getId))
                .stream().collect(Collectors.groupingBy(BizAttachmentDO::getOwnerId));
    }

    private Map<Long, PackingPhotoSlotDO> slotsOf(Collection<Long> attachmentIds) {
        if (attachmentIds.isEmpty()) {
            return Map.of();
        }
        return slotMapper.selectList(new LambdaQueryWrapper<PackingPhotoSlotDO>()
                        .eq(PackingPhotoSlotDO::getTenantId, PiStore.tenantId())
                        .in(PackingPhotoSlotDO::getAttachmentId, attachmentIds)
                        .isNull(PackingPhotoSlotDO::getDeletedAt))
                .stream().collect(Collectors.toMap(PackingPhotoSlotDO::getAttachmentId, s -> s, (a, b) -> a));
    }

    private List<PackingPhotoSlotDO> slotRows(Long anchorId) {
        return slotMapper.selectList(new LambdaQueryWrapper<PackingPhotoSlotDO>()
                .eq(PackingPhotoSlotDO::getTenantId, PiStore.tenantId())
                .eq(PackingPhotoSlotDO::getOutboundId, anchorId)
                .isNull(PackingPhotoSlotDO::getDeletedAt));
    }

    private void softDelete(PackingPhotoSlotDO s) {
        slotMapper.update(null, new LambdaUpdateWrapper<PackingPhotoSlotDO>()
                .set(PackingPhotoSlotDO::getDeletedAt, LocalDateTime.now())
                .eq(PackingPhotoSlotDO::getId, s.getId()));
    }
}
