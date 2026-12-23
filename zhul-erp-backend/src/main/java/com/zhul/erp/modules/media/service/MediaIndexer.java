package com.zhul.erp.modules.media.service;

import org.springframework.context.ApplicationEventPublisher;
import com.zhul.erp.modules.website.support.SiteContentChanged;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.framework.tenant.TenantScope;
import com.zhul.erp.modules.attachment.entity.BizAttachmentDO;
import com.zhul.erp.modules.attachment.entity.BizAttachmentModelDO;
import com.zhul.erp.modules.attachment.repository.BizAttachmentMapper;
import com.zhul.erp.modules.attachment.repository.BizAttachmentModelMapper;
import com.zhul.erp.modules.attachment.service.AttachmentService;
import com.zhul.erp.modules.inquiry.customerinquiry.entity.CustomerInquiryAttachmentDO;
import com.zhul.erp.modules.inquiry.customerinquiry.repository.CustomerInquiryAttachmentMapper;
import com.zhul.erp.modules.media.dto.AttachmentModelsRequest;
import com.zhul.erp.modules.media.entity.MediaItemDO;
import com.zhul.erp.modules.media.repository.MediaItemMapper;
import com.zhul.erp.modules.media.support.MediaCategory;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 素材索引的维护（design 决策 1、2）：各来源在挂上、删除、作废附件后调用，按来源当前的附件与型号重建索引——
 * 新增的补上、消失的软删除、已有的保留标记。素材文件仍归来源单据，这里不复制文件。
 */
@Service
@RequiredArgsConstructor
public class MediaIndexer {

    /** 视频任务的图片附件归属类型（与 VideoConstants.OWNER_TASK 一致；素材模块不依赖视频模块） */
    public static final String VIDEO_TASK = "VIDEO_TASK";
    /** 导入老站点时从站点下载的图片、视频（归属为站点商品 website_product.id，BUS-117） */
    public static final String SITE_IMPORT = "SITE_IMPORT";

    /** 需要型号标注的单据附件 → 素材类别 */
    private static final Map<String, MediaCategory> DOCUMENT_CATEGORIES = Map.of(
            AttachmentService.SHIPMENT, MediaCategory.SUPPLIER_SHIPMENT,
            AttachmentService.RECEIPT, MediaCategory.INSPECTION,
            AttachmentService.RECEIPT_DEFECT, MediaCategory.DEFECT,
            AttachmentService.PACKING, MediaCategory.PACKING);

    private final MediaItemMapper itemMapper;
    private final ApplicationEventPublisher events;
    private final BizAttachmentMapper attachmentMapper;
    private final BizAttachmentModelMapper tagMapper;
    private final CustomerInquiryAttachmentMapper inquiryAttachmentMapper;
    private final com.zhul.erp.modules.media.support.MediaKeys mediaKeys;

    /** 一个型号：品牌 + 型号 */
    public record ModelRef(String brand, String model) {
        public String assetKey() {
            return key(brand, model);
        }
    }

    /** 型号归并键：小写（去空格的品牌 + 空格 + 去空格的型号），与 ReceivingSupport.assetKey 一致 */
    public static String key(String brand, String model) {
        return ((brand == null ? "" : brand.trim()) + " " + (model == null ? "" : model.trim())).toLowerCase(Locale.ROOT);
    }

    // ================================================================ 单据附件（带型号标注）

