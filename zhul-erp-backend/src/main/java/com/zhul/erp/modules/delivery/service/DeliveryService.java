package com.zhul.erp.modules.delivery.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.framework.security.DataScope;
import com.zhul.erp.framework.security.DataScopeResolver;
import com.zhul.erp.modules.attachment.entity.BizAttachmentDO;
import com.zhul.erp.modules.attachment.repository.BizAttachmentMapper;
import com.zhul.erp.modules.attachment.service.AttachmentService;
import com.zhul.erp.modules.delivery.dto.ArrivalDetailVO;
import com.zhul.erp.modules.delivery.dto.ArrivalLineVO;
import com.zhul.erp.modules.delivery.dto.ArrivalRowVO;
import com.zhul.erp.modules.delivery.dto.BoxVO;
import com.zhul.erp.modules.delivery.dto.DeliveryQuery;
import com.zhul.erp.modules.delivery.dto.DocPhotoRequest;
import com.zhul.erp.modules.delivery.dto.PhotoCandidatesVO;
import com.zhul.erp.modules.delivery.dto.PhotoVO;
import com.zhul.erp.modules.delivery.dto.ShipItemVO;
import com.zhul.erp.modules.delivery.dto.ShipRowVO;
import com.zhul.erp.modules.delivery.dto.ShippingDetailVO;
import com.zhul.erp.modules.delivery.entity.CustomerDocExportDO;
import com.zhul.erp.modules.delivery.entity.PackingPhotoSlotDO;
import com.zhul.erp.modules.delivery.entity.SalesItemEtaDO;
import com.zhul.erp.modules.delivery.repository.CustomerDocExportMapper;
import com.zhul.erp.modules.delivery.repository.SalesItemEtaMapper;
import com.zhul.erp.modules.delivery.support.ArrivalEstimator;
import com.zhul.erp.modules.delivery.support.DeliveryConstants;
import com.zhul.erp.modules.inquiry.support.InquiryLookups;
import com.zhul.erp.modules.logistics.constants.LogisticsConstants;
import com.zhul.erp.modules.logistics.entity.LogisticsShipmentDO;
import com.zhul.erp.modules.logistics.entity.OutboundBoxDO;
import com.zhul.erp.modules.logistics.entity.OutboundBoxItemDO;
import com.zhul.erp.modules.logistics.entity.OutboundOrderDO;
import com.zhul.erp.modules.logistics.entity.OutboundOrderItemDO;
import com.zhul.erp.modules.logistics.repository.LogisticsShipmentMapper;
import com.zhul.erp.modules.logistics.repository.OutboundOrderItemMapper;
import com.zhul.erp.modules.logistics.repository.OutboundOrderMapper;
import com.zhul.erp.modules.logistics.support.OutboundBoxes;
import com.zhul.erp.modules.masterdata.entity.CustomerDO;
import com.zhul.erp.modules.media.entity.MediaItemDO;
import com.zhul.erp.modules.media.repository.MediaItemMapper;
import com.zhul.erp.modules.media.service.MediaIndexer;
import com.zhul.erp.modules.media.support.MediaCategory;
import com.zhul.erp.modules.purchase.support.PurchaseLinks;
import com.zhul.erp.modules.quotation.constants.QuotationConstants;
import com.zhul.erp.modules.sales.constants.SalesConstants;
import com.zhul.erp.modules.sales.entity.SalesOrderDO;
import com.zhul.erp.modules.sales.entity.SalesOrderItemDO;
import com.zhul.erp.modules.sales.repository.ProformaInvoiceMapper;
import com.zhul.erp.modules.sales.repository.SalesOrderItemMapper;
import com.zhul.erp.modules.sales.repository.SalesOrderMapper;
import com.zhul.erp.modules.sales.support.PiStore;
import com.zhul.erp.modules.system.service.DictItemService;
import com.zhul.erp.modules.warehouse.entity.PurchaseReceiptDO;
import com.zhul.erp.modules.warehouse.entity.PurchaseReceiptItemDO;
import com.zhul.erp.modules.warehouse.repository.PurchaseReceiptItemMapper;
import com.zhul.erp.modules.warehouse.repository.PurchaseReceiptMapper;
import com.zhul.erp.modules.warehouse.service.TransitTimeService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.stream.Collectors;

/**
 * 交付跟进（openspec sales-shipping-workbench）：到货、发货两个列表与两个清单抽屉的数据。
 * 列表在内存里算状态、筛选、计数、分页（决策 2）：进行中的订单与近期出库单数量有限。
 */
@Service
@RequiredArgsConstructor
public class DeliveryService {

    private static final int MAX_PHOTOS = 3;
    private static final BigDecimal CM3_PER_M3 = new BigDecimal("1000000");

    private final DataScopeResolver dataScopeResolver;
    private final DocPhotos docPhotos;
    private final SalesOrderMapper orderMapper;
    private final SalesOrderItemMapper itemMapper;
    private final ProformaInvoiceMapper piMapper;
    private final PurchaseLinks purchaseLinks;
    private final TransitTimeService transitTimes;
    private final DictItemService dictItems;
    private final InquiryLookups lookups;
    private final SalesItemEtaMapper etaMapper;
    private final CustomerDocExportMapper exportMapper;
    private final CustomerDocExports exports;
    private final OutboundOrderMapper outboundMapper;
    private final OutboundOrderItemMapper outboundItemMapper;
    private final OutboundBoxes outboundBoxes;
    private final LogisticsShipmentMapper shipmentMapper;
    private final PurchaseReceiptItemMapper receiptItemMapper;
    private final PurchaseReceiptMapper receiptMapper;
    private final BizAttachmentMapper attachmentMapper;
    private final MediaItemMapper mediaMapper;
    private final AttachmentService attachments;
    private final PackingPhotos packingPhotos;

    // ================================================================ 到货

