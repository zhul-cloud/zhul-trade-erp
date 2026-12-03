package com.zhul.erp.modules.video.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.framework.storage.VideoTranscoder;
import com.zhul.erp.modules.attachment.entity.BizAttachmentDO;
import com.zhul.erp.modules.attachment.repository.BizAttachmentMapper;
import com.zhul.erp.modules.attachment.service.AttachmentService;
import com.zhul.erp.modules.video.constants.VideoConstants;
import com.zhul.erp.modules.video.entity.VideoMaterialDO;
import com.zhul.erp.modules.video.entity.VideoTaskDO;
import com.zhul.erp.modules.video.repository.ShootPhotoMapper;
import com.zhul.erp.modules.video.repository.VideoMaterialMapper;
import com.zhul.erp.modules.video.repository.VideoTaskMapper;
import com.zhul.erp.modules.video.support.VideoMaterialsOpened;
import com.zhul.erp.modules.warehouse.dto.ShootVO;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 营销实拍进入视频任务（spec warehouse/shoot-task「营销实拍进入视频任务」）：
 * 已完成的实拍任务的营销实拍放进这个商品的视频任务，没有就新建「待生成」的任务；追加后选用最新的 8 张，超过 12 张删最旧的；
 * 拍摄人员删掉的营销实拍同时移出；运营在视频任务里删掉的不再加回来；排队中、生成中不改，移出队列或生成结束后补上。
 * 不自动加入生成队列。同步是幂等的，在调用方的事务和租户上下文里执行。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ShootVideoSync {

    /** 视频最多选用的张数，与加入队列的上限一致 */
    static final int MAX_USED = 8;

    private final ShootPhotoMapper shootPhotos;
    private final BizAttachmentMapper attachmentMapper;
    private final VideoMaterialMapper materialMapper;
    private final VideoTaskMapper taskMapper;
    private final VideoTaskService tasks;

    /** 实拍任务上传、删除营销实拍后调用 */
    public void syncShoot(Long shootTaskId) {
        Long productId = shootPhotos.productOf(shootTaskId);
        if (productId != null) {
            syncProduct(productId);
        }
    }

    /** 视频任务移出队列、生成结束后补上 */
    @EventListener
    public void onOpened(VideoMaterialsOpened e) {
        VideoTaskDO t = taskMapper.selectById(e.taskId());
        if (t != null && t.getDeletedAt() == null) {
            apply(t, photosOf(t.getProductId()));
        }
    }

    /** 同步一个商品；返回加入、移出的张数之和 */
    public int syncProduct(Long productId) {
        List<BizAttachmentDO> photos = photosOf(productId);
        VideoTaskDO t = tasks.taskOfProduct(productId);
        if (t == null) {
            if (photos.isEmpty()) {
                return 0;
            }
            t = tasks.taskForUpload(productId);
        }
        return apply(t, photos);
    }

    /** 这个商品已完成的实拍任务上、还在的营销实拍，按拍摄先后 */
    private List<BizAttachmentDO> photosOf(Long productId) {
        List<Long> shootTasks = shootPhotos.doneTasksOf(productId);
        if (shootTasks.isEmpty()) {
            return List.of();
        }
        return attachmentMapper.selectList(new LambdaQueryWrapper<BizAttachmentDO>()
                .eq(BizAttachmentDO::getOwnerType, AttachmentService.SHOOT)
                .in(BizAttachmentDO::getOwnerId, shootTasks)
                .eq(BizAttachmentDO::getKind, 1)
                .isNull(BizAttachmentDO::getDeletedAt)
                .orderByAsc(BizAttachmentDO::getId));
    }

    private int apply(VideoTaskDO t, List<BizAttachmentDO> photos) {
        if (t.getStatus() == VideoConstants.STATUS_QUEUED || t.getStatus() == VideoConstants.STATUS_GENERATING) {
            return 0;
        }
        List<VideoMaterialDO> all = materialMapper.selectList(new LambdaQueryWrapper<VideoMaterialDO>()
                .eq(VideoMaterialDO::getTaskId, t.getId()));
        List<VideoMaterialDO> active = new ArrayList<>(all.stream().filter(m -> m.getDeletedAt() == null)
                .sorted(Comparator.comparing(VideoMaterialDO::getId)).toList());
        LocalDateTime now = LocalDateTime.now();

        // 拍摄人员删掉的营销实拍：同时移出
        List<Long> activeSources = active.stream().map(VideoMaterialDO::getSourceAttachmentId)
                .filter(x -> x != null && x > 0).toList();
        Set<Long> sourceAlive = activeSources.isEmpty() ? Set.of() : attachmentMapper.selectBatchIds(activeSources).stream()
                .filter(a -> a.getDeletedAt() == null).map(BizAttachmentDO::getId).collect(Collectors.toSet());
        int removed = 0;
        for (VideoMaterialDO m : List.copyOf(active)) {
            if (m.getSourceAttachmentId() != null && m.getSourceAttachmentId() > 0 && !sourceAlive.contains(m.getSourceAttachmentId())) {
                delete(m, now);
                active.remove(m);
                removed++;
            }
        }

        // 还没进过这个任务的营销实拍（运营删掉过的不再加回）
        Set<Long> seen = all.stream().map(VideoMaterialDO::getSourceAttachmentId).filter(x -> x != null && x > 0)
                .collect(Collectors.toSet());
        int sort = active.stream().mapToInt(VideoMaterialDO::getSort).max().orElse(0);
        int added = 0;
        for (BizAttachmentDO p : photos) {
            if (seen.contains(p.getId())) {
                continue;
            }
            VideoMaterialDO m = new VideoMaterialDO();
            m.setTenantId(t.getTenantId());
            m.setTaskId(t.getId());
            m.setAttachmentId(copy(p, t));
            m.setSourceAttachmentId(p.getId());
            m.setSort(++sort);
            m.setUsed(1);
            materialMapper.insert(m);
            active.add(m);
            added++;
        }

        int dropped = 0;
        int unused = 0;
        if (added > 0) {
            // 超过 12 张删最旧的
            while (active.size() > VideoConstants.MAX_IMAGES) {
                delete(active.remove(0), now);
                dropped++;
            }
            // 选用最新的 8 张：多出的从旧到新改为不用于视频
            long used = active.stream().filter(m -> Objects.equals(m.getUsed(), 1)).count();
            for (VideoMaterialDO m : active) {
                if (used <= MAX_USED) {
                    break;
                }
                if (Objects.equals(m.getUsed(), 1)) {
                    VideoMaterialDO upd = new VideoMaterialDO();
                    upd.setId(m.getId());
                    upd.setUsed(0);
                    materialMapper.updateById(upd);
                    m.setUsed(0);
                    used--;
                    unused++;
                }
            }
        }
        if (added == 0 && removed == 0) {
            return 0;
        }
        tasks.touch(t.getId());
        tasks.reindex(t);
        tasks.addLog(t, VideoConstants.LOG_SHOOT, 0, note(added, removed, dropped, unused), VideoConstants.SYSTEM);
        log.info("营销实拍同步到视频任务，taskId={}，加入 {}，移出 {}，删最旧 {}，改为不用 {}", t.getId(), added, removed, dropped, unused);
        return added + removed;
    }

    private static String note(int added, int removed, int dropped, int unused) {
        List<String> parts = new ArrayList<>(4);
        if (added > 0) {
            parts.add("加入 " + added + " 张营销实拍");
        }
        if (removed > 0) {
            parts.add("移出拍摄人员删掉的 " + removed + " 张");
        }
        if (dropped > 0) {
            parts.add("超过 " + VideoConstants.MAX_IMAGES + " 张，删掉最旧的 " + dropped + " 张");
        }
        if (unused > 0) {
            parts.add("最早的 " + unused + " 张改为不用于视频");
        }
        return String.join("；", parts);
    }

    /** 视频任务里新建一条附件，指向营销实拍的同一个文件（不复制文件） */
    private Long copy(BizAttachmentDO src, VideoTaskDO t) {
        BizAttachmentDO a = new BizAttachmentDO();
        a.setTenantId(t.getTenantId());
        a.setOwnerType(VideoConstants.OWNER_TASK);
        a.setOwnerId(t.getId());
        a.setKind(1);
        a.setStorage(src.getStorage());
        a.setFileKey(src.getFileKey());
        a.setUrl("");
        a.setFileName(src.getFileName());
        a.setFileSize(src.getFileSize());
        a.setContentType(src.getContentType());
        a.setProcessingStatus(VideoTranscoder.NONE);
        a.setUploadedBy(src.getUploadedBy() == null ? 0L : src.getUploadedBy());
        attachmentMapper.insert(a);
        return a.getId();
    }

    /** 软删除图片记录和视频任务的附件；来自实拍的不动营销实拍本身 */
    private void delete(VideoMaterialDO m, LocalDateTime now) {
        VideoMaterialDO upd = new VideoMaterialDO();
        upd.setId(m.getId());
        upd.setDeletedAt(now);
        materialMapper.updateById(upd);
        BizAttachmentDO a = new BizAttachmentDO();
        a.setId(m.getAttachmentId());
        a.setDeletedAt(now);
        attachmentMapper.updateById(a);
    }

    /** 实拍任务详情里显示的视频任务：状态、这个任务的营销实拍在里面的张数 */
    public ShootVO.Video videoOf(Long shootTaskId, List<Long> photoIds) {
        Long productId = shootPhotos.productOf(shootTaskId);
        VideoTaskDO t = productId == null ? null : tasks.taskOfProduct(productId);
        if (t == null) {
            return null;
        }
        List<VideoMaterialDO> active = tasks.materials(t.getId());
        ShootVO.Video v = new ShootVO.Video();
        v.setId(t.getId());
        v.setStatus(t.getStatus());
        v.setStatusName(VideoConstants.STATUS_NAMES.get(t.getStatus()));
        v.setCount((int) active.stream().filter(m -> photoIds.contains(m.getSourceAttachmentId())).count());
        v.setNewMaterial(t.getStatus() == VideoConstants.STATUS_APPROVED && t.getReviewTime() != null
                && active.stream().anyMatch(m -> m.getCreateTime() != null && m.getCreateTime().isAfter(t.getReviewTime())));
        return v;
    }

    /** 启动补齐用：按商品逐个同步 */
    public static Map<Integer, List<Long>> group(List<Map<String, Object>> rows) {
        return rows.stream().collect(Collectors.groupingBy(r -> ((Number) r.get("tenantId")).intValue(),
                Collectors.mapping(r -> ((Number) r.get("productId")).longValue(), Collectors.toList())));
    }
}