    /**
     * 供方发货、验收入库、不良品、打包发货：保存单据后调用。
     *
     * @param docModels 单据里的全部型号
     * @param tags      前端提交的每个附件的型号；没提交的附件沿用已有标注，没有标注的默认为单据的全部型号
     */
    public void indexDocument(String ownerType, Long ownerId, int tenantId, List<ModelRef> docModels,
                              List<AttachmentModelsRequest> tags) {
        MediaCategory category = DOCUMENT_CATEGORIES.get(ownerType);
        if (category == null) {
            throw new IllegalArgumentException("这类附件不需要型号标注：" + ownerType);
        }
        Map<String, ModelRef> allowed = new LinkedHashMap<>();
        docModels.forEach(m -> allowed.putIfAbsent(m.assetKey(), new ModelRef(m.brand().trim(), m.model().trim())));
        Map<Long, List<ModelRef>> provided = new HashMap<>();
        if (tags != null) {
            for (AttachmentModelsRequest t : tags) {
                if (t.getAttachmentId() == null || t.getModels() == null) {
                    continue;
                }
                List<ModelRef> refs = t.getModels().stream().map(m -> new ModelRef(m.getBrand(), m.getModel())).toList();
                if (refs.stream().anyMatch(r -> !allowed.containsKey(r.assetKey()))) {
                    throw new BizException("只能标注本单据里的型号");
                }
                provided.put(t.getAttachmentId(), refs);
            }
        }
        List<BizAttachmentDO> all = ownerAttachments(ownerType, ownerId, tenantId);
        List<Desired> desired = new ArrayList<>();
        for (BizAttachmentDO a : all) {
            if (a.getDeletedAt() != null || a.getKind() == null || a.getKind() > 2) {
                continue;
            }
            Set<String> keys = tagKeys(a, provided.get(a.getId()), allowed);
            saveTags(a, keys, allowed);
            for (String k : keys) {
                ModelRef m = allowed.get(k);
                desired.add(new Desired(a.getId(), k, m.brand(), m.model(), category, a.getKind()));
            }
        }
        sync(tenantId, MediaCategory.BIZ_ATTACHMENT, all.stream().map(BizAttachmentDO::getId).toList(), desired);
    }

    /** 标注：提交了的用提交的；没提交的沿用已有（只保留仍在单据里的）；都没有时为单据的全部型号 */
    private Set<String> tagKeys(BizAttachmentDO a, List<ModelRef> provided, Map<String, ModelRef> allowed) {
        if (allowed.size() == 1) {
            return Set.copyOf(allowed.keySet());
        }
        if (provided != null) {
            return provided.stream().map(ModelRef::assetKey).collect(Collectors.toCollection(LinkedHashSet::new));
        }
        Set<String> existing = tagMapper.selectList(new LambdaQueryWrapper<BizAttachmentModelDO>()
                        .eq(BizAttachmentModelDO::getAttachmentId, a.getId())
                        .isNull(BizAttachmentModelDO::getDeletedAt)).stream()
                .map(BizAttachmentModelDO::getAssetKey).filter(allowed::containsKey)
                .collect(Collectors.toCollection(LinkedHashSet::new));
        return existing.isEmpty() ? Set.copyOf(allowed.keySet()) : existing;
    }

    private void saveTags(BizAttachmentDO a, Set<String> keys, Map<String, ModelRef> allowed) {
        Map<String, BizAttachmentModelDO> current = tagMapper.selectList(new LambdaQueryWrapper<BizAttachmentModelDO>()
                .eq(BizAttachmentModelDO::getAttachmentId, a.getId())).stream()
                .collect(Collectors.toMap(BizAttachmentModelDO::getAssetKey, t -> t, (x, y) -> x));
        LocalDateTime now = LocalDateTime.now();
        for (String k : keys) {
            BizAttachmentModelDO t = current.get(k);
            if (t == null) {
                t = new BizAttachmentModelDO();
                t.setTenantId(a.getTenantId());
                t.setAttachmentId(a.getId());
                t.setAssetKey(k);
                t.setBrand(allowed.get(k).brand());
                t.setModel(allowed.get(k).model());
                tagMapper.insert(t);
            } else if (t.getDeletedAt() != null) {
                t.setDeletedAt(null);
                tagMapper.updateById(t);
            }
        }
        current.values().stream().filter(t -> t.getDeletedAt() == null && !keys.contains(t.getAssetKey())).forEach(t -> {
            t.setDeletedAt(now);
            tagMapper.updateById(t);
        });
    }

    /** 单据作废、冲销：它的素材全部移出素材库 */
    public void retireDocument(String ownerType, Long ownerId, int tenantId) {
        List<Long> ids = ownerAttachments(ownerType, ownerId, tenantId).stream().map(BizAttachmentDO::getId).toList();
        sync(tenantId, MediaCategory.BIZ_ATTACHMENT, ids, List.of());
    }

