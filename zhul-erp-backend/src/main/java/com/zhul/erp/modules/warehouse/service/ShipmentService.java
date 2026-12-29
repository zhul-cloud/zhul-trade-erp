package com.zhul.erp.modules.warehouse.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.utils.MigratedGuard;
import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.common.result.StatusCounts;
import com.zhul.erp.modules.attachment.service.AttachmentService;
import com.zhul.erp.modules.media.service.MediaIndexer;
import com.zhul.erp.modules.inquiry.support.CurrentUserResolver;
import com.zhul.erp.modules.inquiry.support.InquiryLookups;
import com.zhul.erp.modules.purchase.constants.PurchaseConstants;
import com.zhul.erp.modules.purchase.entity.PurchaseOrderDO;
import com.zhul.erp.modules.purchase.entity.PurchaseOrderItemDO;
import com.zhul.erp.modules.purchase.support.PurchaseLogs;
import com.zhul.erp.modules.sales.support.PiStore;
import com.zhul.erp.modules.logistics.constants.LogisticsConstants;
import com.zhul.erp.modules.logistics.entity.LogisticsShipmentDO;
import com.zhul.erp.modules.logistics.repository.LogisticsShipmentMapper;
import com.zhul.erp.modules.sales.entity.SalesOrderDO;
import com.zhul.erp.modules.sales.entity.SalesOrderItemDO;
import com.zhul.erp.modules.sales.repository.SalesOrderMapper;
import com.zhul.erp.modules.system.constants.DocumentType;
import com.zhul.erp.modules.system.doclog.DocLogs;
import com.zhul.erp.modules.system.doclog.DocRefVO;
import com.zhul.erp.modules.system.service.DocumentNumberService;
import com.zhul.erp.modules.system.service.LogService;
import com.zhul.erp.modules.warehouse.constants.WarehouseConstants;
import com.zhul.erp.modules.warehouse.dto.SaveShipmentRequest;
import com.zhul.erp.modules.warehouse.dto.ShipmentFormVO;
import com.zhul.erp.modules.warehouse.dto.ShipmentItemVO;
import com.zhul.erp.modules.warehouse.dto.ShipmentListVO;
import com.zhul.erp.modules.warehouse.dto.ShipmentPageQuery;
import com.zhul.erp.modules.warehouse.dto.ShipmentVO;
import com.zhul.erp.modules.warehouse.entity.PurchaseReceiptDO;
import com.zhul.erp.modules.warehouse.entity.PurchaseReceiptItemDO;
import com.zhul.erp.modules.warehouse.entity.SupplierShipmentDO;
import com.zhul.erp.modules.warehouse.entity.SupplierShipmentItemDO;
import com.zhul.erp.modules.warehouse.repository.PurchaseReceiptItemMapper;
import com.zhul.erp.modules.warehouse.repository.PurchaseReceiptMapper;
import com.zhul.erp.modules.warehouse.repository.SupplierShipmentItemMapper;
import com.zhul.erp.modules.warehouse.repository.SupplierShipmentMapper;
import com.zhul.erp.modules.warehouse.support.ReceivingQty;
import com.zhul.erp.modules.warehouse.support.ReceivingSupport;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 供应商发货单：采购员登记、修改、作废（按数据权限），仓库在「待收货」里查看在途的（不按采购员过滤）。
 * 事务边界：登记 / 修改 / 作废各自一个事务，含发货单、行、附件挂载与采购订单日志。
 */
@Service
@RequiredArgsConstructor
public class ShipmentService {

    private final SupplierShipmentMapper shipmentMapper;
    private final SupplierShipmentItemMapper shipmentItemMapper;
    private final PurchaseReceiptMapper receiptMapper;
    private final com.zhul.erp.modules.sales.repository.SalesOrderItemMapper soItemMapper;
    private final ReceivingSupport support;
    private final ReceivingQty receivingQty;
    private final com.zhul.erp.modules.warehouse.support.ShipProgress shipProgress;
    private final AttachmentService attachments;
    private final MediaIndexer media;
    private final DocumentNumberService documentNumberService;
    private final PurchaseLogs logs;
    private final CurrentUserResolver currentUser;
    private final InquiryLookups lookups;
    private final LogService logService;
    private final TransitTimeService transitTimes;
    private final com.zhul.erp.modules.logistics.support.LogisticsSupport logisticsSupport;
    private final com.zhul.erp.modules.crm.followup.support.FollowupHooks followupHooks;
    private final com.zhul.erp.modules.warehouse.support.WarehouseNotices notices;
    private final PurchaseReceiptItemMapper receiptItemMapper;
    private final SalesOrderMapper salesOrderMapper;
    private final LogisticsShipmentMapper logisticsShipmentMapper;
    private final DocLogs docLogs;

    // ---------------------------------------------------------------- 列表

    /** scoped：采购员侧按数据权限；pendingOnly：仓库「待收货」，只看在途、按发货日期从早到晚 */
    public PageResult<ShipmentListVO> page(ShipmentPageQuery q, boolean scoped, boolean pendingOnly) {
        return page(q, scoped, pendingOnly, keywordPoIds(q));
    }

