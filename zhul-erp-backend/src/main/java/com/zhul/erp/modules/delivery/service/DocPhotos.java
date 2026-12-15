package com.zhul.erp.modules.delivery.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.storage.FileStorageService;
import com.zhul.erp.modules.attachment.entity.BizAttachmentDO;
import com.zhul.erp.modules.attachment.repository.BizAttachmentMapper;
import com.zhul.erp.modules.attachment.service.AttachmentService;
import com.zhul.erp.modules.delivery.dto.PhotoCandidatesVO;
import com.zhul.erp.modules.delivery.dto.PhotoVO;
import com.zhul.erp.modules.delivery.entity.DeliveryDocPhotoDO;
import com.zhul.erp.modules.delivery.repository.DeliveryDocPhotoMapper;
import com.zhul.erp.modules.document.support.CustomerDocWriter;
import com.zhul.erp.modules.media.dto.MediaDetailVO;
import com.zhul.erp.modules.media.dto.MediaItemVO;
import com.zhul.erp.modules.media.entity.MediaItemDO;
import com.zhul.erp.modules.media.repository.MediaItemMapper;
import com.zhul.erp.modules.media.service.MediaLibraryService;
import com.zhul.erp.modules.media.support.MediaCategory;
import com.zhul.erp.modules.product.entity.ProductMediaDO;
import com.zhul.erp.modules.product.repository.ProductMediaMapper;
import com.zhul.erp.modules.sales.support.PiStore;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.io.UncheckedIOException;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 清单照片可选（openspec feedback-1215）：到货清单、发货清单每个型号业务员从素材库选的照片。
 * 照片用引用表示：m+素材 ID（media_item，本公司素材或改过标记的官方图）、p+商品图片 ID（product_media，商品档案的官方图）。
 * 只用可发客户的图片；选过的图之后被删或改为不可发客户，读取时跳过并计入「不可用」。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class DocPhotos {

    public static final int MAX = CustomerDocWriter.PHOTOS_PER_MODEL;
    private static final int PER_GROUP = 30;
    private static final int IMAGE = 1;

    private final DeliveryDocPhotoMapper mapper;
    private final MediaItemMapper mediaMapper;
    private final ProductMediaMapper productMediaMapper;
    private final BizAttachmentMapper attachmentMapper;
    private final AttachmentService attachments;
    private final FileStorageService files;
    private final MediaLibraryService mediaLibrary;

    /** 一张可用的照片：文件位置与预览地址 */
    record Resolved(String ref, String fileName, String url, String storage, String key) {
    }

    /** 一个型号用的照片：可用的按顺序列出，另计选过但已不可用的张数 */
    public record Picked(List<PhotoVO> photos, int unavailable) {
    }

    public static String media(Long mediaItemId) {
        return "m" + mediaItemId;
    }

    /** 清单的选择：型号行 → 选的照片引用（没选过的型号不在里面；空列表表示不要照片） */
    public Map<Long, List<String>> picks(int kind, long refId) {
        Map<Long, List<String>> out = new HashMap<>();
        mapper.selectList(new LambdaQueryWrapper<DeliveryDocPhotoDO>()
                        .eq(DeliveryDocPhotoDO::getTenantId, PiStore.tenantId())
                        .eq(DeliveryDocPhotoDO::getDocKind, kind)
                        .eq(DeliveryDocPhotoDO::getRefId, refId)
                        .isNull(DeliveryDocPhotoDO::getDeletedAt))
                .forEach(r -> out.put(r.getSoItemId(), split(r.getPhotoRefs())));
        return out;
    }

    /** 按引用顺序取可用的照片 */
    public Picked photos(List<String> refs, Map<String, Resolved> resolved) {
        List<PhotoVO> out = new ArrayList<>(refs.size());
        for (String ref : refs) {
            Resolved r = resolved.get(ref);
            if (r != null) {
                out.add(vo(r));
            }
        }
        return new Picked(out, refs.size() - out.size());
    }

    /** 批量找出可用的照片（引用 → 文件），不可用的不在结果里 */
    public Map<String, Resolved> resolve(Collection<String> refs) {
        Set<Long> mediaIds = new LinkedHashSet<>();
        Set<Long> productIds = new LinkedHashSet<>();
        for (String ref : refs) {
            Long id = idOf(ref);
            if (id == null) {
                continue;
            }
            (ref.charAt(0) == 'm' ? mediaIds : productIds).add(id);
        }
        Map<String, Resolved> out = new HashMap<>();
        int tenant = PiStore.tenantId();
        if (!mediaIds.isEmpty()) {
            List<MediaItemDO> items = mediaMapper.selectBatchIds(mediaIds).stream()
                    .filter(i -> i.getDeletedAt() == null && Objects.equals(i.getTenantId(), tenant)
                            && Objects.equals(i.getCanSend(), 1) && Objects.equals(i.getKind(), IMAGE))
                    .toList();
            Map<Long, BizAttachmentDO> biz = byIds(items, MediaCategory.BIZ_ATTACHMENT).isEmpty() ? Map.of()
                    : attachmentMapper.selectBatchIds(byIds(items, MediaCategory.BIZ_ATTACHMENT)).stream()
                    .filter(a -> a.getDeletedAt() == null && Objects.equals(a.getTenantId(), tenant))
                    .collect(Collectors.toMap(BizAttachmentDO::getId, a -> a));
            Map<Long, ProductMediaDO> official = productMedia(byIds(items, MediaCategory.PRODUCT_MEDIA));
            for (MediaItemDO i : items) {
                Resolved r = MediaCategory.BIZ_ATTACHMENT.equals(i.getSourceTable()) ? ofAttachment(media(i.getId()), biz.get(i.getSourceId()))
                        : MediaCategory.PRODUCT_MEDIA.equals(i.getSourceTable()) ? ofProduct(media(i.getId()), official.get(i.getSourceId()))
                        : null;
                if (r != null) {
                    out.put(r.ref(), r);
                }
            }
        }
        if (!productIds.isEmpty()) {
            // 本公司把官方图改为「仅内部」的，不能再发客户
            Set<Long> internal = mediaMapper.selectList(new LambdaQueryWrapper<MediaItemDO>()
                            .select(MediaItemDO::getSourceId)
                            .eq(MediaItemDO::getTenantId, tenant)
                            .eq(MediaItemDO::getSourceTable, MediaCategory.PRODUCT_MEDIA)
                            .in(MediaItemDO::getSourceId, productIds)
                            .eq(MediaItemDO::getCanSend, 0)
                            .isNull(MediaItemDO::getDeletedAt))
                    .stream().map(MediaItemDO::getSourceId).collect(Collectors.toSet());
            productMedia(productIds).values().stream().filter(m -> !internal.contains(m.getId())).forEach(m -> {
                Resolved r = ofProduct("p" + m.getId(), m);
                if (r != null) {
                    out.put(r.ref(), r);
                }
            });
        }
        return out;
    }

    /** 导出时读一张照片的文件；不可用或读取失败返回 null（清单里跳过） */
    public byte[] bytes(String ref) {
        Resolved r = resolve(List.of(ref)).get(ref);
        if (r == null) {
            return null;
        }
        try {
            return files.readAll(r.storage(), r.key());
        } catch (UncheckedIOException e) {
            log.warn("清单照片读取失败，ref={}", ref);
            return null;
        }
    }

    /**
     * 这个型号能选的图片：素材库里可发客户的图片（含商品档案的官方图），按类别分组，每组最多 30 张；autoRefs 标为自动带的。
     * 同一个文件登记成多条素材时只列一次（优先列自动带的那条）。
     */
    public List<PhotoCandidatesVO.Group> candidates(String brand, String model, Collection<String> autoRefs) {
        Map<String, String> category = sendable(brand, model);
        Map<String, Resolved> resolved = resolve(category.keySet());
        // 同一文件：自动带的那条优先，其余跳过
        Map<String, String> fileRef = new HashMap<>();
        category.keySet().stream().filter(resolved::containsKey)
                .sorted((a, b) -> Boolean.compare(autoRefs.contains(b), autoRefs.contains(a)))
                .forEach(ref -> fileRef.putIfAbsent(file(resolved.get(ref)), ref));
        Map<String, PhotoCandidatesVO.Group> groups = new LinkedHashMap<>();
        category.forEach((ref, name) -> {
            Resolved r = resolved.get(ref);
            if (r == null || !ref.equals(fileRef.get(file(r)))) {
                return;
            }
            PhotoCandidatesVO.Group g = groups.computeIfAbsent(name, n -> {
                PhotoCandidatesVO.Group x = new PhotoCandidatesVO.Group();
                x.setName(n);
                return x;
            });
            if (g.getPhotos().size() < PER_GROUP) {
                PhotoVO p = vo(r);
                p.setAuto(autoRefs.contains(ref));
                g.getPhotos().add(p);
            }
        });
        return new ArrayList<>(groups.values());
    }

    private static String file(Resolved r) {
        return r.storage() + "|" + r.key();
    }

    /** 这个型号可发客户的图片引用 → 类别名（不截断，保存校验用全量） */
    private Map<String, String> sendable(String brand, String model) {
        if (!StringUtils.hasText(model)) {
            return Map.of();
        }
        MediaDetailVO detail = mediaLibrary.detail(StringUtils.hasText(brand) ? brand : "", model);
        Map<String, String> category = new LinkedHashMap<>();
        for (MediaDetailVO.Group g : detail.getGroups()) {
            for (MediaItemVO i : g.getItems()) {
                if (!Objects.equals(i.getKind(), IMAGE) || !Boolean.TRUE.equals(i.getCanSend())) {
                    continue;
                }
                String ref = MediaCategory.PRODUCT_MEDIA.equals(i.getOfficialTable()) ? "p" + i.getOfficialId()
                        : i.getOfficialTable() == null && i.getItemId() != null ? media(i.getItemId()) : null;
                if (ref != null) {
                    category.putIfAbsent(ref, i.getCategoryName());
                }
            }
        }
        return category;
    }

    /** 保存一个型号的选择：refs 为 null 时恢复自动（软删记录）；选的图必须是这个型号可选的图片 */
    public void save(int kind, long refId, long soItemId, List<String> refs, String brand, String model) {
        int tenant = PiStore.tenantId();
        DeliveryDocPhotoDO row = mapper.selectOne(new LambdaQueryWrapper<DeliveryDocPhotoDO>()
                .eq(DeliveryDocPhotoDO::getTenantId, tenant)
                .eq(DeliveryDocPhotoDO::getDocKind, kind)
                .eq(DeliveryDocPhotoDO::getRefId, refId)
                .eq(DeliveryDocPhotoDO::getSoItemId, soItemId));
        if (refs == null) {
            if (row != null && row.getDeletedAt() == null) {
                mapper.update(null, new LambdaUpdateWrapper<DeliveryDocPhotoDO>()
                        .set(DeliveryDocPhotoDO::getDeletedAt, LocalDateTime.now())
                        .set(DeliveryDocPhotoDO::getUpdateTime, LocalDateTime.now())
                        .eq(DeliveryDocPhotoDO::getId, row.getId()));
            }
            return;
        }
        List<String> chosen = refs.stream().filter(StringUtils::hasText).map(String::trim).distinct().toList();
        if (chosen.size() > MAX) {
            throw new BizException("每个型号最多 " + MAX + " 张照片");
        }
        if (!chosen.isEmpty()) {
            Set<String> allowed = resolve(sendable(brand, model).keySet()).keySet();
            if (!allowed.containsAll(chosen)) {
                throw new BizException("有照片已不可用或不属于这个型号，请重新打开选图");
            }
        }
        String value = String.join(",", chosen);
        if (row == null) {
            DeliveryDocPhotoDO n = new DeliveryDocPhotoDO();
            n.setTenantId(tenant);
            n.setDocKind(kind);
            n.setRefId(refId);
            n.setSoItemId(soItemId);
            n.setPhotoRefs(value);
            try {
                mapper.insert(n);
                return;
            } catch (DuplicateKeyException dup) {
                // 两人同时第一次保存：对方刚插入，改为更新
                row = mapper.selectOne(new LambdaQueryWrapper<DeliveryDocPhotoDO>()
                        .eq(DeliveryDocPhotoDO::getTenantId, tenant)
                        .eq(DeliveryDocPhotoDO::getDocKind, kind)
                        .eq(DeliveryDocPhotoDO::getRefId, refId)
                        .eq(DeliveryDocPhotoDO::getSoItemId, soItemId));
            }
        }
        mapper.update(null, new LambdaUpdateWrapper<DeliveryDocPhotoDO>()
                .set(DeliveryDocPhotoDO::getPhotoRefs, value)
                .set(DeliveryDocPhotoDO::getDeletedAt, null)
                .set(DeliveryDocPhotoDO::getUpdateTime, LocalDateTime.now())
                .eq(DeliveryDocPhotoDO::getId, row.getId()));
    }

    // ================================================================ 内部

    private static List<String> split(String refs) {
        return refs == null || refs.isBlank() ? List.of()
                : Arrays.stream(refs.split(",")).map(String::trim).filter(s -> !s.isEmpty()).toList();
    }

    private static Long idOf(String ref) {
        if (ref == null || ref.length() < 2 || (ref.charAt(0) != 'm' && ref.charAt(0) != 'p')) {
            return null;
        }
        try {
            return Long.valueOf(ref.substring(1));
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private static List<Long> byIds(List<MediaItemDO> items, String table) {
        return items.stream().filter(i -> table.equals(i.getSourceTable())).map(MediaItemDO::getSourceId).distinct().toList();
    }

    private Map<Long, ProductMediaDO> productMedia(Collection<Long> ids) {
        if (ids.isEmpty()) {
            return Map.of();
        }
        return productMediaMapper.selectBatchIds(ids).stream()
                .filter(m -> m.getDeletedAt() == null && Objects.equals(m.getMediaType(), IMAGE))
                .collect(Collectors.toMap(ProductMediaDO::getId, m -> m));
    }

    private Resolved ofAttachment(String ref, BizAttachmentDO a) {
        if (a == null || !Objects.equals(a.getKind(), AttachmentService.IMAGE) || !StringUtils.hasText(a.getFileKey())) {
            return null;
        }
        return new Resolved(ref, a.getFileName(), attachments.link(a, false).url(), a.getStorage(), a.getFileKey());
    }

    /** 官方图只用存在本系统存储里的（外部链接的读不到文件，导出放不进清单） */
    private static Resolved ofProduct(String ref, ProductMediaDO m) {
        if (m == null || !StringUtils.hasText(m.getStorage()) || !StringUtils.hasText(m.getFileKey())) {
            return null;
        }
        String key = m.getFileKey();
        String name = StringUtils.hasText(m.getTitle()) ? m.getTitle() : key.substring(key.lastIndexOf('/') + 1);
        return new Resolved(ref, name, m.getFileUrl(), m.getStorage(), key);
    }

    private static PhotoVO vo(Resolved r) {
        PhotoVO p = new PhotoVO();
        p.setRef(r.ref());
        p.setFileName(r.fileName());
        p.setUrl(r.url());
        return p;
    }
}