    // ================================================================ 其他来源

    /** 实拍任务：图片归该型号的「营销实拍」 */
    public void indexShoot(Long taskId, int tenantId, String brand, String model) {
        List<BizAttachmentDO> all = ownerAttachments(AttachmentService.SHOOT, taskId, tenantId);
        List<Desired> desired = all.stream().filter(a -> a.getDeletedAt() == null && Objects.equals(a.getKind(), 1))
                .map(a -> new Desired(a.getId(), key(brand, model), brand.trim(), model.trim(), MediaCategory.MARKETING, 1))
                .toList();
        sync(tenantId, MediaCategory.BIZ_ATTACHMENT, all.stream().map(BizAttachmentDO::getId).toList(), desired);
        events.publishEvent(SiteContentChanged.assets(mediaKeys.key(brand, model)));
    }

    /**
     * 视频任务：任务上的图片归「图片素材」；生成结果只有已通过的视频归「视频素材」（待审核、退回、已替换的不进入）。
     * outputAttachments 为这个任务全部生成结果的视频附件，approvedVideos 为其中已通过的；
     * shotCopies 为来自实拍任务的图片（素材库里已是营销实拍，不再作为图片素材重复进入）
     */
    public void indexVideoTask(Long taskId, int tenantId, String brand, String model,
                               Collection<Long> outputAttachments, Collection<Long> approvedVideos, Collection<Long> shotCopies) {
        String k = key(brand, model);
        List<BizAttachmentDO> images = ownerAttachments(VIDEO_TASK, taskId, tenantId);
        sync(tenantId, MediaCategory.BIZ_ATTACHMENT, images.stream().map(BizAttachmentDO::getId).toList(),
                images.stream().filter(a -> a.getDeletedAt() == null && Objects.equals(a.getKind(), 1) && !shotCopies.contains(a.getId()))
                        .map(a -> new Desired(a.getId(), k, brand.trim(), model.trim(), MediaCategory.IMAGE_ASSET, 1)).toList());
        sync(tenantId, MediaCategory.BIZ_ATTACHMENT, outputAttachments,
                approvedVideos.stream().map(id -> new Desired(id, k, brand.trim(), model.trim(), MediaCategory.VIDEO_ASSET, 2)).toList());
        events.publishEvent(SiteContentChanged.assets(mediaKeys.key(brand, model)));
    }

    /** 老站点导入的图片、视频：归「图片素材」「视频素材」，默认用于发品（BUS-117） */
    public void indexSiteImport(Long siteProductId, int tenantId, String brand, String model) {
        String k = key(brand, model);
        List<BizAttachmentDO> all = ownerAttachments(SITE_IMPORT, siteProductId, tenantId);
        List<Desired> desired = all.stream().filter(a -> a.getDeletedAt() == null)
                .map(a -> Objects.equals(a.getKind(), 2)
                        ? new Desired(a.getId(), k, brand.trim(), model.trim(), MediaCategory.VIDEO_ASSET, 2)
                        : new Desired(a.getId(), k, brand.trim(), model.trim(), MediaCategory.IMAGE_ASSET, 1))
                .toList();
        sync(tenantId, MediaCategory.BIZ_ATTACHMENT, all.stream().map(BizAttachmentDO::getId).toList(), desired);
        events.publishEvent(SiteContentChanged.assets(mediaKeys.key(brand, model)));
    }

    /** 询价回价：图片归回价型号的「供方实拍」（PDF 报价单不算素材） */
    public void indexSourcingQuote(Long quoteId, int tenantId, String brand, String model) {
        List<BizAttachmentDO> all = ownerAttachments(AttachmentService.SOURCING_QUOTE, quoteId, tenantId);
        boolean hasModel = model != null && !model.isBlank();
        List<Desired> desired = all.stream().filter(a -> hasModel && a.getDeletedAt() == null && Objects.equals(a.getKind(), 1))
                .map(a -> new Desired(a.getId(), key(brand, model), brand == null ? "" : brand.trim(), model.trim(),
                        MediaCategory.SUPPLIER_PHOTO, 1))
                .toList();
        sync(tenantId, MediaCategory.BIZ_ATTACHMENT, all.stream().map(BizAttachmentDO::getId).toList(), desired);
    }