    private PageResult<ShipmentListVO> page(ShipmentPageQuery q, boolean scoped, boolean pendingOnly, Set<Long> poIds) {
        LambdaQueryWrapper<SupplierShipmentDO> w = pageWrapper(q, scoped, pendingOnly, true, poIds);
        int size = q.getPageSize() == null || q.getPageSize() <= 0 ? 20 : Math.min(q.getPageSize(), 100);
        int page = Math.max(1, q.getPage() == null ? 1 : q.getPage());
        long total = shipmentMapper.selectCount(w);
        if (total == 0) {
            return PageResult.of(0L, List.of());
        }
        // 待收货按发货日期从早到晚；其余按列表页统一规范，更新时间倒序
        String order = pendingOnly ? "ORDER BY ship_date ASC, id ASC" : "ORDER BY update_time DESC, id DESC";
        w.last(order + " LIMIT " + (long) (page - 1) * size + ", " + size);
        return PageResult.of(total, toListVos(shipmentMapper.selectList(w)));
    }

    /** 发货跟踪列表（采购员侧，按数据权限）：同 page(q, true, false)，带各状态的数量，口径为列表除状态外的同一组条件（UI-139 第 7 批） */
    public PageResult<ShipmentListVO> listPage(ShipmentPageQuery q) {
        // 关键词先查出的采购订单 id 列表，列表和计数共用，只查一次
        Set<Long> poIds = keywordPoIds(q);
        if (Boolean.TRUE.equals(q.getCountOnly())) {
            return PageResult.of(shipmentMapper.selectCount(pageWrapper(q, true, false, true, poIds)), List.of());
        }
        return page(q, true, false, poIds).withStatusCounts(StatusCounts.of(shipmentMapper,
                pageWrapper(q, true, false, false, poIds), SupplierShipmentDO::getStatus));
    }

    /** 采购员侧（按数据权限）符合列表条件的张数，口径同 page(q, true, false) */
    public long count(ShipmentPageQuery q) {
        return shipmentMapper.selectCount(pageWrapper(q, true, false, true, keywordPoIds(q)));
    }

    /** 关键词命中的采购订单 id（采购订单号、店铺名、供应商名、型号）；没有关键词时为空 */
    private Set<Long> keywordPoIds(ShipmentPageQuery q) {
        return StringUtils.hasText(q.getKeyword()) ? support.poIdsByKeyword(q.getKeyword().trim()) : Set.of();
    }

    /** withStatus 为假时不带状态条件（状态下拉的数量用）；poIds 为 keywordPoIds 的结果 */
    private LambdaQueryWrapper<SupplierShipmentDO> pageWrapper(ShipmentPageQuery q, boolean scoped, boolean pendingOnly,
                                                               boolean withStatus, Set<Long> poIds) {
        LambdaQueryWrapper<SupplierShipmentDO> w = new LambdaQueryWrapper<SupplierShipmentDO>()
                .eq(SupplierShipmentDO::getTenantId, PiStore.tenantId())
                .isNull(SupplierShipmentDO::getDeletedAt);
        String scopeSql = scoped ? support.scopedPoSql() : null;
        if (scopeSql != null) {
            w.inSql(SupplierShipmentDO::getPoId, scopeSql);
        }
        if (pendingOnly) {
            // 仓库待收货不含直发货代的（在出运单上确认）
            w.eq(SupplierShipmentDO::getStatus, WarehouseConstants.SHIP_IN_TRANSIT).isNull(SupplierShipmentDO::getDirectForwarderId);
        } else if (withStatus && Boolean.TRUE.equals(q.getOverdue())) {
            overdue(w);
        } else if (withStatus && q.getStatus() != null) {
            w.eq(SupplierShipmentDO::getStatus, q.getStatus());
        }
        if (q.getShipFrom() != null) {
            w.ge(SupplierShipmentDO::getShipDate, q.getShipFrom());
        }
        if (q.getShipTo() != null) {
            w.le(SupplierShipmentDO::getShipDate, q.getShipTo());
        }
        if (q.getSupplierId() != null) {
            w.apply(ReceivingSupport.PO_OF_SUPPLIER_SQL, q.getSupplierId(), PiStore.tenantId());
        }
        if (StringUtils.hasText(q.getKeyword())) {
            String kw = q.getKeyword().trim();
            w.and(x -> {
                x.like(SupplierShipmentDO::getSdNo, kw).or().like(SupplierShipmentDO::getTrackingNo, kw);
                if (!poIds.isEmpty()) {
                    x.or().in(SupplierShipmentDO::getPoId, poIds);
                }
            });
        }
        return w;
    }

    /** 超期未到货：在途、预计到货日期早于今天，没有预计日期的不算，直发货代的也算；列表筛选与工作台计数共用 */
    private static LambdaQueryWrapper<SupplierShipmentDO> overdue(LambdaQueryWrapper<SupplierShipmentDO> w) {
        return w.eq(SupplierShipmentDO::getStatus, WarehouseConstants.SHIP_IN_TRANSIT)
                .lt(SupplierShipmentDO::getExpectedArrivalDate, LocalDate.now());
    }