    public PageResult<ArrivalRowVO> arrivals(DeliveryQuery q) {
        DataScope scope = dataScopeResolver.current();
        List<SalesOrderDO> orders = orderMapper.selectList(scope.apply(new LambdaQueryWrapper<SalesOrderDO>()
                .eq(SalesOrderDO::getTenantId, PiStore.tenantId())
                .eq(SalesOrderDO::getStatus, SalesConstants.SO_ACTIVE)
                .isNull(SalesOrderDO::getDeletedAt), SalesOrderDO::getOwnerId));
        if (orders.isEmpty()) {
            return PageResult.of(0L, List.<ArrivalRowVO>of()).withStatusCounts(Map.of());
        }
        List<Long> soIds = orders.stream().map(SalesOrderDO::getId).toList();
        Map<Long, List<SalesOrderItemDO>> items = itemsByOrder(soIds);
        Map<Long, PurchaseLinks.ItemPurchase> purchase = purchaseLinks.forSoItems(
                items.values().stream().flatMap(List::stream).map(SalesOrderItemDO::getId).toList());
        Map<Long, CustomerDocExportDO> last = exports.latestByOrder(soIds);
        Map<Long, CustomerDO> customers = lookups.customers(orders.stream().map(SalesOrderDO::getCustomerId).toList());
        Map<Long, String> piNos = piNos(orders.stream().map(SalesOrderDO::getPiId).toList());
        Map<Long, String> exporters = lookups.userNames(last.values().stream().map(CustomerDocExportDO::getOperatorId).toList());
        String kw = keyword(q.getKeyword());
        List<ArrivalRowVO> rows = new ArrayList<>(orders.size());
        for (SalesOrderDO o : orders) {
            List<SalesOrderItemDO> own = items.getOrDefault(o.getId(), List.of());
            CustomerDO c = customers.get(o.getCustomerId());
            if (kw != null && !matches(kw, o.getSoNo(), piNos.get(o.getPiId()), InquiryLookups.customerName(c))
                    && own.stream().noneMatch(i -> matches(kw, i.getModel(), i.getCustomerModel()))) {
                continue;
            }
            ArrivalRowVO r = new ArrivalRowVO();
            r.setSoId(o.getId());
            r.setSoNo(o.getSoNo());
            r.setSalesDate(o.getSalesDate());
            r.setStockType(o.getStockType());
            r.setCustomerId(o.getCustomerId());
            r.setCustomerName(InquiryLookups.customerName(c));
            r.setCustomerCountry(c == null ? null : c.getCountry());
            r.setCustomerContact(InquiryLookups.contactName(c));
            r.setCustomerType(o.getCustomerType());
            r.setPiNo(piNos.get(o.getPiId()));
            int total = 0;
            int arrived = 0;
            int full = 0;
            int partial = 0;
            int none = 0;
            int stock = 0;
            for (SalesOrderItemDO i : own) {
                ArrivalEstimator.Arrival a = ArrivalEstimator.arrival(purchase.get(i.getId()), qty(i));
                if (a.need() == 0) {
                    continue;
                }
                total += a.need();
                arrived += a.arrived();
                stock += a.stock();
                if (a.pending() == 0) {
                    full++;
                } else if (a.arrived() > 0) {
                    partial++;
                } else {
                    none++;
                }
            }
            if (total == 0) {
                continue;
            }
            CustomerDocExportDO e = last.get(o.getId());
            // 从没导出过：原本就有库存的货不算新到，免得纯现货订单一建单就进待办
            int before = e == null ? stock : Objects.requireNonNullElse(e.getArrivedQty(), 0);
            r.setTotalQty(total);
            r.setArrivedQty(arrived);
            r.setNewQty(Math.max(0, arrived - before));
            r.setFullCount(full);
            r.setPartialCount(partial);
            r.setPendingCount(none);
            if (e != null) {
                r.setLastExportAt(e.getCreateTime());
                r.setLastExportBy(exporters.get(e.getOperatorId()));
                r.setLastArrivedQty(before);
            }
            r.setStatus(arrived == 0 ? DeliveryConstants.ARRIVAL_NONE
                    : arrived > before ? DeliveryConstants.ARRIVAL_NEW : DeliveryConstants.ARRIVAL_TOLD);
            r.setCreateTime(o.getCreateTime());
            r.setCreateBy(o.getCreateBy());
            r.setUpdateTime(o.getUpdateTime());
            r.setUpdateBy(o.getUpdateBy());
            rows.add(r);
        }
        rows.sort(Comparator.comparing(ArrivalRowVO::getUpdateTime, Comparator.nullsLast(Comparator.reverseOrder()))
                .thenComparing(ArrivalRowVO::getSoId, Comparator.reverseOrder()));
        return page(rows, q, ArrivalRowVO::getStatus);
    }

    public ArrivalDetailVO arrival(Long soId) {
        SalesOrderDO o = visibleOrder(soId);
        List<SalesOrderItemDO> own = itemsByOrder(List.of(soId)).getOrDefault(soId, List.of());
        List<ArrivalLineVO> lines = arrivalLines(o, own);
        ArrivalDetailVO vo = new ArrivalDetailVO();
        vo.setSoId(o.getId());
        vo.setSoNo(o.getSoNo());
        vo.setPiNo(piNo(o));
        vo.setCustomerName(customerName(o));
        vo.setSalesDate(o.getSalesDate());
        vo.setTotalQty(lines.stream().mapToInt(ArrivalLineVO::getQuantity).sum());
        vo.setArrivedQty(lines.stream().mapToInt(ArrivalLineVO::getArrived).sum());
        CustomerDocExportDO e = exports.latestByOrder(List.of(soId)).get(soId);
        // 从没导出过：原本就有库存的货不算新到
        int before = e == null ? lines.stream().mapToInt(ArrivalLineVO::getStockQty).sum()
                : Objects.requireNonNullElse(e.getArrivedQty(), 0);
        vo.setNewQty(Math.max(0, vo.getArrivedQty() - before));
        if (e != null) {
            vo.setLastExportAt(e.getCreateTime());
            vo.setLastArrivedQty(before);
        }
        vo.setLines(lines);
        vo.setExports(exports.records(DeliveryConstants.DOC_ARRIVAL, soId));
        return vo;
    }