    /** 型号实物图：归型号的「询价实物图」；modelsByItem 为询盘型号 ID → 型号，型号改了以后跟着改 */
    public void indexSourcingPhotos(int tenantId, Map<Long, ModelRef> modelsByItem) {
        if (modelsByItem.isEmpty()) {
            return;
        }
        List<BizAttachmentDO> all = attachmentMapper.selectList(new LambdaQueryWrapper<BizAttachmentDO>()
                .eq(BizAttachmentDO::getTenantId, tenantId)
                .eq(BizAttachmentDO::getOwnerType, AttachmentService.SOURCING_PHOTO)
                .in(BizAttachmentDO::getOwnerId, modelsByItem.keySet()));
        List<Desired> desired = new ArrayList<>();
        for (BizAttachmentDO a : all) {
            ModelRef m = modelsByItem.get(a.getOwnerId());
            if (a.getDeletedAt() == null && m.model() != null && !m.model().isBlank()) {
                desired.add(new Desired(a.getId(), m.assetKey(), m.brand() == null ? "" : m.brand().trim(), m.model().trim(),
                        MediaCategory.SOURCING_PHOTO, 1));
            }
        }
        sync(tenantId, MediaCategory.BIZ_ATTACHMENT, all.stream().map(BizAttachmentDO::getId).toList(), desired);
    }

    /** 客户询盘：图片附件标注询盘单当前的全部型号，归「客户来图」（Excel、PDF 询价清单不算素材） */
    public void indexInquiry(Long inquiryId, int tenantId, Collection<ModelRef> models) {
        indexInquiry(inquiryId, tenantId, models, Map.of());
    }

    /**
     * 客户询盘（按型号 ID 给出型号）：对应了型号的铭牌图片只标那个型号，
     * 询盘附件与未对应型号的铭牌图片标注全部型号（spec product/media-library「素材来源与分类」）
     */
    public void indexInquiry(Long inquiryId, int tenantId, Map<Long, ModelRef> modelsByItem) {
        indexInquiry(inquiryId, tenantId, modelsByItem.values(), modelsByItem);
    }

    private void indexInquiry(Long inquiryId, int tenantId, Collection<ModelRef> models, Map<Long, ModelRef> byItem) {
        List<CustomerInquiryAttachmentDO> all = inquiryAttachmentMapper.selectList(new LambdaQueryWrapper<CustomerInquiryAttachmentDO>()
                .eq(CustomerInquiryAttachmentDO::getCustomerInquiryId, inquiryId)
                .eq(CustomerInquiryAttachmentDO::getTenantId, tenantId));
        Map<String, ModelRef> distinct = new LinkedHashMap<>();
        models.stream().filter(m -> m.model() != null && !m.model().isBlank())
                .forEach(m -> distinct.putIfAbsent(m.assetKey(), new ModelRef(m.brand() == null ? "" : m.brand().trim(), m.model().trim())));
        List<Desired> desired = new ArrayList<>();
        for (CustomerInquiryAttachmentDO a : all) {
            if (a.getDeletedAt() != null || a.getContentType() == null || !a.getContentType().startsWith("image/")) {
                continue;
            }
            ModelRef own = a.getInquiryItemId() == null || a.getInquiryItemId() == 0 ? null : byItem.get(a.getInquiryItemId());
            if (own != null && own.model() != null && !own.model().isBlank()) {
                ModelRef m = new ModelRef(own.brand() == null ? "" : own.brand().trim(), own.model().trim());
                desired.add(new Desired(a.getId(), m.assetKey(), m.brand(), m.model(), MediaCategory.CUSTOMER_IMAGE, 1));
                continue;
            }
            distinct.forEach((k, m) -> desired.add(new Desired(a.getId(), k, m.brand(), m.model(), MediaCategory.CUSTOMER_IMAGE, 1)));
        }
        sync(tenantId, MediaCategory.INQUIRY_ATTACHMENT, all.stream().map(CustomerInquiryAttachmentDO::getId).toList(), desired);
    }