    /** 采购员侧（按数据权限）在途发货单数与其中已过预计到货日的数；口径与发货跟踪列表「在途」筛选一致，统计全部而非一页 */
    public record TransitCounts(long inTransit, long overdue) {
    }

    public TransitCounts countScopedInTransit() {
        String scopeSql = support.scopedPoSql();
        java.util.function.Supplier<LambdaQueryWrapper<SupplierShipmentDO>> base = () -> {
            LambdaQueryWrapper<SupplierShipmentDO> w = new LambdaQueryWrapper<SupplierShipmentDO>()
                    .eq(SupplierShipmentDO::getTenantId, PiStore.tenantId())
                    .eq(SupplierShipmentDO::getStatus, WarehouseConstants.SHIP_IN_TRANSIT)
                    .isNull(SupplierShipmentDO::getDeletedAt);
            if (scopeSql != null) {
                w.inSql(SupplierShipmentDO::getPoId, scopeSql);
            }
            return w;
        };
        long inTransit = shipmentMapper.selectCount(base.get());
        long overdue = inTransit == 0 ? 0 : shipmentMapper.selectCount(overdue(base.get()));
        return new TransitCounts(inTransit, overdue);
    }

    public long countInTransit() {
        return shipmentMapper.selectCount(new LambdaQueryWrapper<SupplierShipmentDO>()
                .eq(SupplierShipmentDO::getTenantId, PiStore.tenantId())
                .eq(SupplierShipmentDO::getStatus, WarehouseConstants.SHIP_IN_TRANSIT)
                .isNull(SupplierShipmentDO::getDirectForwarderId)
                .isNull(SupplierShipmentDO::getDeletedAt));
    }

    List<ShipmentListVO> toListVos(List<SupplierShipmentDO> rows) {
        List<Long> ids = rows.stream().map(SupplierShipmentDO::getId).toList();
        Map<Long, List<SupplierShipmentItemDO>> items = itemsOf(ids);
        Map<Long, PurchaseOrderDO> pos = support.pos(rows.stream().map(SupplierShipmentDO::getPoId).toList());
        Map<Long, String> names = support.counterparties(pos.values());
        Map<Long, String> users = lookups.userNames(pos.values().stream().map(PurchaseOrderDO::getPurchaserId).toList());
        Map<Long, Long> files = attachments.counts(AttachmentService.SHIPMENT, ids);
        Map<Long, String> forwarders = logisticsSupport.supplierNames(rows.stream().map(SupplierShipmentDO::getDirectForwarderId).toList());
        Map<Long, PurchaseReceiptDO> receipts = new HashMap<>();
        if (!ids.isEmpty()) {
            receiptMapper.selectList(new LambdaQueryWrapper<PurchaseReceiptDO>()
                            .in(PurchaseReceiptDO::getShipmentId, ids)
                            .eq(PurchaseReceiptDO::getStatus, WarehouseConstants.GR_VALID)
                            .isNull(PurchaseReceiptDO::getDeletedAt))
                    .forEach(r -> receipts.put(r.getShipmentId(), r));
        }
        List<ShipmentListVO> out = new ArrayList<>(rows.size());
        for (SupplierShipmentDO s : rows) {
            List<SupplierShipmentItemDO> lines = items.getOrDefault(s.getId(), List.of());
            PurchaseOrderDO p = pos.get(s.getPoId());
            ShipmentListVO vo = new ShipmentListVO();
            vo.setMigrated(MigratedGuard.isMigrated(s.getMigrated()));
            vo.setId(s.getId());
            vo.setSdNo(s.getSdNo());
            vo.setDirectForwarderId(s.getDirectForwarderId());
            vo.setDirectForwarderName(s.getDirectForwarderId() == null ? null : forwarders.get(s.getDirectForwarderId()));
            vo.setLogisticsId(s.getLogisticsId());
            vo.setPoId(s.getPoId());
            vo.setPoNo(p == null ? null : p.getPoNo());
            vo.setSupplierName(names.get(s.getPoId()));
            vo.setShop(p != null && p.getChannel() != null && p.getChannel() != PurchaseConstants.CHANNEL_SUPPLIER);
            vo.setCarrier(s.getCarrier());
            vo.setTrackingNo(s.getTrackingNo());
            vo.setShipDate(s.getShipDate());
            vo.setExpectedArrivalDate(s.getExpectedArrivalDate());
            vo.setArrivalOverdue(s.getStatus() == WarehouseConstants.SHIP_IN_TRANSIT && s.getExpectedArrivalDate() != null
                    && s.getExpectedArrivalDate().isBefore(LocalDate.now()));
            vo.setItemCount(lines.size());
            vo.setTotalQuantity(lines.stream().mapToInt(SupplierShipmentItemDO::getQuantity).sum());
            vo.setItems(lines.stream().map(ShipmentService::itemVo).toList());
            vo.setAttachmentCount(files.getOrDefault(s.getId(), 0L).intValue());
            vo.setSource(s.getSource());
            vo.setSourceName(WarehouseConstants.SHIP_SOURCE_NAMES.get(s.getSource()));
            vo.setStatus(s.getStatus());
            vo.setStatusName(WarehouseConstants.SHIP_STATUS_NAMES.get(s.getStatus()));
            vo.setVoidReason(s.getVoidReason());
            vo.setNote(s.getNote());
            vo.setPurchaserId(p == null ? null : p.getPurchaserId());
            vo.setPurchaserName(p == null ? null : users.get(p.getPurchaserId()));
            PurchaseReceiptDO r = receipts.get(s.getId());
            vo.setReceiptId(r == null ? null : r.getId());
            vo.setGrNo(r == null ? null : r.getGrNo());
            vo.setCreateTime(s.getCreateTime());
            vo.setCreateBy(s.getCreateBy());
            vo.setUpdateTime(s.getUpdateTime());
            vo.setUpdateBy(s.getUpdateBy());
            out.add(vo);
        }
        return out;
    }