    /** 到货清单的型号行（含照片、推算日期、上次保存的风险天数）；导出时也用它 */
    public List<ArrivalLineVO> arrivalLines(SalesOrderDO o, List<SalesOrderItemDO> own) {
        List<Long> ids = own.stream().map(SalesOrderItemDO::getId).toList();
        Map<Long, PurchaseLinks.ItemPurchase> purchase = purchaseLinks.forSoItems(ids);
        Map<Long, SalesItemEtaDO> etas = ids.isEmpty() ? Map.of() : etaMapper.selectList(new LambdaQueryWrapper<SalesItemEtaDO>()
                        .eq(SalesItemEtaDO::getTenantId, PiStore.tenantId())
                        .in(SalesItemEtaDO::getSoItemId, ids)
                        .isNull(SalesItemEtaDO::getDeletedAt))
                .stream().collect(Collectors.toMap(SalesItemEtaDO::getSoItemId, x -> x, (a, b) -> b));
        Map<Integer, String> leadLabels = dictItems.intLabels(QuotationConstants.DICT_LEAD_TIME);
        int transit = transitTimes.defaultDays();
        LocalDate today = LocalDate.now();
        List<ArrivalLineVO> lines = new ArrayList<>(own.size());
        for (SalesOrderItemDO i : own) {
            PurchaseLinks.ItemPurchase p = purchase.get(i.getId());
            ArrivalEstimator.Arrival a = ArrivalEstimator.arrival(p, qty(i));
            if (a.need() == 0) {
                continue;
            }
            ArrivalLineVO l = new ArrivalLineVO();
            l.setSoItemId(i.getId());
            l.setLineNo(i.getLineNo());
            l.setModel(i.getModel());
            l.setCustomerModel(customerModel(i));
            l.setBrand(i.getBrand());
            l.setCategory(i.getCategory());
            l.setQuantity(a.need());
            l.setArrived(a.arrived());
            l.setPending(a.pending());
            l.setStockQty(a.stock());
            SalesItemEtaDO eta = etas.get(i.getId());
            l.setBufferDays(eta == null ? 0 : ArrivalEstimator.clampBuffer(eta.getBufferDays()));
            l.setManualDate(eta == null ? null : eta.getManualDate());
            if (a.pending() > 0) {
                ArrivalEstimator.Estimate est = ArrivalEstimator.estimate(p, qty(i), o.getSalesDate(), i.getLeadTime(),
                        i.getLeadTime() == null ? null : leadLabels.get(i.getLeadTime()), transit, today);
                l.setBaseDate(est.base());
                l.setBasis(est.basis());
                l.setLate(est.late());
                l.setCustomerDate(ArrivalEstimator.customerDate(est, l.getBufferDays(), l.getManualDate()));
            }
            lines.add(l);
        }
        fillArrivalPhotos(o.getId(), lines, own);
        return lines;
    }

    /**
     * 已到或部分到货的型号附照片：这一行的有效采购入库单上标了这个型号、可发客户的验货图片中最新的 3 张；
     * 没有时用这个型号可发客户的营销实拍前 3 张（决策 5）
     */
    private void fillArrivalPhotos(Long soId, List<ArrivalLineVO> lines, List<SalesOrderItemDO> own) {
        List<ArrivalLineVO> withGoods = lines.stream().filter(l -> l.getArrived() > 0).toList();
        lines.forEach(l -> {
            l.setPhotos(List.of());
            l.setAutoRefs(List.of());
            l.setPhotoMode(DeliveryConstants.PHOTO_AUTO);
            l.setPhotoUnavailable(0);
        });
        if (withGoods.isEmpty()) {
            return;
        }
        Map<Long, SalesOrderItemDO> byId = own.stream().collect(Collectors.toMap(SalesOrderItemDO::getId, x -> x));
        int tenant = PiStore.tenantId();
        // 型号行 → 它的有效入库单
        Map<Long, Set<Long>> receiptsByItem = new HashMap<>();
        List<PurchaseReceiptItemDO> ris = receiptItemMapper.selectList(new LambdaQueryWrapper<PurchaseReceiptItemDO>()
                .select(PurchaseReceiptItemDO::getReceiptId, PurchaseReceiptItemDO::getSoItemId)
                .in(PurchaseReceiptItemDO::getSoItemId, withGoods.stream().map(ArrivalLineVO::getSoItemId).toList())
                .isNull(PurchaseReceiptItemDO::getDeletedAt));
        Set<Long> validReceipts = ris.isEmpty() ? Set.of() : receiptMapper.selectBatchIds(ris.stream()
                        .map(PurchaseReceiptItemDO::getReceiptId).distinct().toList()).stream()
                .filter(r -> r.getDeletedAt() == null && Objects.equals(r.getStatus(), 1))
                .map(PurchaseReceiptDO::getId).collect(Collectors.toSet());
        ris.stream().filter(r -> validReceipts.contains(r.getReceiptId()))
                .forEach(r -> receiptsByItem.computeIfAbsent(r.getSoItemId(), k -> new LinkedHashSet<>()).add(r.getReceiptId()));
        Map<Long, Long> attachmentReceipt = new HashMap<>();
        if (!validReceipts.isEmpty()) {
            attachmentMapper.selectList(new LambdaQueryWrapper<BizAttachmentDO>()
                            .select(BizAttachmentDO::getId, BizAttachmentDO::getOwnerId)
                            .eq(BizAttachmentDO::getOwnerType, AttachmentService.RECEIPT)
                            .in(BizAttachmentDO::getOwnerId, validReceipts)
                            .eq(BizAttachmentDO::getKind, AttachmentService.IMAGE)
                            .isNull(BizAttachmentDO::getDeletedAt))
                    .forEach(a -> attachmentReceipt.put(a.getId(), a.getOwnerId()));
        }
        // 可发客户的验货图片：素材 → (型号, 附件)
        Map<String, List<MediaItemDO>> inspection = new HashMap<>();
        if (!attachmentReceipt.isEmpty()) {
            mediaMapper.selectList(new LambdaQueryWrapper<MediaItemDO>()
                            .eq(MediaItemDO::getTenantId, tenant)
                            .eq(MediaItemDO::getSourceTable, MediaCategory.BIZ_ATTACHMENT)
                            .in(MediaItemDO::getSourceId, attachmentReceipt.keySet())
                            .eq(MediaItemDO::getCategory, MediaCategory.INSPECTION.code())
                            .eq(MediaItemDO::getCanSend, 1)
                            .eq(MediaItemDO::getKind, AttachmentService.IMAGE)
                            .isNull(MediaItemDO::getDeletedAt)
                            .orderByDesc(MediaItemDO::getSourceId))
                    .forEach(m -> inspection.computeIfAbsent(m.getAssetKey(), k -> new ArrayList<>()).add(m));
        }
        // 型号行 → 自动带的素材 ID（同一个文件只取一次）
        Map<Long, List<Long>> chosen = new LinkedHashMap<>();
        Map<Long, String> source = new HashMap<>();
        List<String> needMarketing = new ArrayList<>();
        for (ArrivalLineVO l : withGoods) {
            SalesOrderItemDO i = byId.get(l.getSoItemId());
            String key = MediaIndexer.key(i.getBrand(), i.getModel());
            Set<Long> receipts = receiptsByItem.getOrDefault(l.getSoItemId(), Set.of());
            List<Long> ids = distinctFiles(inspection.getOrDefault(key, List.of()).stream()
                    .filter(m -> receipts.contains(attachmentReceipt.get(m.getSourceId()))).toList());
            if (!ids.isEmpty()) {
                chosen.put(l.getSoItemId(), ids);
                source.put(l.getSoItemId(), "验货");
            } else {
                needMarketing.add(key);
            }
        }
        if (!needMarketing.isEmpty()) {
            Map<String, List<MediaItemDO>> marketing = new HashMap<>();
            mediaMapper.selectList(new LambdaQueryWrapper<MediaItemDO>()
                            .eq(MediaItemDO::getTenantId, tenant)
                            .in(MediaItemDO::getAssetKey, needMarketing)
                            .eq(MediaItemDO::getSourceTable, MediaCategory.BIZ_ATTACHMENT)
                            .eq(MediaItemDO::getCategory, MediaCategory.MARKETING.code())
                            .eq(MediaItemDO::getCanSend, 1)
                            .eq(MediaItemDO::getKind, AttachmentService.IMAGE)
                            .isNull(MediaItemDO::getDeletedAt)
                            .orderByAsc(MediaItemDO::getId))
                    .forEach(m -> marketing.computeIfAbsent(m.getAssetKey(), k -> new ArrayList<>()).add(m));
            for (ArrivalLineVO l : withGoods) {
                if (!chosen.containsKey(l.getSoItemId())) {
                    SalesOrderItemDO i = byId.get(l.getSoItemId());
                    List<Long> ids = distinctFiles(marketing.getOrDefault(MediaIndexer.key(i.getBrand(), i.getModel()), List.of()));
                    if (!ids.isEmpty()) {
                        chosen.put(l.getSoItemId(), ids);
                        source.put(l.getSoItemId(), "营销实拍");
                    }
                }
            }
        }
        // 业务员选过的型号用选的（openspec feedback-1215）
        Map<Long, List<String>> picks = docPhotos.picks(DeliveryConstants.DOC_ARRIVAL, soId);
        Set<String> refs = new LinkedHashSet<>();
        for (ArrivalLineVO l : withGoods) {
            l.setAutoRefs(chosen.getOrDefault(l.getSoItemId(), List.of()).stream().map(DocPhotos::media).toList());
            refs.addAll(picks.getOrDefault(l.getSoItemId(), l.getAutoRefs()));
        }
        var resolved = docPhotos.resolve(refs);
        for (ArrivalLineVO l : withGoods) {
            List<String> pick = picks.get(l.getSoItemId());
            DocPhotos.Picked p = docPhotos.photos(pick != null ? pick : l.getAutoRefs(), resolved);
            l.setPhotos(p.photos());
            if (pick != null) {
                l.setPhotoMode(DeliveryConstants.PHOTO_MANUAL);
                l.setPhotoUnavailable(p.unavailable());
            } else {
                l.setPhotoSource(l.getPhotos().isEmpty() ? null : source.get(l.getSoItemId()));
            }
        }
    }