    /** 这些型号里还没有营销实拍的（显示型号），保持传入顺序、去重 */
    public List<String> missingMarketing(int tenantId, Collection<ModelRef> models) {
        Map<String, ModelRef> canonical = mediaKeys.canonicalAll(models);
        Map<String, ModelRef> distinct = new LinkedHashMap<>();
        models.forEach(m -> distinct.putIfAbsent(canonical.get(m.assetKey()).assetKey(), m));
        if (distinct.isEmpty()) {
            return List.of();
        }
        Set<String> has = itemMapper.selectList(new LambdaQueryWrapper<MediaItemDO>()
                        .select(MediaItemDO::getAssetKey)
                        .eq(MediaItemDO::getTenantId, tenantId)
                        .eq(MediaItemDO::getCategory, MediaCategory.MARKETING.code())
                        .in(MediaItemDO::getAssetKey, distinct.keySet())
                        .isNull(MediaItemDO::getDeletedAt)).stream()
                .map(MediaItemDO::getAssetKey).collect(Collectors.toSet());
        return distinct.entrySet().stream().filter(e -> !has.contains(e.getKey())).map(e -> e.getValue().model().trim()).toList();
    }

    // ================================================================ 同步

    private record Desired(Long sourceId, String assetKey, String brand, String model, MediaCategory category, int kind) {
    }

    // ================================================================ 商品档案的官方素材

    /**
     * 商品档案上传图片、视频后，在上传公司的素材库登记（BUS-116）；没有公司的平台账号不登记。
     * 已登记的（含标记过的）不动。kind：1-图片、2-视频。产品资料（多为批量导入的规格书）不登记，仍只在型号详情里显示。
     */
    public void indexOfficial(String sourceTable, Long sourceId, String brand, String model, int kind) {
        Integer tenant = TenantContext.getTenantId();
        if (tenant == null || tenant <= 0 || sourceId == null || model == null || model.isBlank()) {
            return;
        }
        MediaCategory c = MediaCategory.OFFICIAL_IMAGE;
        String b = brand == null ? "" : brand.trim();
        sync(tenant, sourceTable, List.of(sourceId), List.of(new Desired(sourceId, key(b, model), b, model.trim(), c, kind)));
        events.publishEvent(SiteContentChanged.assets(mediaKeys.key(b, model)));
    }

    /** 商品档案删除图片、视频：各公司素材库里对应的行一并移出（平台范围，按来源记录定位） */
    public void retireOfficial(String sourceTable, Long sourceId) {
        TenantScope.platform(() -> itemMapper.update(null, new LambdaUpdateWrapper<MediaItemDO>()
                .set(MediaItemDO::getDeletedAt, LocalDateTime.now())
                .eq(MediaItemDO::getSourceTable, sourceTable)
                .eq(MediaItemDO::getSourceId, sourceId)
                .isNull(MediaItemDO::getDeletedAt)));
    }