    private static ShipmentItemVO itemVo(SupplierShipmentItemDO i) {
        ShipmentItemVO x = new ShipmentItemVO();
        x.setId(i.getId());
        x.setPoItemId(i.getPoItemId());
        x.setModel(i.getModel());
        x.setBrand(i.getBrand());
        x.setCategory(i.getCategory());
        x.setQuantity(i.getQuantity());
        return x;
    }

    public Map<Long, List<SupplierShipmentItemDO>> itemsOf(List<Long> shipmentIds) {
        if (shipmentIds.isEmpty()) {
            return Map.of();
        }
        return shipmentItemMapper.selectList(new LambdaQueryWrapper<SupplierShipmentItemDO>()
                        .in(SupplierShipmentItemDO::getShipmentId, shipmentIds)
                        .isNull(SupplierShipmentItemDO::getDeletedAt)
                        .orderByAsc(SupplierShipmentItemDO::getId))
                .stream().collect(Collectors.groupingBy(SupplierShipmentItemDO::getShipmentId, LinkedHashMap::new, Collectors.toList()));
    }

    // ---------------------------------------------------------------- 详情与表单

    public ShipmentVO detail(Long id, boolean scoped) {
        SupplierShipmentDO s = visible(id, scoped);
        ShipmentVO vo = new ShipmentVO();
        ShipmentListVO head = toListVos(List.of(s)).get(0);
        vo.setShipment(head);
        vo.setAttachments(attachments.listOf(AttachmentService.SHIPMENT, id));
        vo.setEditable(s.getStatus() == WarehouseConstants.SHIP_IN_TRANSIT);
        vo.setRelated(related(s, head));
        vo.setLogs(docLogs.list(DocumentType.SD, id));
        return vo;
    }

    /** 详情页：每行补订单数量与已入库数量，列出关联单据（change warehouse-logistics-docs） */
    private List<DocRefVO> related(SupplierShipmentDO s, ShipmentListVO head) {
        Map<Long, Integer> orderQty = support.poItems(s.getPoId()).stream()
                .collect(Collectors.toMap(PurchaseOrderItemDO::getId, PurchaseOrderItemDO::getQuantity, Integer::sum));
        List<PurchaseReceiptDO> receipts = receiptMapper.selectList(new LambdaQueryWrapper<PurchaseReceiptDO>()
                .eq(PurchaseReceiptDO::getShipmentId, s.getId())
                .isNull(PurchaseReceiptDO::getDeletedAt)
                .orderByAsc(PurchaseReceiptDO::getId));
        List<Long> valid = receipts.stream().filter(r -> r.getStatus() == WarehouseConstants.GR_VALID).map(PurchaseReceiptDO::getId).toList();
        Map<Long, Integer> received = valid.isEmpty() ? Map.of() : receiptItemMapper.selectList(new LambdaQueryWrapper<PurchaseReceiptItemDO>()
                        .in(PurchaseReceiptItemDO::getReceiptId, valid)
                        .isNull(PurchaseReceiptItemDO::getDeletedAt))
                .stream().filter(i -> i.getShipmentItemId() != null)
                .collect(Collectors.groupingBy(PurchaseReceiptItemDO::getShipmentItemId, Collectors.summingInt(PurchaseReceiptItemDO::getReceivedQty)));
        head.getItems().forEach(i -> {
            i.setOrderQty(orderQty.get(i.getPoItemId()));
            i.setReceivedQty(received.getOrDefault(i.getId(), 0));
        });
        List<DocRefVO> out = new ArrayList<>(8);
        PurchaseOrderDO p = support.po(s.getPoId(), false);
        // 采购订单写综合状态（发货进度），和采购订单详情页头一致（UI-139 C14）
        out.add(shipProgress.poRef(p, p.getPoNo()));
        receipts.forEach(r -> out.add(new DocRefVO(DocumentType.GR.name(), r.getId(), r.getGrNo(), r.getStatus(),
                WarehouseConstants.GR_STATUS_NAMES.get(r.getStatus()))));
        LogisticsShipmentDO sh = s.getLogisticsId() == null ? null : logisticsShipmentMapper.selectById(s.getLogisticsId());
        if (sh != null) {
            out.add(new DocRefVO(DocumentType.SH.name(), sh.getId(), sh.getShNo(), sh.getStatus(),
                    LogisticsConstants.SH_STATUS_NAMES.get(sh.getStatus())));
        }
        List<Long> soItemIds = itemsOf(List.of(s.getId())).getOrDefault(s.getId(), List.of()).stream()
                .map(SupplierShipmentItemDO::getSoItemId).filter(Objects::nonNull).distinct().toList();
        List<Long> soIds = soItemIds.isEmpty() ? List.of()
                : soItemMapper.selectBatchIds(soItemIds).stream().map(SalesOrderItemDO::getSoId).distinct().toList();
        if (!soIds.isEmpty()) {
            salesOrderMapper.selectBatchIds(soIds).forEach(o -> out.add(new DocRefVO(DocumentType.SO.name(), o.getId(), o.getSoNo(), null, null)));
        }
        return out;
    }