    /** 素材按文件去重（同一附件可能登记成多条素材），取前 MAX_PHOTOS 张的素材 ID */
    private static List<Long> distinctFiles(List<MediaItemDO> items) {
        Set<Long> files = new HashSet<>();
        return items.stream().filter(m -> files.add(m.getSourceId())).limit(MAX_PHOTOS).map(MediaItemDO::getId).toList();
    }

    // ================================================================ 发货

    public PageResult<ShipRowVO> shipments(DeliveryQuery q) {
        DataScope scope = dataScopeResolver.current();
        // 只看近 SHIP_LIST_DAYS 天打包的：已交货代的单会一直累积，不限时间列表会越来越慢
        List<OutboundOrderDO> visible = outboundMapper.selectList(scope.apply(new LambdaQueryWrapper<OutboundOrderDO>()
                .eq(OutboundOrderDO::getTenantId, PiStore.tenantId())
                .eq(OutboundOrderDO::getSource, LogisticsConstants.OB_NOTICE)
                .in(OutboundOrderDO::getStatus, LogisticsConstants.OB_PACKED, LogisticsConstants.OB_HANDED)
                .ge(OutboundOrderDO::getPackedAt, LocalDateTime.now().minusDays(DeliveryConstants.SHIP_LIST_DAYS))
                .isNull(OutboundOrderDO::getDeletedAt)
                .orderByAsc(OutboundOrderDO::getId), OutboundOrderDO::getOwnerId));
        if (visible.isEmpty()) {
            return PageResult.of(0L, List.<ShipRowVO>of()).withStatusCounts(Map.of());
        }
        // 合并打包的组按整组列（组内任一张看得到即可），组内第一张取整组最小 ID，与仓库打包、照片、导出记录一致
        List<Long> packIds = visible.stream().map(OutboundOrderDO::getPackId).filter(Objects::nonNull).distinct().toList();
        Map<Long, OutboundOrderDO> all = new java.util.TreeMap<>();
        visible.forEach(o -> all.put(o.getId(), o));
        if (!packIds.isEmpty()) {
            outboundMapper.selectList(new LambdaQueryWrapper<OutboundOrderDO>()
                            .eq(OutboundOrderDO::getTenantId, PiStore.tenantId())
                            .in(OutboundOrderDO::getPackId, packIds)
                            .in(OutboundOrderDO::getStatus, LogisticsConstants.OB_PACKED, LogisticsConstants.OB_HANDED)
                            .isNull(OutboundOrderDO::getDeletedAt))
                    .forEach(o -> all.put(o.getId(), o));
        }
        List<OutboundOrderDO> obs = new ArrayList<>(all.values());
        Map<Long, List<OutboundOrderDO>> groups = new LinkedHashMap<>();
        Map<Long, Long> anchorOfPack = new HashMap<>();
        for (OutboundOrderDO ob : obs) {
            Long anchor = ob.getPackId() == null ? ob.getId() : anchorOfPack.computeIfAbsent(ob.getPackId(), k -> ob.getId());
            groups.computeIfAbsent(anchor, k -> new ArrayList<>()).add(ob);
        }
        Map<Long, OutboundOrderDO> anchors = obs.stream().filter(o -> groups.containsKey(o.getId()))
                .collect(Collectors.toMap(OutboundOrderDO::getId, o -> o));
        Map<Long, List<OutboundBoxDO>> boxes = outboundBoxes.byOutbound(anchors.values());
        Map<Long, List<OutboundOrderItemDO>> obItems = outboundItems(obs.stream().map(OutboundOrderDO::getId).toList());
        Map<Long, SalesOrderDO> orders = orderMapper.selectBatchIds(obs.stream().map(OutboundOrderDO::getSoId).distinct().toList())
                .stream().collect(Collectors.toMap(SalesOrderDO::getId, o -> o));
        Map<Long, CustomerDO> customers = lookups.customers(obs.stream().map(OutboundOrderDO::getCustomerId).toList());
        Map<Long, CustomerDocExportDO> last = exports.latestByOutbound(anchors.keySet());
        Map<Long, String> exporters = lookups.userNames(last.values().stream().map(CustomerDocExportDO::getOperatorId).toList());
        Map<Long, PackingPhotos.Summary> photoSummary = packingPhotos.summaries(anchors.keySet());
        String kw = keyword(q.getKeyword());
        LocalDateTime recent = LocalDateTime.now().minusDays(DeliveryConstants.SHIP_PENDING_DAYS);
        List<ShipRowVO> rows = new ArrayList<>(groups.size());
        for (Map.Entry<Long, List<OutboundOrderDO>> g : groups.entrySet()) {
            OutboundOrderDO a = anchors.get(g.getKey());
            SalesOrderDO so = orders.get(a.getSoId());
            CustomerDO c = customers.get(a.getCustomerId());
            if (kw != null && g.getValue().stream().noneMatch(ob -> matches(kw, ob.getObNo(),
                    orders.get(ob.getSoId()) == null ? null : orders.get(ob.getSoId()).getSoNo(), InquiryLookups.customerName(c)))
                    && g.getValue().stream().flatMap(ob -> obItems.getOrDefault(ob.getId(), List.of()).stream())
                    .noneMatch(i -> matches(kw, i.getModel()))) {
                continue;
            }
            ShipRowVO r = new ShipRowVO();
            r.setOutboundId(a.getId());
            r.setObNo(a.getObNo());
            r.setMateObNos(g.getValue().stream().filter(o -> !o.getId().equals(a.getId())).map(OutboundOrderDO::getObNo).toList());
            r.setOutboundStatus(g.getValue().stream().allMatch(o -> o.getStatus() == LogisticsConstants.OB_HANDED)
                    ? LogisticsConstants.OB_HANDED : LogisticsConstants.OB_PACKED);
            r.setPackedAt(a.getPackedAt());
            r.setSoId(a.getSoId());
            r.setSoNo(so == null ? null : so.getSoNo());
            r.setCustomerId(a.getCustomerId());
            r.setCustomerName(InquiryLookups.customerName(c));
            r.setCustomerCountry(c == null ? null : c.getCountry());
            r.setCustomerContact(InquiryLookups.contactName(c));
            r.setCustomerType(so == null ? null : so.getCustomerType());
            List<OutboundBoxDO> bs = boxes.getOrDefault(a.getId(), List.of());
            r.setBoxCount(bs.size());
            r.setGrossWeight(bs.stream().map(OutboundBoxDO::getGrossWeight).filter(Objects::nonNull)
                    .reduce(BigDecimal.ZERO, BigDecimal::add).setScale(2, RoundingMode.HALF_UP));
            PackingPhotos.Summary ps = photoSummary.getOrDefault(a.getId(), PackingPhotos.Summary.EMPTY);
            r.setPhotoBoxCount((int) bs.stream().filter(b -> ps.boxesWithPhoto().contains(b.getBoxNo())).count());
            r.setGroupPhoto(ps.group() > 0);
            r.setUnassignedPhotoCount(ps.unassigned());
            CustomerDocExportDO e = last.get(a.getId());
            boolean exported = e != null;
            boolean repacked = exported && a.getPackedAt() != null && a.getPackedAt().isAfter(e.getCreateTime());
            if (exported) {
                r.setLastExportAt(e.getCreateTime());
                r.setLastExportBy(exporters.get(e.getOperatorId()));
            }
            r.setRepackedAfterExport(repacked);
            if (exported && !repacked) {
                r.setStatus(DeliveryConstants.SHIP_SENT);
            } else if (a.getPackedAt() != null && a.getPackedAt().isAfter(recent)) {
                r.setStatus(DeliveryConstants.SHIP_PENDING);
            } else {
                // 打包超过 30 天还没发：不进待办，但能单独筛出来
                r.setStatus(DeliveryConstants.SHIP_STALE);
            }
            r.setCreateTime(a.getCreateTime());
            r.setCreateBy(a.getCreateBy());
            r.setUpdateTime(g.getValue().stream().map(OutboundOrderDO::getUpdateTime).filter(Objects::nonNull)
                    .max(Comparator.naturalOrder()).orElse(a.getUpdateTime()));
            r.setUpdateBy(a.getUpdateBy());
            rows.add(r);
        }
        rows.sort(Comparator.comparing(ShipRowVO::getUpdateTime, Comparator.nullsLast(Comparator.reverseOrder()))
                .thenComparing(ShipRowVO::getOutboundId, Comparator.reverseOrder()));
        return page(rows, q, ShipRowVO::getStatus);
    }