    /**
     * 让 sourceIds 这些来源记录的索引行恰好等于 desired：新增、恢复、移出；已有行的标记不动。
     * 型号先换成规范型号（BUS-125）；已有行还是旧写法的，就地改成规范型号（标记保留），同一份素材规范型号下已有行的，旧行移出。
     */
    private void sync(int tenantId, String sourceTable, Collection<Long> sourceIds, List<Desired> rawDesired) {
        if (sourceIds.isEmpty()) {
            return;
        }
        List<MediaItemDO> rows = itemMapper.selectList(new LambdaQueryWrapper<MediaItemDO>()
                .eq(MediaItemDO::getTenantId, tenantId)
                .eq(MediaItemDO::getSourceTable, sourceTable)
                .in(MediaItemDO::getSourceId, sourceIds));
        List<ModelRef> refs = new ArrayList<>();
        rawDesired.forEach(d -> refs.add(new ModelRef(d.brand(), d.model())));
        rows.forEach(i -> refs.add(new ModelRef(i.getBrand(), i.getModel())));
        Map<String, ModelRef> canonical = mediaKeys.canonicalAll(refs);
        Map<String, Desired> byKey = new LinkedHashMap<>();
        for (Desired d : rawDesired) {
            ModelRef c = canonical.get(key(d.brand(), d.model()));
            byKey.putIfAbsent(d.sourceId() + "|" + c.assetKey(),
                    new Desired(d.sourceId(), c.assetKey(), c.brand(), c.model(), d.category(), d.kind()));
        }
        List<Desired> desired = new ArrayList<>(byKey.values());
        Map<String, MediaItemDO> existing = new HashMap<>();
        rows.stream().filter(i -> i.getAssetKey().equals(canonical.get(key(i.getBrand(), i.getModel())).assetKey()))
                .forEach(i -> existing.putIfAbsent(i.getSourceId() + "|" + i.getAssetKey(), i));
        for (MediaItemDO i : rows) {
            ModelRef c = canonical.get(key(i.getBrand(), i.getModel()));
            if (i.getAssetKey().equals(c.assetKey())) {
                continue;
            }
            String k = i.getSourceId() + "|" + c.assetKey();
            if (existing.containsKey(k)) {
                existing.putIfAbsent(i.getSourceId() + "|" + i.getAssetKey(), i);
                continue;
            }
            MediaItemDO upd = new MediaItemDO();
            upd.setId(i.getId());
            upd.setAssetKey(c.assetKey());
            upd.setBrand(c.brand());
            upd.setModel(c.model());
            itemMapper.updateById(upd);
            i.setAssetKey(c.assetKey());
            i.setBrand(c.brand());
            i.setModel(c.model());
            existing.put(k, i);
        }
        Set<String> wanted = new HashSet<>();
        for (Desired d : desired) {
            String k = d.sourceId() + "|" + d.assetKey();
            wanted.add(k);
            MediaItemDO cur = existing.get(k);
            if (cur == null) {
                MediaItemDO i = new MediaItemDO();
                i.setTenantId(tenantId);
                i.setAssetKey(d.assetKey());
                i.setBrand(d.brand());
                i.setModel(d.model());
                i.setCategory(d.category().code());
                i.setKind(d.kind());
                i.setSourceTable(sourceTable);
                i.setSourceId(d.sourceId());
                i.setCanSend(d.category().canSendByDefault() ? 1 : 0);
                i.setForListing(d.category().listingByDefault() ? 1 : 0);
                i.setNote("");
                i.setFlagBy(0L);
                itemMapper.insert(i);
            } else if (cur.getDeletedAt() != null || !Objects.equals(cur.getCategory(), d.category().code())
                    || !Objects.equals(cur.getKind(), d.kind())) {
                MediaItemDO upd = new MediaItemDO();
                upd.setId(cur.getId());
                upd.setCategory(d.category().code());
                upd.setKind(d.kind());
                itemMapper.updateById(upd);
                if (cur.getDeletedAt() != null) {
                    itemMapper.update(null, new LambdaUpdateWrapper<MediaItemDO>()
                            .set(MediaItemDO::getDeletedAt, null).eq(MediaItemDO::getId, cur.getId()));
                }
            }
        }
        LocalDateTime now = LocalDateTime.now();
        existing.forEach((k, cur) -> {
            if (!wanted.contains(k) && cur.getDeletedAt() == null) {
                MediaItemDO upd = new MediaItemDO();
                upd.setId(cur.getId());
                upd.setDeletedAt(now);
                itemMapper.updateById(upd);
            }
        });
    }

    private List<BizAttachmentDO> ownerAttachments(String ownerType, Long ownerId, int tenantId) {
        if (ownerId == null || ownerId <= 0) {
            return List.of();
        }
        return attachmentMapper.selectList(new LambdaQueryWrapper<BizAttachmentDO>()
                .eq(BizAttachmentDO::getTenantId, tenantId)
                .eq(BizAttachmentDO::getOwnerType, ownerType)
                .eq(BizAttachmentDO::getOwnerId, ownerId));
    }
}