    // ---------------------------------------------------------------- 备注与附件

    @Transactional(rollbackFor = Exception.class)
    public ShipmentVO remark(Long id, String remark) {
        visible(id, true);
        SupplierShipmentDO s = lockShipment(id);
        requireNotVoid(s);
        String text = remark == null ? "" : remark.trim();
        s.setNote(text);
        shipmentMapper.updateById(s);
        docLogs.add(DocumentType.SD, id, "修改备注", text.isEmpty() ? "清空备注" : text);
        return detail(id, true);
    }

    @Transactional(rollbackFor = Exception.class)
    public ShipmentVO attach(Long id, List<Long> ids) {
        visible(id, true);
        SupplierShipmentDO s = lockShipment(id);
        requireInTransit(s, "上传附件");
        attachments.attach(AttachmentService.SHIPMENT, id, ids);
        indexMedia(s, new SaveShipmentRequest());
        docLogs.add(DocumentType.SD, id, "上传附件", ids.size() + " 个");
        return detail(id, true);
    }

    @Transactional(rollbackFor = Exception.class)
    public ShipmentVO removeAttachment(Long id, Long attachmentId) {
        visible(id, true);
        SupplierShipmentDO s = lockShipment(id);
        requireInTransit(s, "删除附件");
        attachments.remove(AttachmentService.SHIPMENT, id, attachmentId);
        indexMedia(s, new SaveShipmentRequest());
        docLogs.add(DocumentType.SD, id, "删除附件", "");
        return detail(id, true);
    }

    private static void requireNotVoid(SupplierShipmentDO s) {
        if (s.getStatus() == WarehouseConstants.SHIP_VOID) {
            throw new BizException("发货单已作废");
        }
    }

    /** 采购订单详情里查看它的发货单：只认这张订单下的发货单 */
    public ShipmentVO detailOfPo(Long poId, Long shipmentId) {
        SupplierShipmentDO s = visible(shipmentId, true);
        if (!Objects.equals(s.getPoId(), poId)) {
            throw new BizException("发货单不存在");
        }
        return detail(shipmentId, true);
    }

    /** 登记（shipmentId 为空）或修改发货单的表单 */
    public ShipmentFormVO form(Long poId, Long shipmentId) {
        SupplierShipmentDO s = shipmentId == null ? null : visible(shipmentId, true);
        PurchaseOrderDO p = support.po(s == null ? poId : s.getPoId(), true);
        List<PurchaseOrderItemDO> lines = support.poItems(p.getId());
        Map<Long, Integer> shipped = receivingQty.shippedByPoItem(lines.stream().map(PurchaseOrderItemDO::getId).toList());
        Map<Long, Integer> mine = s == null ? Map.of() : itemsOf(List.of(s.getId())).getOrDefault(s.getId(), List.of()).stream()
                .collect(Collectors.toMap(SupplierShipmentItemDO::getPoItemId, SupplierShipmentItemDO::getQuantity, Integer::sum));
        Map<Long, String> categories = support.categories(lines.stream().map(PurchaseOrderItemDO::getRequirementId).toList());
        Map<Long, Long> customers = customerBySoItem(lines.stream().map(PurchaseOrderItemDO::getSoItemId).toList());
        ShipmentFormVO vo = new ShipmentFormVO();
        vo.setPoId(p.getId());
        vo.setPoNo(p.getPoNo());
        vo.setSupplierName(support.counterparties(List.of(p)).get(p.getId()));
        if (s != null) {
            vo.setShipmentId(s.getId());
            vo.setDirectForwarderId(s.getDirectForwarderId());
            vo.setCarrier(s.getCarrier());
            vo.setTrackingNo(s.getTrackingNo());
            vo.setShipDate(s.getShipDate());
            vo.setExpectedArrivalDate(s.getExpectedArrivalDate());
            vo.setNote(s.getNote());
            vo.setAttachments(attachments.listOf(AttachmentService.SHIPMENT, s.getId()));
        } else {
            vo.setShipDate(LocalDate.now());
            vo.setAttachments(List.of());
        }
        List<ShipmentFormVO.Line> out = new ArrayList<>();
        for (PurchaseOrderItemDO i : lines) {
            int done = shipped.getOrDefault(i.getId(), 0);
            int own = mine.getOrDefault(i.getId(), 0);
            int max = Math.max(0, i.getQuantity() - done) + own;
            if (max <= 0 && own == 0) {
                continue;
            }
            ShipmentFormVO.Line x = new ShipmentFormVO.Line();
            x.setPoItemId(i.getId());
            x.setModel(i.getModel());
            x.setBrand(i.getBrand());
            x.setCategory(categories.get(i.getRequirementId()));
            x.setCustomerId(customers.get(i.getSoItemId()));
            x.setOrderedQty(i.getQuantity());
            x.setShippedQty(done - own);
            x.setMaxQuantity(max);
            x.setQuantity(s == null ? max : own);
            out.add(x);
        }
        vo.setLines(out);
        return vo;
    }