    public ShippingDetailVO shipping(Long outboundId) {
        List<OutboundOrderDO> group = visibleGroup(outboundId);
        OutboundOrderDO anchor = group.get(0);
        List<Long> obIds = group.stream().map(OutboundOrderDO::getId).toList();
        Map<Long, List<OutboundOrderItemDO>> obItems = outboundItems(obIds);
        List<OutboundOrderItemDO> lines = obItems.values().stream().flatMap(List::stream).toList();
        Map<Long, OutboundOrderItemDO> lineById = lines.stream().collect(Collectors.toMap(OutboundOrderItemDO::getId, x -> x));
        List<Long> soIds = group.stream().map(OutboundOrderDO::getSoId).distinct().toList();
        Map<Long, SalesOrderDO> orders = orderMapper.selectBatchIds(soIds).stream().collect(Collectors.toMap(SalesOrderDO::getId, o -> o));
        List<SalesOrderItemDO> soItems = itemsByOrder(soIds).values().stream().flatMap(List::stream).toList();
        Map<Long, SalesOrderItemDO> soItemById = soItems.stream().collect(Collectors.toMap(SalesOrderItemDO::getId, x -> x));

        ShippingDetailVO vo = new ShippingDetailVO();
        vo.setAnchorId(anchor.getId());
        vo.setOutboundIds(obIds);
        vo.setObNos(group.stream().map(OutboundOrderDO::getObNo).toList());
        vo.setSoNos(soIds.stream().map(orders::get).filter(Objects::nonNull).map(SalesOrderDO::getSoNo).toList());
        vo.setPiNos(String.join(", ", piNos(orders.values().stream().map(SalesOrderDO::getPiId).toList()).values()));
        vo.setCustomerName(InquiryLookups.customerName(lookups.customers(List.of(anchor.getCustomerId())).get(anchor.getCustomerId())));
        vo.setOutboundStatus(group.stream().allMatch(o -> o.getStatus() == LogisticsConstants.OB_HANDED)
                ? LogisticsConstants.OB_HANDED : LogisticsConstants.OB_PACKED);
        vo.setPackedAt(anchor.getPackedAt());
        Long logisticsId = group.stream().map(OutboundOrderDO::getLogisticsId).filter(Objects::nonNull).findFirst().orElse(null);
        if (logisticsId != null) {
            LogisticsShipmentDO s = shipmentMapper.selectById(logisticsId);
            if (s != null && s.getDeletedAt() == null) {
                vo.setCarrier(s.getCarrier());
                vo.setWaybillNo(s.getWaybillNo());
                vo.setShippedDate(s.getShippedDate());
            }
        }
        // 箱子
        List<OutboundBoxDO> bs = outboundBoxes.byOutbound(List.of(anchor)).getOrDefault(anchor.getId(), List.of());
        Map<Long, List<OutboundBoxItemDO>> contents = outboundBoxes.contents(bs.stream().map(OutboundBoxDO::getId).toList());
        PackingPhotos.Photos photos = packingPhotos.photosOf(anchor.getId());
        List<BoxVO> boxes = new ArrayList<>(bs.size());
        BigDecimal gross = BigDecimal.ZERO;
        BigDecimal net = BigDecimal.ZERO;
        BigDecimal volume = BigDecimal.ZERO;
        for (OutboundBoxDO b : bs) {
            BoxVO x = new BoxVO();
            x.setBoxNo(b.getBoxNo());
            x.setLength(b.getLength());
            x.setWidth(b.getWidth());
            x.setHeight(b.getHeight());
            x.setGrossWeight(b.getGrossWeight());
            // 净重没填按毛重（仓库打包规则）
            x.setNetWeight(b.getNetWeight() != null ? b.getNetWeight() : b.getGrossWeight());
            Map<Long, BoxVO.Content> merged = new LinkedHashMap<>();
            for (OutboundBoxItemDO bi : contents.getOrDefault(b.getId(), List.of())) {
                OutboundOrderItemDO line = lineById.get(bi.getOutboundItemId());
                if (line == null) {
                    continue;
                }
                BoxVO.Content ct = merged.computeIfAbsent(line.getSoItemId(), k -> {
                    BoxVO.Content n = new BoxVO.Content();
                    n.setModel(line.getModel());
                    n.setBrand(line.getBrand());
                    n.setCustomerModel(customerModel(soItemById.get(line.getSoItemId())));
                    n.setQuantity(0);
                    return n;
                });
                ct.setQuantity(ct.getQuantity() + bi.getQuantity());
            }
            x.setContents(new ArrayList<>(merged.values()));
            x.setPhotos(photos.boxes().getOrDefault(b.getBoxNo(), List.of()));
            boxes.add(x);
            gross = gross.add(Objects.requireNonNullElse(b.getGrossWeight(), BigDecimal.ZERO));
            net = net.add(Objects.requireNonNullElse(b.getNetWeight() != null ? b.getNetWeight() : b.getGrossWeight(), BigDecimal.ZERO));
            if (b.getLength() != null && b.getWidth() != null && b.getHeight() != null) {
                volume = volume.add(BigDecimal.valueOf((long) b.getLength() * b.getWidth() * b.getHeight()));
            }
        }
        vo.setBoxes(boxes);
        vo.setBoxCount(bs.size());
        vo.setGrossWeight(gross.setScale(2, RoundingMode.HALF_UP));
        vo.setNetWeight(net.setScale(2, RoundingMode.HALF_UP));
        // 立方米，三位小数，HALF_UP
        vo.setVolume(volume.divide(CM3_PER_M3, 3, RoundingMode.HALF_UP));
        vo.setGroupPhotos(photos.group());
        vo.setUnassigned(photos.unassigned());
        vo.setItems(shipItems(group, obItems, soItems, orders));
        fillProductPhotos(anchor.getId(), vo.getItems());
        vo.setExports(exports.records(DeliveryConstants.DOC_SHIPPING, anchor.getId()));
        return vo;
    }