    // ---------------------------------------------------------------- 登记、修改、作废

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public ShipmentVO create(SaveShipmentRequest req) {
        PurchaseOrderDO p = support.lockPo(req.getPoId(), true);
        requireOrdered(p, "确认下单后才能登记发货");
        SupplierShipmentDO s = new SupplierShipmentDO();
        s.setTenantId(PiStore.tenantId());
        s.setSdNo(documentNumberService.next(DocumentType.SD));
        s.setPoId(p.getId());
        s.setSource(WarehouseConstants.SHIP_BY_BUYER);
        s.setStatus(WarehouseConstants.SHIP_IN_TRANSIT);
        s.setVoidReason("");
        fill(s, req);
        direct(s, req);
        arrival(s, p, req);
        shipmentMapper.insert(s);
        String text = writeItems(s, p, req.getItems(), Map.of());
        requireOneCustomer(s);
        attachments.attach(AttachmentService.SHIPMENT, s.getId(), req.getAttachmentIds());
        indexMedia(s, req);
        logs.add(p.getId(), "登记发货", s.getSdNo() + "：" + text + trackingText(s), currentUser.resolve());
        docLogs.add(DocumentType.SD, s.getId(), "登记发货", text + trackingText(s));
        logService.recordOperateLog(WarehouseConstants.MENU_SHIPMENT, "登记发货", null,
                Map.of("sdNo", s.getSdNo(), "poNo", p.getPoNo(), "items", text));
        followupHooks.purchaseChanged(p.getId());
        notices.shipped(s, p, itemsOf(List.of(s.getId())).getOrDefault(s.getId(), List.of()));
        return detail(s.getId(), true);
    }

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public ShipmentVO update(Long id, SaveShipmentRequest req) {
        SupplierShipmentDO s = visible(id, true);
        PurchaseOrderDO p = support.lockPo(s.getPoId(), true);
        s = lockShipment(id);
        requireInTransit(s, "修改");
        requireOrdered(p, "确认下单后才能登记发货");
        List<SupplierShipmentItemDO> old = itemsOf(List.of(id)).getOrDefault(id, List.of());
        Map<Long, Integer> own = old.stream()
                .collect(Collectors.toMap(SupplierShipmentItemDO::getPoItemId, SupplierShipmentItemDO::getQuantity, Integer::sum));
        String before = old.stream().map(i -> i.getModel() + " × " + i.getQuantity()).collect(Collectors.joining("、")) + trackingText(s);
        if (s.getLogisticsId() != null && !java.util.Objects.equals(s.getDirectForwarderId(), req.getDirectForwarderId())) {
            throw new BizException("直发货已放进出运单，不能改收货方");
        }
        fill(s, req);
        direct(s, req);
        arrival(s, p, req);
        shipmentMapper.updateById(s);
        old.forEach(i -> {
            i.setDeletedAt(LocalDateTime.now());
            shipmentItemMapper.updateById(i);
        });
        String after = writeItems(s, p, req.getItems(), own) + trackingText(s);
        requireOneCustomer(s);
        attachments.sync(AttachmentService.SHIPMENT, id, req.getAttachmentIds());
        indexMedia(s, req);
        logs.add(p.getId(), "修改发货", s.getSdNo() + "：" + before + " → " + after, currentUser.resolve());
        docLogs.add(DocumentType.SD, id, "修改", before + " → " + after);
        logService.recordOperateLog(WarehouseConstants.MENU_SHIPMENT, "修改发货", Map.of("sdNo", s.getSdNo(), "items", before),
                Map.of("sdNo", s.getSdNo(), "items", after));
        followupHooks.purchaseChanged(p.getId());
        return detail(id, true);
    }