    /**
     * 按型号：订单全部型号的订购、本次、累计已发、剩余未发。累计已发 = 本组 + 本组之前（ID 更小）已打包、已交货代的出库单，
     * 不含已撤回、待打包的
     */
    private List<ShipItemVO> shipItems(List<OutboundOrderDO> group, Map<Long, List<OutboundOrderItemDO>> obItems,
                                       List<SalesOrderItemDO> soItems, Map<Long, SalesOrderDO> orders) {
        Set<Long> groupIds = group.stream().map(OutboundOrderDO::getId).collect(Collectors.toSet());
        long first = group.stream().mapToLong(OutboundOrderDO::getId).min().orElse(0L);
        Map<Long, Integer> thisQty = new HashMap<>();
        obItems.values().stream().flatMap(List::stream).forEach(i -> thisQty.merge(i.getSoItemId(), i.getQuantity(), Integer::sum));
        List<OutboundOrderDO> earlier = outboundMapper.selectList(new LambdaQueryWrapper<OutboundOrderDO>()
                .select(OutboundOrderDO::getId)
                .eq(OutboundOrderDO::getTenantId, PiStore.tenantId())
                .in(OutboundOrderDO::getSoId, orders.keySet())
                .in(OutboundOrderDO::getStatus, LogisticsConstants.OB_PACKED, LogisticsConstants.OB_HANDED)
                .lt(OutboundOrderDO::getId, first)
                .isNull(OutboundOrderDO::getDeletedAt));
        Map<Long, Integer> before = new HashMap<>();
        List<Long> earlierIds = earlier.stream().map(OutboundOrderDO::getId).filter(id -> !groupIds.contains(id)).toList();
        outboundItems(earlierIds).values().stream().flatMap(List::stream)
                .forEach(i -> before.merge(i.getSoItemId(), i.getQuantity(), Integer::sum));
        List<ShipItemVO> out = new ArrayList<>(soItems.size());
        for (SalesOrderItemDO i : soItems) {
            int ordered = qty(i);
            int now = thisQty.getOrDefault(i.getId(), 0);
            if (ordered == 0 && now == 0) {
                continue;
            }
            int toDate = before.getOrDefault(i.getId(), 0) + now;
            ShipItemVO x = new ShipItemVO();
            x.setSoItemId(i.getId());
            x.setSoNo(orders.get(i.getSoId()) == null ? null : orders.get(i.getSoId()).getSoNo());
            x.setModel(i.getModel());
            x.setCustomerModel(customerModel(i));
            x.setBrand(i.getBrand());
            x.setOrdered(ordered);
            x.setThisQty(now);
            x.setShippedToDate(toDate);
            x.setRemaining(Math.max(0, ordered - toDate));
            out.add(x);
        }
        return out;
    }