    /** 发货图片与视频进素材库「供方发货」：按标注（默认发货单的全部型号）建索引 */
    private void indexMedia(SupplierShipmentDO s, SaveShipmentRequest req) {
        List<MediaIndexer.ModelRef> models = itemsOf(List.of(s.getId())).getOrDefault(s.getId(), List.of()).stream()
                .map(i -> new MediaIndexer.ModelRef(i.getBrand(), i.getModel())).toList();
        media.indexDocument(AttachmentService.SHIPMENT, s.getId(), s.getTenantId(), models, req.getAttachmentModels());
    }

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public ShipmentVO voidShipment(Long id, String reason) {
        SupplierShipmentDO s = visible(id, true);
        PurchaseOrderDO p = support.lockPo(s.getPoId(), true);
        s = lockShipment(id);
        if (s.getStatus() == WarehouseConstants.SHIP_RECEIVED) {
            throw new BizException("已入库的发货单不能作废，有问题请在到货差异里处理");
        }
        requireInTransit(s, "作废");
        if (s.getLogisticsId() != null) {
            throw new BizException("直发货已放进出运单，请先从出运单里移出");
        }
        String why = reason.trim();
        s.setStatus(WarehouseConstants.SHIP_VOID);
        s.setVoidReason(why);
        shipmentMapper.updateById(s);
        logs.add(p.getId(), "作废发货", s.getSdNo() + "，原因：" + why + "；数量回到未发", currentUser.resolve());
        docLogs.add(DocumentType.SD, id, "作废", why);
        logService.recordOperateLog(WarehouseConstants.MENU_SHIPMENT, "作废发货", Map.of("sdNo", s.getSdNo(), "status", "在途"),
                Map.of("sdNo", s.getSdNo(), "status", "已作废", "reason", why));
        media.retireDocument(AttachmentService.SHIPMENT, id, s.getTenantId());
        followupHooks.purchaseChanged(p.getId());
        return detail(id, true);
    }

    /** 预计到货日期：采购员填了用填的（不能早于发货日期），没填按快递时效估算 */
    private void arrival(SupplierShipmentDO s, PurchaseOrderDO p, SaveShipmentRequest req) {
        if (req.getExpectedArrivalDate() != null) {
            if (req.getExpectedArrivalDate().isBefore(s.getShipDate())) {
                throw new BizException("预计到货日期不能早于发货日期");
            }
            s.setExpectedArrivalDate(req.getExpectedArrivalDate());
        } else {
            s.setExpectedArrivalDate(transitTimes.estimate(p, s.getCarrier(), s.getShipDate()).getDate());
        }
    }

    /** 直发货代：货代须是启用的服务商 */
    private void direct(SupplierShipmentDO s, SaveShipmentRequest req) {
        if (req.getDirectForwarderId() != null) {
            logisticsSupport.requireForwarder(req.getDirectForwarderId());
        }
        s.setDirectForwarderId(req.getDirectForwarderId());
    }

    /** 直发货代的发货单只能是同一个客户的型号（出运单按客户组单） */
    private void requireOneCustomer(SupplierShipmentDO s) {
        if (s.getDirectForwarderId() == null) {
            return;
        }
        List<Long> soItemIds = itemsOf(List.of(s.getId())).getOrDefault(s.getId(), List.of()).stream()
                .map(SupplierShipmentItemDO::getSoItemId).distinct().toList();
        java.util.Set<Long> customers = directCustomers(soItemIds);
        if (customers.size() > 1) {
            throw new BizException("直发货代时只能选同一个客户的型号");
        }
        // 只能用公司货代或这个客户的指定货代，其他客户的指定货代不能用（audit BUS-084）
        logisticsSupport.requireForwarder(s.getDirectForwarderId(), customers.size() == 1 ? customers.iterator().next() : null);
    }

    /** 订单型号行 → 所属客户（发货表单按行标出，直发货代按客户过滤货代） */
    private Map<Long, Long> customerBySoItem(List<Long> soItemIds) {
        List<Long> ids = soItemIds.stream().filter(Objects::nonNull).distinct().toList();
        if (ids.isEmpty()) {
            return Map.of();
        }
        List<SalesOrderItemDO> items = soItemMapper.selectBatchIds(ids);
        Map<Long, SalesOrderDO> orders = logisticsSupport.orders(items.stream().map(SalesOrderItemDO::getSoId).toList());
        Map<Long, Long> out = new java.util.HashMap<>(items.size() * 2);
        for (SalesOrderItemDO i : items) {
            SalesOrderDO o = orders.get(i.getSoId());
            if (o != null) {
                out.put(i.getId(), o.getCustomerId());
            }
        }
        return out;
    }

    /** 订单型号行所属的客户 */
    public java.util.Set<Long> directCustomers(List<Long> soItemIds) {
        return logisticsSupport.orders(soItemIds.isEmpty() ? List.of() : soItemMapper.selectBatchIds(soItemIds).stream()
                        .map(com.zhul.erp.modules.sales.entity.SalesOrderItemDO::getSoId).toList())
                .values().stream().map(com.zhul.erp.modules.sales.entity.SalesOrderDO::getCustomerId).collect(java.util.stream.Collectors.toSet());
    }

    /** 登记发货时估算预计到货日期 */
    public com.zhul.erp.modules.warehouse.dto.ArrivalEstimateVO estimate(Long poId, String carrier, LocalDate shipDate) {
        return transitTimes.estimate(support.po(poId, true), carrier, shipDate == null ? LocalDate.now() : shipDate);
    }