    // ================================================================ 清单照片可选（openspec feedback-1215）

    /** 到货清单一个型号的选图弹窗：当前照片与素材库里可选的图片（只有已到货的型号能选） */
    public PhotoCandidatesVO arrivalPhotoCandidates(Long soId, Long soItemId) {
        ArrivalLineVO l = arrivedLine(soId, soItemId);
        PhotoCandidatesVO vo = new PhotoCandidatesVO();
        vo.setSelected(l.getPhotos());
        vo.setMode(l.getPhotoMode());
        vo.setUnavailable(l.getPhotoUnavailable());
        vo.setGroups(docPhotos.candidates(l.getBrand(), l.getModel(), l.getAutoRefs()));
        return vo;
    }

    public ArrivalDetailVO saveArrivalPhotos(Long soId, Long soItemId, DocPhotoRequest req) {
        ArrivalLineVO l = arrivedLine(soId, soItemId);
        docPhotos.save(DeliveryConstants.DOC_ARRIVAL, soId, soItemId, req.isAuto() ? null : nn(req.getRefs()), l.getBrand(), l.getModel());
        return arrival(soId);
    }

    private ArrivalLineVO arrivedLine(Long soId, Long soItemId) {
        SalesOrderDO o = visibleOrder(soId);
        ArrivalLineVO l = arrivalLines(o, orderItems(soId)).stream().filter(x -> Objects.equals(x.getSoItemId(), soItemId))
                .findFirst().orElseThrow(() -> new BizException("型号不在这张订单的到货清单里，请刷新后重试"));
        if (l.getArrived() <= 0) {
            throw new BizException("这个型号还没到货，到货后才能选照片");
        }
        return l;
    }

    /** 发货清单型号汇总一行的选图弹窗 */
    public PhotoCandidatesVO shippingPhotoCandidates(Long outboundId, Long soItemId) {
        ShippingDetailVO d = shipping(outboundId);
        ShipItemVO i = shipItem(d, soItemId);
        PhotoCandidatesVO vo = new PhotoCandidatesVO();
        vo.setSelected(i.getPhotos());
        vo.setMode(docPhotos.picks(DeliveryConstants.DOC_SHIPPING, d.getAnchorId()).containsKey(soItemId)
                ? DeliveryConstants.PHOTO_MANUAL : DeliveryConstants.PHOTO_AUTO);
        vo.setUnavailable(i.getPhotoUnavailable());
        vo.setGroups(docPhotos.candidates(i.getBrand(), i.getModel(), List.of()));
        return vo;
    }

    public ShippingDetailVO saveShippingPhotos(Long outboundId, Long soItemId, DocPhotoRequest req) {
        ShippingDetailVO d = shipping(outboundId);
        ShipItemVO i = shipItem(d, soItemId);
        docPhotos.save(DeliveryConstants.DOC_SHIPPING, d.getAnchorId(), soItemId, req.isAuto() ? null : nn(req.getRefs()),
                i.getBrand(), i.getModel());
        return shipping(outboundId);
    }

    private static ShipItemVO shipItem(ShippingDetailVO d, Long soItemId) {
        return d.getItems().stream().filter(x -> Objects.equals(x.getSoItemId(), soItemId)).findFirst()
                .orElseThrow(() -> new BizException("型号不在这张发货清单里，请刷新后重试"));
    }

    private static List<String> nn(List<String> refs) {
        return refs == null ? List.of() : refs;
    }

    /** 型号汇总里业务员附的商品图（openspec feedback-1215） */
    private void fillProductPhotos(Long anchorId, List<ShipItemVO> items) {
        Map<Long, List<String>> picks = docPhotos.picks(DeliveryConstants.DOC_SHIPPING, anchorId);
        if (picks.isEmpty()) {
            return;
        }
        var resolved = docPhotos.resolve(picks.values().stream().flatMap(List::stream).toList());
        for (ShipItemVO i : items) {
            List<String> pick = picks.get(i.getSoItemId());
            if (pick != null) {
                DocPhotos.Picked p = docPhotos.photos(pick, resolved);
                i.setPhotos(p.photos());
                i.setPhotoUnavailable(p.unavailable());
            }
        }
    }

    // ================================================================ 公共

    public SalesOrderDO visibleOrder(Long soId) {
        SalesOrderDO o = soId == null ? null : orderMapper.selectById(soId);
        if (o == null || o.getDeletedAt() != null || !Objects.equals(o.getTenantId(), PiStore.tenantId())
                || !dataScopeResolver.current().canSee(o.getOwnerId())) {
            throw new BizException("销售订单不存在");
        }
        return o;
    }