    private static void fill(SupplierShipmentDO s, SaveShipmentRequest req) {
        if (req.getShipDate().isAfter(LocalDate.now())) {
            throw new BizException("发货日期不能晚于今天");
        }
        s.setCarrier(ReceivingSupport.trim(req.getCarrier()));
        s.setTrackingNo(ReceivingSupport.trim(req.getTrackingNo()));
        s.setShipDate(req.getShipDate());
        s.setNote(ReceivingSupport.trim(req.getNote()));
    }

    /**
     * 写发货行：每行数量大于 0 且不超过未发数量（修改时加上本单原数量 own）；返回「A × 40、C × 10」。
     * 未发数量 = 订购数量 − 已发数量（口径见 ReceivingQty）。
     */
    String writeItems(SupplierShipmentDO s, PurchaseOrderDO p, List<SaveShipmentRequest.Line> lines, Map<Long, Integer> own) {
        Map<Long, PurchaseOrderItemDO> poItems = support.poItems(p.getId()).stream()
                .collect(Collectors.toMap(PurchaseOrderItemDO::getId, i -> i));
        Map<Long, Integer> wanted = new LinkedHashMap<>();
        for (SaveShipmentRequest.Line l : lines) {
            if (!poItems.containsKey(l.getPoItemId())) {
                throw new BizException("型号不属于这张采购订单");
            }
            if (wanted.containsKey(l.getPoItemId())) {
                throw new BizException("同一个型号不能重复填写");
            }
            if (l.getQuantity() == null || l.getQuantity() <= 0) {
                throw new BizException(poItems.get(l.getPoItemId()).getModel() + " 的发货数量须大于 0");
            }
            wanted.put(l.getPoItemId(), l.getQuantity());
        }
        Map<Long, Integer> shipped = receivingQty.shippedByPoItem(poItems.keySet());
        Map<Long, String> categories = support.categories(poItems.values().stream().map(PurchaseOrderItemDO::getRequirementId).toList());
        List<String> text = new ArrayList<>();
        for (Map.Entry<Long, Integer> e : wanted.entrySet()) {
            PurchaseOrderItemDO i = poItems.get(e.getKey());
            int max = Math.max(0, i.getQuantity() - shipped.getOrDefault(i.getId(), 0)) + own.getOrDefault(i.getId(), 0);
            if (e.getValue() > max) {
                throw new BizException(max == 0 ? i.getModel() + " 已经发完了" : i.getModel() + " 最多还能发 " + max + " 个");
            }
            SupplierShipmentItemDO x = new SupplierShipmentItemDO();
            x.setTenantId(s.getTenantId());
            x.setShipmentId(s.getId());
            x.setPoItemId(i.getId());
            x.setRequirementId(i.getRequirementId());
            x.setSoItemId(i.getSoItemId());
            x.setProductId(i.getProductId());
            x.setModel(i.getModel());
            x.setBrand(i.getBrand());
            x.setCategory(Objects.requireNonNullElse(categories.get(i.getRequirementId()), ""));
            x.setQuantity(e.getValue());
            shipmentItemMapper.insert(x);
            text.add(i.getModel() + " × " + e.getValue());
        }
        return String.join("、", text);
    }

    private static String trackingText(SupplierShipmentDO s) {
        String t = (s.getCarrier() + " " + s.getTrackingNo()).trim();
        return t.isEmpty() ? "" : "（" + t + "）";
    }

    static void requireOrdered(PurchaseOrderDO p, String draftMessage) {
        if (p.getStatus() == PurchaseConstants.PO_DRAFT) {
            throw new BizException(draftMessage);
        }
        if (p.getStatus() != PurchaseConstants.PO_ORDERED) {
            throw new BizException("采购订单已取消");
        }
    }

    private static void requireInTransit(SupplierShipmentDO s, String action) {
        if (s.getStatus() == WarehouseConstants.SHIP_RECEIVED) {
            throw new BizException("已入库的发货单不能" + action);
        }
        if (s.getStatus() != WarehouseConstants.SHIP_IN_TRANSIT) {
            throw new BizException("发货单已作废");
        }
    }

    /** scoped 为 true 时按采购订单的采购员校验数据权限 */
    SupplierShipmentDO visible(Long id, boolean scoped) {
        SupplierShipmentDO s = id == null ? null : shipmentMapper.selectById(id);
        if (s == null || s.getDeletedAt() != null || !Objects.equals(s.getTenantId(), PiStore.tenantId())) {
            throw new BizException("发货单不存在");
        }
        if (scoped) {
            PurchaseOrderDO p = support.po(s.getPoId(), false);
            if (!support.scope().canSee(p.getPurchaserId())) {
                throw new BizException("发货单不存在");
            }
        }
        return s;
    }

    /** 加锁取发货单（修改、作废、入库都经过这里）：历史迁移的发货单只读 */
    SupplierShipmentDO lockShipment(Long id) {
        shipmentMapper.lockById(id);
        SupplierShipmentDO s = shipmentMapper.selectById(id);
        if (s != null) {
            MigratedGuard.requireEditable(s.getMigrated());
        }
        return s;
    }
}