    /** 出库单所在的整组（单独打包为它自己），按 ID 升序；须是来自发货通知、已打包或已交货代、订单在数据范围内 */
    public List<OutboundOrderDO> visibleGroup(Long outboundId) {
        OutboundOrderDO ob = outboundId == null ? null : outboundMapper.selectById(outboundId);
        if (ob == null || ob.getDeletedAt() != null || !Objects.equals(ob.getTenantId(), PiStore.tenantId())) {
            throw new BizException("销售出库单不存在");
        }
        List<OutboundOrderDO> group = ob.getPackId() == null ? List.of(ob) : outboundMapper.selectList(new LambdaQueryWrapper<OutboundOrderDO>()
                .eq(OutboundOrderDO::getTenantId, PiStore.tenantId())
                .eq(OutboundOrderDO::getPackId, ob.getPackId())
                .isNull(OutboundOrderDO::getDeletedAt)
                .orderByAsc(OutboundOrderDO::getId));
        // 合并打包的组按整组处理：组内任一张在数据范围内即可看、可导出，与列表口径一致
        DataScope scope = dataScopeResolver.current();
        if (group.stream().noneMatch(o -> scope.canSee(o.getOwnerId()))) {
            throw new BizException("销售出库单不存在");
        }
        if (group.stream().anyMatch(o -> o.getStatus() != LogisticsConstants.OB_PACKED && o.getStatus() != LogisticsConstants.OB_HANDED)) {
            throw new BizException("销售出库单还没打包");
        }
        return group;
    }

    /** 已校验整组可见后取组内第一张的订单（不再按数据范围卡，免得组内第一张属于别人时导出失败） */
    public SalesOrderDO groupOrder(List<OutboundOrderDO> group) {
        SalesOrderDO o = orderMapper.selectById(group.get(0).getSoId());
        if (o == null || !Objects.equals(o.getTenantId(), PiStore.tenantId())) {
            throw new BizException("销售订单不存在");
        }
        return o;
    }

    public String piNo(SalesOrderDO o) {
        return piNos(o.getPiId() == null ? List.of() : List.of(o.getPiId())).get(o.getPiId());
    }

    public String customerName(SalesOrderDO o) {
        return InquiryLookups.customerName(lookups.customers(List.of(o.getCustomerId())).get(o.getCustomerId()));
    }

    public List<SalesOrderItemDO> orderItems(Long soId) {
        return itemsByOrder(List.of(soId)).getOrDefault(soId, List.of());
    }

    /** 附件 ID → 照片（链接按调用方已校验的订单数据范围签发） */
    Map<Long, PhotoVO> photos(Collection<Long> attachmentIds) {
        List<Long> ids = attachmentIds.stream().filter(Objects::nonNull).distinct().toList();
        if (ids.isEmpty()) {
            return Map.of();
        }
        Map<Long, PhotoVO> out = new HashMap<>();
        for (BizAttachmentDO a : attachmentMapper.selectBatchIds(ids)) {
            if (a.getDeletedAt() != null || !Objects.equals(a.getTenantId(), PiStore.tenantId())) {
                continue;
            }
            PhotoVO p = new PhotoVO();
            p.setAttachmentId(a.getId());
            p.setFileName(a.getFileName());
            p.setUrl(attachments.link(a, false).url());
            out.put(a.getId(), p);
        }
        return out;
    }

    private Map<Long, List<SalesOrderItemDO>> itemsByOrder(Collection<Long> soIds) {
        if (soIds.isEmpty()) {
            return Map.of();
        }
        return itemMapper.selectList(new LambdaQueryWrapper<SalesOrderItemDO>()
                        .in(SalesOrderItemDO::getSoId, soIds)
                        .isNull(SalesOrderItemDO::getDeletedAt)
                        .orderByAsc(SalesOrderItemDO::getLineNo)
                        .orderByAsc(SalesOrderItemDO::getId))
                .stream().collect(Collectors.groupingBy(SalesOrderItemDO::getSoId, LinkedHashMap::new, Collectors.toList()));
    }

    Map<Long, List<OutboundOrderItemDO>> outboundItems(Collection<Long> obIds) {
        if (obIds.isEmpty()) {
            return Map.of();
        }
        return outboundItemMapper.selectList(new LambdaQueryWrapper<OutboundOrderItemDO>()
                        .in(OutboundOrderItemDO::getOutboundId, obIds)
                        .isNull(OutboundOrderItemDO::getDeletedAt)
                        .orderByAsc(OutboundOrderItemDO::getId))
                .stream().collect(Collectors.groupingBy(OutboundOrderItemDO::getOutboundId, LinkedHashMap::new, Collectors.toList()));
    }

    private Map<Long, String> piNos(Collection<Long> piIds) {
        List<Long> ids = piIds.stream().filter(id -> id != null && id > 0).distinct().toList();
        // HashMap：订单可能没有 PI，get(null) 要返回空而不是报错
        Map<Long, String> out = new LinkedHashMap<>();
        if (!ids.isEmpty()) {
            piMapper.selectBatchIds(ids).forEach(p -> out.put(p.getId(), p.getPiNo()));
        }
        return out;
    }

    static int qty(SalesOrderItemDO i) {
        return Math.max(0, Objects.requireNonNullElse(i.getQuantity(), 0));
    }

    static String customerModel(SalesOrderItemDO i) {
        if (i == null || !StringUtils.hasText(i.getCustomerModel()) || i.getCustomerModel().trim().equalsIgnoreCase(
                Objects.requireNonNullElse(i.getModel(), "").trim())) {
            return null;
        }
        return i.getCustomerModel().trim();
    }

    private static String keyword(String raw) {
        return StringUtils.hasText(raw) ? raw.trim().toLowerCase(Locale.ROOT) : null;
    }

    private static boolean matches(String kw, String... texts) {
        for (String t : texts) {
            if (t != null && t.toLowerCase(Locale.ROOT).contains(kw)) {
                return true;
            }
        }
        return false;
    }

    /** 按状态筛选、计数（除状态外同一口径）、分页 */
    private static <T> PageResult<T> page(List<T> rows, DeliveryQuery q, Function<T, Integer> status) {
        Map<Integer, Long> counts = rows.stream().filter(r -> status.apply(r) != null)
                .collect(Collectors.groupingBy(status, TreeMap::new, Collectors.counting()));
        Predicate<T> keep = r -> q.getStatus() == null || Objects.equals(q.getStatus(), status.apply(r));
        List<T> matched = rows.stream().filter(keep).toList();
        if (Boolean.TRUE.equals(q.getCountOnly())) {
            return PageResult.of((long) matched.size(), List.<T>of()).withStatusCounts(counts);
        }
        int size = q.getPageSize() == null || q.getPageSize() < 1 ? 20 : Math.min(q.getPageSize(), 200);
        int page = q.getPage() == null || q.getPage() < 1 ? 1 : q.getPage();
        int from = Math.min(matched.size(), (page - 1) * size);
        return PageResult.of((long) matched.size(), matched.subList(from, Math.min(matched.size(), from + size)))
                .withStatusCounts(counts);
    }
}
