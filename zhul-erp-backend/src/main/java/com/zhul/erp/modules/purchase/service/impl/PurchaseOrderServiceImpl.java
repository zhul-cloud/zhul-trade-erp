package com.zhul.erp.modules.purchase.service.impl;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.utils.MigratedGuard;
import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.common.utils.MoneyText;
import com.zhul.erp.framework.security.DataScopeResolver;
import com.zhul.erp.modules.inquiry.support.CurrentUserResolver;
import com.zhul.erp.modules.inquiry.support.InquiryLookups;
import com.zhul.erp.modules.masterdata.dto.PaymentTermDTO;
import com.zhul.erp.modules.masterdata.entity.CustomerDO;
import com.zhul.erp.modules.masterdata.entity.SupplierDO;
import com.zhul.erp.modules.masterdata.repository.SupplierMapper;
import com.zhul.erp.modules.masterdata.support.PaymentTerms;
import com.zhul.erp.modules.purchase.constants.PurchaseConstants;
import com.zhul.erp.modules.purchase.dto.CancelPurchaseOrderRequest;
import com.zhul.erp.modules.purchase.dto.ConfirmPurchaseOrderRequest;
import com.zhul.erp.modules.purchase.dto.MoveItemsRequest;
import com.zhul.erp.modules.attachment.service.AttachmentService;
import com.zhul.erp.modules.purchase.dto.RegisterInvoiceRequest;
import java.math.RoundingMode;
import com.zhul.erp.modules.purchase.dto.PurchaseOrderListVO;
import com.zhul.erp.modules.purchase.dto.PurchaseOrderPageQuery;
import com.zhul.erp.modules.purchase.dto.PurchaseOrderStatsVO;
import com.zhul.erp.modules.purchase.dto.PurchaseOrderVO;
import com.zhul.erp.modules.purchase.dto.SavePurchaseOrderRequest;
import com.zhul.erp.modules.purchase.dto.ShipFields;
import com.zhul.erp.modules.purchase.entity.PurchaseOrderAttachmentDO;
import com.zhul.erp.modules.purchase.entity.PurchaseOrderDO;
import com.zhul.erp.modules.purchase.entity.PurchaseOrderFeeDO;
import com.zhul.erp.modules.purchase.entity.PurchaseOrderItemDO;
import com.zhul.erp.modules.purchase.entity.PurchaseOrderLogDO;
import com.zhul.erp.modules.purchase.entity.PurchaseRequirementDO;
import com.zhul.erp.modules.purchase.repository.PurchaseOrderAttachmentMapper;
import com.zhul.erp.modules.purchase.repository.PurchaseOrderFeeMapper;
import com.zhul.erp.modules.purchase.repository.PurchaseOrderItemMapper;
import com.zhul.erp.modules.purchase.repository.PurchaseOrderLogMapper;
import com.zhul.erp.modules.purchase.repository.PurchaseOrderMapper;
import com.zhul.erp.modules.purchase.repository.PurchaseRequirementMapper;
import com.zhul.erp.modules.purchase.service.PurchaseOrderService;
import com.zhul.erp.modules.masterdata.dto.CreateSupplierFromChannelRequest;
import com.zhul.erp.modules.masterdata.dto.SupplierCreateResultVO;
import com.zhul.erp.modules.purchase.support.Counterparty;
import com.zhul.erp.modules.purchase.support.OrderPurchaseProgress;
import com.zhul.erp.modules.purchase.support.PurchaseCalc;
import com.zhul.erp.modules.purchase.purchasereturn.PurchaseReturnConstants;
import com.zhul.erp.modules.purchase.purchasereturn.entity.PurchaseReturnDO;
import com.zhul.erp.modules.purchase.purchasereturn.repository.PurchaseReturnMapper;
import com.zhul.erp.modules.purchase.support.PurchaseDrafts;
import com.zhul.erp.modules.purchase.support.PurchaseLogs;
import com.zhul.erp.modules.purchase.support.RequirementQty;
import com.zhul.erp.modules.quotation.support.ListSort;
import com.zhul.erp.modules.sales.repository.SalesOrderItemMapper;
import com.zhul.erp.modules.sales.entity.SalesOrderItemDO;
import com.zhul.erp.modules.sales.entity.SalesOrderDO;
import com.zhul.erp.modules.sales.repository.SalesOrderMapper;
import com.zhul.erp.modules.sales.support.PiStore;
import com.zhul.erp.modules.system.constants.DocumentType;
import com.zhul.erp.modules.system.service.DocumentNumberService;
import com.zhul.erp.modules.system.service.ExchangeRateService;
import com.zhul.erp.modules.system.service.FeeTypeResolver;
import com.zhul.erp.modules.system.service.LogService;
import com.zhul.erp.modules.warehouse.constants.WarehouseConstants;
import com.zhul.erp.modules.warehouse.support.ShipProgress;
import com.zhul.erp.modules.finance.constants.FinanceConstants;
import com.zhul.erp.modules.finance.dto.PayableVO;
import com.zhul.erp.modules.finance.service.PayableQueryService;
import com.zhul.erp.modules.finance.service.PayableSyncService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import com.zhul.erp.framework.storage.StorageArea;
import com.zhul.erp.framework.storage.FileStorageService.FileLink;
import com.zhul.erp.framework.storage.FileStorageService;

@Service
@RequiredArgsConstructor
public class PurchaseOrderServiceImpl implements PurchaseOrderService {

    private static final int KEYWORD_LIMIT = 500;
    private static final String LIVE_ITEMS = "FROM purchase_order_item pi WHERE pi.po_id = purchase_order.id AND pi.deleted_at IS NULL";
    /**
     * 表头排序白名单。预计发货：「逾期未发」视图默认从早到晚排（2026-12-09 用户决定 7，UI-139 第 8 批）；
     * 草稿还没有预计发货日期，正序、倒序都排在最后（ISNULL 在前）。
     */
    private static final Map<String, String> SORTS = Map.of(
            "itemCount", "(SELECT COUNT(*) " + LIVE_ITEMS + ")",
            "totalQuantity", "(SELECT COALESCE(SUM(pi.quantity), 0) " + LIVE_ITEMS + ")",
            "totalAmount", "total_amount_cny",
            "bargainAmount", "bargain_amount",
            "expectedShipDate", "ISNULL(expected_ship_date), expected_ship_date");

    private final PurchaseOrderMapper orderMapper;
    private final PurchaseOrderItemMapper itemMapper;
    private final com.zhul.erp.modules.product.support.ProductTags productTags;
    private final com.zhul.erp.modules.sales.support.ItemRemarks itemRemarks;
    private final PurchaseOrderFeeMapper feeMapper;
    private final PurchaseOrderAttachmentMapper attachmentMapper;
    private final PurchaseOrderLogMapper logMapper;
    private final PurchaseRequirementMapper requirementMapper;
    private final SupplierMapper supplierMapper;
    private final SalesOrderMapper soMapper;
    private final PurchaseDrafts drafts;
    private final PurchaseLogs logs;
    private final RequirementQty qty;
    private final OrderPurchaseProgress progress;
    private final com.zhul.erp.modules.crm.followup.support.FollowupHooks followupHooks;
    private final FileStorageService fileStorage;
    private final DocumentNumberService documentNumberService;
    private final ExchangeRateService exchangeRateService;
    private final DataScopeResolver dataScopeResolver;
    private final CurrentUserResolver currentUser;
    private final InquiryLookups lookups;
    private final LogService logService;
    private final com.zhul.erp.modules.purchase.support.RequirementTouch touch;
    private final com.zhul.erp.modules.masterdata.service.SupplierService supplierService;
    private final com.zhul.erp.modules.warehouse.support.ReceivingQty receivingQty;
    private final com.zhul.erp.modules.warehouse.support.PurchaseReceivingLinks receivingLinks;
    private final ShipProgress shipProgress;
    private final PayableSyncService payables;
    /** 取消后的付款收尾在 finance，经 ObjectProvider 取用，避免与 PaymentService → PurchaseOrderService 形成构造循环 */
    private final org.springframework.beans.factory.ObjectProvider<com.zhul.erp.modules.finance.service.PurchaseCancelSettlement> cancelSettlement;
    private final PayableQueryService payableQuery;
    private final AttachmentService attachmentService;
    private final SalesOrderItemMapper soItemMapper;
    private final PurchaseReturnMapper purchaseReturnMapper;
    private final FeeTypeResolver feeTypes;

    /** 付款状态筛选（固定 SQL，拼在 purchase_order 的查询上） */
    private static final Map<String, String> PAY_CONDITIONS = Map.of(
            "UNPAID", payExists("f.status = 1"),
            "PARTIAL", payExists("f.status = 2"),
            "PAID", payExists("f.status = 3"),
            "CREDIT", payExists("f.credit_amount > 0"));

    private static String payExists(String cond) {
        return "EXISTS (SELECT 1 FROM fin_payable f WHERE f.source_type = 1 AND f.source_id = purchase_order.id "
                + "AND f.tenant_id = purchase_order.tenant_id AND f.deleted_at IS NULL AND " + cond + ")";
    }

    // ---------------------------------------------------------------- 列表与统计

    @Override
    public PageResult<PurchaseOrderListVO> page(PurchaseOrderPageQuery q) {
        LambdaQueryWrapper<PurchaseOrderDO> w = pageWrapper(q);
        int size = q.getPageSize() == null || q.getPageSize() <= 0 ? 20 : Math.min(q.getPageSize(), 100);
        int page = Math.max(1, q.getPage() == null ? 1 : q.getPage());
        long total = orderMapper.selectCount(w);
        if (total == 0) {
            return PageResult.of(0L, List.of());
        }
        // 列表页统一规范：默认按更新时间倒序；表头排序时按所选列
        String order = q.getSortField() != null && SORTS.containsKey(q.getSortField())
                ? ListSort.orderBy(q.getSortField(), q.getSortOrder(), SORTS) : "ORDER BY update_time DESC, id DESC";
        w.last(order + " LIMIT " + (long) (page - 1) * size + ", " + size);
        return PageResult.of(total, toListVos(orderMapper.selectList(w)));
    }

    @Override
    public long count(PurchaseOrderPageQuery q) {
        return orderMapper.selectCount(pageWrapper(q));
    }

    @Override
    public List<Long> visibleIdsOfSupplier(Long supplierId) {
        return orderMapper.selectList(scoped().select(PurchaseOrderDO::getId).eq(PurchaseOrderDO::getSupplierId, supplierId))
                .stream().map(PurchaseOrderDO::getId).toList();
    }

    /** 列表的筛选条件（含数据权限）：page 与 count 共用，数量与列表一致（供应商详情的往来单据） */
    private LambdaQueryWrapper<PurchaseOrderDO> pageWrapper(PurchaseOrderPageQuery q) {
        int tenant = PiStore.tenantId();
        LambdaQueryWrapper<PurchaseOrderDO> w = scoped();
        if (q.getStatus() != null) {
            w.eq(PurchaseOrderDO::getStatus, q.getStatus());
        }
        if (q.getSupplierId() != null) {
            w.eq(PurchaseOrderDO::getSupplierId, q.getSupplierId());
        }
        String shipCondition = ShipProgress.condition(q.getShipProgress());
        if (shipCondition != null) {
            w.apply(shipCondition);
        }
        if (q.getPurchaserId() != null) {
            w.eq(PurchaseOrderDO::getPurchaserId, q.getPurchaserId());
        }
        if (q.getStockType() != null) {
            w.eq(PurchaseOrderDO::getStockType, q.getStockType());
        }
        String payCondition = PAY_CONDITIONS.get(q.getPayStatus() == null ? "" : q.getPayStatus());
        if (payCondition != null) {
            w.apply(payCondition);
        }
        String invoice = q.getInvoiceStatus() == null ? "" : q.getInvoiceStatus();
        switch (invoice) {
            case "NONE" -> w.eq(PurchaseOrderDO::getInvoiceStatus, PurchaseConstants.INVOICE_NONE);
            case "PENDING" -> w.eq(PurchaseOrderDO::getInvoiceStatus, PurchaseConstants.INVOICE_PENDING);
            case "DONE" -> w.eq(PurchaseOrderDO::getInvoiceStatus, PurchaseConstants.INVOICE_DONE);
            case "OVERDUE" -> w.eq(PurchaseOrderDO::getInvoiceStatus, PurchaseConstants.INVOICE_PENDING)
                    .ne(PurchaseOrderDO::getStatus, PurchaseConstants.PO_CANCELLED)
                    .lt(PurchaseOrderDO::getExpectedInvoiceDate, LocalDate.now());
            default -> {
            }
        }
        LocalDate from = q.getOrderFrom();
        LocalDate to = q.getOrderTo();
        if (from != null || to != null) {
            // 草稿还没有下单日期，按创建时间落在同一范围内算，否则默认的「最近 3 个月」会把草稿全部挡掉
            w.and(x -> x.nested(y -> {
                y.isNotNull(PurchaseOrderDO::getOrderDate);
                if (from != null) {
                    y.ge(PurchaseOrderDO::getOrderDate, from);
                }
                if (to != null) {
                    y.le(PurchaseOrderDO::getOrderDate, to);
                }
            }).or().nested(y -> {
                y.isNull(PurchaseOrderDO::getOrderDate);
                if (from != null) {
                    y.ge(PurchaseOrderDO::getCreateTime, from.atStartOfDay());
                }
                if (to != null) {
                    y.lt(PurchaseOrderDO::getCreateTime, to.plusDays(1).atStartOfDay());
                }
            }));
        }
        if (StringUtils.hasText(q.getKeyword())) {
            String kw = q.getKeyword().trim();
            List<Long> supplierIds = supplierMapper.selectList(new LambdaQueryWrapper<SupplierDO>()
                            .select(SupplierDO::getId)
                            .eq(SupplierDO::getTenantId, tenant)
                            .and(x -> x.like(SupplierDO::getName, kw).or().like(SupplierDO::getShortName, kw))
                            .last("LIMIT " + KEYWORD_LIMIT))
                    .stream().map(SupplierDO::getId).toList();
            List<Long> soIds = soMapper.selectList(new LambdaQueryWrapper<SalesOrderDO>()
                            .select(SalesOrderDO::getId)
                            .eq(SalesOrderDO::getTenantId, tenant)
                            .like(SalesOrderDO::getSoNo, kw)
                            .last("LIMIT " + KEYWORD_LIMIT))
                    .stream().map(SalesOrderDO::getId).toList();
            List<Long> poIds = itemMapper.selectList(new LambdaQueryWrapper<PurchaseOrderItemDO>()
                            .select(PurchaseOrderItemDO::getPoId)
                            .eq(PurchaseOrderItemDO::getTenantId, tenant)
                            .isNull(PurchaseOrderItemDO::getDeletedAt)
                            .and(x -> {
                                x.like(PurchaseOrderItemDO::getModel, kw);
                                if (!soIds.isEmpty()) {
                                    x.or().in(PurchaseOrderItemDO::getSoId, soIds);
                                }
                            })
                            .last("LIMIT " + KEYWORD_LIMIT))
                    .stream().map(PurchaseOrderItemDO::getPoId).distinct().toList();
            w.and(x -> {
                x.like(PurchaseOrderDO::getPoNo, kw).or().like(PurchaseOrderDO::getShopName, kw);
                if (!supplierIds.isEmpty()) {
                    x.or().in(PurchaseOrderDO::getSupplierId, supplierIds);
                }
                if (!poIds.isEmpty()) {
                    x.or().in(PurchaseOrderDO::getId, poIds);
                }
            });
        }
        return w;
    }

    private List<PurchaseOrderListVO> toListVos(List<PurchaseOrderDO> rows) {
        List<Long> ids = rows.stream().map(PurchaseOrderDO::getId).toList();
        Map<Long, List<PurchaseOrderItemDO>> items = ids.isEmpty() ? Map.of()
                : itemMapper.selectList(new LambdaQueryWrapper<PurchaseOrderItemDO>()
                        .in(PurchaseOrderItemDO::getPoId, ids)
                        .isNull(PurchaseOrderItemDO::getDeletedAt))
                .stream().collect(Collectors.groupingBy(PurchaseOrderItemDO::getPoId));
        Map<Long, Long> attachments = ids.isEmpty() ? Map.of()
                : attachmentMapper.selectList(new LambdaQueryWrapper<PurchaseOrderAttachmentDO>()
                        .select(PurchaseOrderAttachmentDO::getPoId)
                        .in(PurchaseOrderAttachmentDO::getPoId, ids)
                        .isNull(PurchaseOrderAttachmentDO::getDeletedAt))
                .stream().collect(Collectors.groupingBy(PurchaseOrderAttachmentDO::getPoId, Collectors.counting()));
        Set<Long> cancelledReqs = orderCancelledRequirements(items.values().stream().flatMap(List::stream)
                .map(PurchaseOrderItemDO::getRequirementId).toList());
        Map<Long, String> soNos = soNos(items.values().stream().flatMap(List::stream).map(PurchaseOrderItemDO::getSoId).toList());
        Map<Long, String> categories = requirementCategories(items.values().stream().flatMap(List::stream)
                .map(PurchaseOrderItemDO::getRequirementId).toList());
        Map<Long, String> suppliers = supplierNames(rows.stream().map(PurchaseOrderDO::getSupplierId).toList());
        Map<Long, String> users = lookups.userNames(rows.stream().map(PurchaseOrderDO::getPurchaserId).toList());
        Map<Long, List<PurchaseOrderItemDO>> orderedLines = new HashMap<>();
        rows.stream().filter(p -> p.getStatus() == PurchaseConstants.PO_ORDERED)
                .forEach(p -> orderedLines.put(p.getId(), items.getOrDefault(p.getId(), List.of())));
        Map<Long, ShipProgress.Result> progressByPo = shipProgress.of(orderedLines);
        Map<Long, PayableVO> pays = payableQuery.statusBySources(FinanceConstants.SOURCE_PURCHASE_ORDER, ids);
        LocalDateTime now = LocalDateTime.now();
        List<PurchaseOrderListVO> out = new ArrayList<>(rows.size());
        for (PurchaseOrderDO p : rows) {
            List<PurchaseOrderItemDO> lines = items.getOrDefault(p.getId(), List.of());
            PurchaseOrderListVO vo = new PurchaseOrderListVO();
            vo.setId(p.getId());
            vo.setPoNo(p.getPoNo());
            vo.setStatus(p.getStatus());
            vo.setStatusName(PurchaseConstants.PO_STATUS_NAMES.get(p.getStatus()));
            vo.setOrderDate(p.getOrderDate());
            fillShip(vo, p, progressByPo.get(p.getId()));
            PayableVO pay = pays.get(p.getId());
            if (pay != null) {
                vo.setPayStatus(pay.getStatus());
                vo.setPayableAmount(pay.getAmount());
                vo.setPaidAmount(pay.getPaidAmount());
                vo.setCreditAmount(pay.getCreditAmount());
            }
            vo.setCreateTime(p.getCreateTime());
            if (p.getStatus() == PurchaseConstants.PO_DRAFT && p.getCreateTime() != null) {
                long days = ChronoUnit.DAYS.between(p.getCreateTime().toLocalDate(), now.toLocalDate());
                vo.setStaleDays(days > PurchaseConstants.STALE_DRAFT_DAYS ? (int) days : null);
            }
            vo.setSupplierId(p.getSupplierId());
            Counterparty cp = Counterparty.of(p);
            vo.setShop(cp.isShop());
            vo.setChannel(cp.channel());
            vo.setShopName(cp.isShop() ? cp.shopName() : null);
            vo.setSupplierName(cp.isShop() ? cp.shopTitle() : suppliers.get(p.getSupplierId()));
            vo.setStockType(p.getStockType());
            vo.setItemCount(lines.size());
            vo.setFirstModel(lines.isEmpty() ? null : lines.get(0).getModel());
            vo.setBrands(distinct(lines.stream().map(PurchaseOrderItemDO::getBrand).toList()));
            vo.setCategories(distinct(lines.stream().map(i -> categories.get(i.getRequirementId())).toList()));
            vo.setTotalQuantity(lines.stream().mapToInt(PurchaseOrderItemDO::getQuantity).sum());
            vo.setMissingPriceCount((int) lines.stream().filter(i -> i.getUnitPrice() == null).count());
            vo.setCurrencyCode(p.getCurrencyCode());
            vo.setTotalAmount(p.getTotalAmount());
            vo.setTotalAmountCny(p.getTotalAmountCny());
            vo.setBargainAmount(p.getTargetAmount().signum() == 0 ? null : p.getBargainAmount());
            vo.setBargainRate(PurchaseCalc.rate(p.getBargainAmount(), p.getTargetAmount()));
            vo.setPaymentTermsText(PaymentTerms.text(PaymentTerms.fromJson(p.getPaymentTerms())));
            vo.setInvoiceStatus(p.getInvoiceStatus());
            if (Objects.equals(p.getInvoiceRequired(), 1)) {
                vo.setInvoiceAmount(Objects.requireNonNullElse(p.getInvoiceAmount(), p.getItemAmount()));
                vo.setTaxPoint(p.getTaxPoint());
            }
            vo.setInvoiceOverdueDays(invoiceOverdueDays(p));
            vo.setAttachmentCount(attachments.getOrDefault(p.getId(), 0L).intValue());
            Map<Long, String> refs = new LinkedHashMap<>();
            lines.forEach(i -> refs.putIfAbsent(i.getSoId(), soNos.get(i.getSoId())));
            vo.setOrders(refs.entrySet().stream().map(e -> {
                PurchaseOrderListVO.SoRef r = new PurchaseOrderListVO.SoRef();
                r.setId(e.getKey());
                r.setSoNo(e.getValue());
                return r;
            }).toList());
            vo.setOrderCancelledCount((int) lines.stream().filter(i -> cancelledReqs.contains(i.getRequirementId())).count());
            vo.setPurchaserId(p.getPurchaserId());
            vo.setPurchaserName(users.get(p.getPurchaserId()));
            vo.setCancelReason(p.getCancelReason());
            vo.setCreateBy(p.getCreateBy());
            vo.setUpdateTime(p.getUpdateTime());
            vo.setUpdateBy(p.getUpdateBy());
            out.add(vo);
        }
        return out;
    }

    /** 预计发货日期与发货进度（列表与详情共用）；r 为空表示不是已下单 */
    private static void fillShip(ShipFields vo, PurchaseOrderDO p, ShipProgress.Result r) {
        vo.setExpectedShipDate(p.getExpectedShipDate());
        if (r == null) {
            return;
        }
        vo.setShipProgress(r.code());
        vo.setShipProgressName(r.name());
        vo.setShippedQty(r.shipped());
        vo.setTotalQty(r.total());
        vo.setEarliestArrival(r.earliestArrival());
        if (r.shipped() < r.total() && p.getExpectedShipDate() != null && p.getExpectedShipDate().isBefore(LocalDate.now())) {
            vo.setOverdueDays((int) ChronoUnit.DAYS.between(p.getExpectedShipDate(), LocalDate.now()));
        }
    }

    @Override
    public PurchaseOrderStatsVO stats() {
        LocalDate first = LocalDate.now().withDayOfMonth(1);
        List<PurchaseOrderDO> month = orderMapper.selectList(scoped()
                .select(PurchaseOrderDO::getId, PurchaseOrderDO::getTotalAmountCny, PurchaseOrderDO::getBargainAmount, PurchaseOrderDO::getTargetAmount)
                .eq(PurchaseOrderDO::getStatus, PurchaseConstants.PO_ORDERED)
                .ge(PurchaseOrderDO::getOrderDate, first)
                .lt(PurchaseOrderDO::getOrderDate, first.plusMonths(1)));
        PurchaseOrderStatsVO vo = new PurchaseOrderStatsVO();
        vo.setMonthOrderedCount((long) month.size());
        vo.setMonthOrderedCny(month.stream().map(PurchaseOrderDO::getTotalAmountCny).reduce(BigDecimal.ZERO, BigDecimal::add));
        BigDecimal bargain = month.stream().map(PurchaseOrderDO::getBargainAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
        vo.setMonthBargain(bargain);
        vo.setMonthBargainRate(PurchaseCalc.rate(bargain, month.stream().map(PurchaseOrderDO::getTargetAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add)));
        vo.setDrafts(orderMapper.selectCount(scoped().eq(PurchaseOrderDO::getStatus, PurchaseConstants.PO_DRAFT)));
        vo.setStatusCounts(orderMapper.selectList(scoped().select(PurchaseOrderDO::getStatus)).stream()
                .filter(o -> o.getStatus() != null)
                .collect(java.util.stream.Collectors.groupingBy(PurchaseOrderDO::getStatus,
                        java.util.stream.Collectors.counting())));
        vo.setPendingShip(orderMapper.selectCount(scoped().apply(ShipProgress.pendingCondition())));
        vo.setOverdueShip(orderMapper.selectCount(scoped().apply(ShipProgress.condition(ShipProgress.OVERDUE))));
        vo.setStaleDrafts(orderMapper.selectCount(scoped().eq(PurchaseOrderDO::getStatus, PurchaseConstants.PO_DRAFT)
                .lt(PurchaseOrderDO::getCreateTime, LocalDate.now().minusDays(PurchaseConstants.STALE_DRAFT_DAYS).atStartOfDay())));
        vo.setOrderCancelled(orderMapper.selectCount(scoped().eq(PurchaseOrderDO::getStatus, PurchaseConstants.PO_ORDERED)
                .apply("EXISTS (SELECT 1 FROM purchase_order_item pi JOIN purchase_requirement r ON r.id = pi.requirement_id "
                        + "WHERE pi.po_id = purchase_order.id AND pi.deleted_at IS NULL AND r.status = {0})", PurchaseConstants.REQ_ORDER_CANCELLED)));
        return vo;
    }

    // ---------------------------------------------------------------- 详情

    @Override
    public PurchaseOrderVO detail(Long id) {
        PurchaseOrderDO p = visible(id);
        List<PurchaseOrderItemDO> lines = drafts.items(id);
        List<PurchaseRequirementDO> reqs = lines.isEmpty() ? List.of()
                : requirementMapper.selectBatchIds(lines.stream().map(PurchaseOrderItemDO::getRequirementId).distinct().toList());
        Map<Long, PurchaseRequirementDO> reqById = reqs.stream().collect(Collectors.toMap(PurchaseRequirementDO::getId, r -> r));
        Map<Long, RequirementQty.Qty> q = qty.byRequirement(reqById.keySet());
        Map<Long, SalesOrderDO> orders = new HashMap<>();
        List<Long> soIds = lines.stream().map(PurchaseOrderItemDO::getSoId).distinct().toList();
        if (!soIds.isEmpty()) {
            soMapper.selectBatchIds(soIds).forEach(o -> orders.put(o.getId(), o));
        }
        Map<Long, CustomerDO> customers = lookups.customers(orders.values().stream().map(SalesOrderDO::getCustomerId).toList());
        List<Long> soItemIds = lines.stream().map(PurchaseOrderItemDO::getSoItemId).filter(Objects::nonNull).distinct().toList();
        Map<Long, Integer> stockTypes = soItemIds.isEmpty() ? Map.of() : soItemMapper.selectBatchIds(soItemIds).stream()
                .filter(s -> s.getStockType() != null)
                .collect(Collectors.toMap(SalesOrderItemDO::getId, SalesOrderItemDO::getStockType));
        List<Long> lineIds = lines.stream().map(PurchaseOrderItemDO::getId).toList();
        Map<Long, Integer> shipped = receivingQty.shippedByPoItem(lineIds);
        Map<Long, Integer> received = receivingQty.qualifiedByPoItem(lineIds);
        Map<Long, Integer> shortQty = receivingQty.pendingShortByPoItem(lineIds);
        List<PurchaseOrderAttachmentDO> files = attachmentMapper.selectList(new LambdaQueryWrapper<PurchaseOrderAttachmentDO>()
                .eq(PurchaseOrderAttachmentDO::getPoId, id)
                .isNull(PurchaseOrderAttachmentDO::getDeletedAt)
                .orderByAsc(PurchaseOrderAttachmentDO::getId));
        List<PurchaseOrderLogDO> logRows = logMapper.selectList(new LambdaQueryWrapper<PurchaseOrderLogDO>()
                .eq(PurchaseOrderLogDO::getPoId, id)
                .orderByDesc(PurchaseOrderLogDO::getId));
        Map<Long, String> users = lookups.userNames(Stream.of(
                        Stream.of(p.getPurchaserId(), p.getCancelledBy()),
                        files.stream().map(PurchaseOrderAttachmentDO::getUploadedBy),
                        logRows.stream().map(PurchaseOrderLogDO::getOperatorId))
                .flatMap(s -> s).toList());

        PurchaseOrderVO vo = new PurchaseOrderVO();

        vo.setMigrated(MigratedGuard.isMigrated(p.getMigrated()));
        vo.setId(p.getId());
        vo.setPoNo(p.getPoNo());
        vo.setStatus(p.getStatus());
        vo.setStatusName(PurchaseConstants.PO_STATUS_NAMES.get(p.getStatus()));
        vo.setSupplierId(p.getSupplierId());
        Counterparty cp = Counterparty.of(p);
        vo.setShop(cp.isShop());
        vo.setChannel(cp.channel());
        vo.setShopName(cp.isShop() ? cp.shopName() : null);
        vo.setSupplierName(cp.isShop() ? cp.shopTitle() : supplierNames(List.of(p.getSupplierId())).get(p.getSupplierId()));
        vo.setPurchaserId(p.getPurchaserId());
        vo.setPurchaserName(users.get(p.getPurchaserId()));
        vo.setOrderDate(p.getOrderDate());
        vo.setOrderedAt(p.getOrderedAt());
        fillShip(vo, p, p.getStatus() == PurchaseConstants.PO_ORDERED ? shipProgress.of(Map.of(id, lines)).get(id) : null);
        vo.setCreateTime(p.getCreateTime());
        vo.setCurrencyCode(p.getCurrencyCode());
        vo.setExchangeRate(p.getExchangeRate());
        vo.setInvoiceRequired(Objects.equals(p.getInvoiceRequired(), 1));
        vo.setPayMethod(p.getPayMethod());
        vo.setTaxPoint(p.getTaxPoint());
        vo.setInvoiceAmount(p.getInvoiceAmount());
        vo.setInvoiceAmountEffective(Objects.equals(p.getInvoiceRequired(), 1)
                ? Objects.requireNonNullElse(p.getInvoiceAmount(), p.getItemAmount()) : null);
        vo.setInvoiceCost(p.getInvoiceCost());
        vo.setExpectedInvoiceDate(p.getExpectedInvoiceDate());
        vo.setInvoicedDate(p.getInvoicedDate());
        vo.setInvoiceStatus(p.getInvoiceStatus());
        vo.setInvoiceOverdueDays(invoiceOverdueDays(p));
        vo.setInvoiceFiles(attachmentService.listOf(AttachmentService.PO_INVOICE, id));
        vo.setItemAmount(p.getItemAmount());
        vo.setFeeAmount(p.getFeeAmount());
        vo.setTotalAmount(p.getTotalAmount());
        vo.setTotalAmountCny(p.getTotalAmountCny());
        vo.setTargetAmount(p.getTargetAmount());
        vo.setBargainAmount(p.getBargainAmount());
        vo.setBargainRate(PurchaseCalc.rate(p.getBargainAmount(), p.getTargetAmount()));
        vo.setPaymentTerms(PaymentTerms.fromJson(p.getPaymentTerms()));
        vo.setPaymentTermsText(PaymentTerms.text(vo.getPaymentTerms()));
        vo.setContractNo(p.getContractNo());
        vo.setRemark(p.getRemark() == null ? "" : p.getRemark());
        vo.setContractAmount(p.getContractAmount());
        vo.setContractDiff(p.getContractAmount() == null ? null : p.getContractAmount().subtract(p.getTotalAmount()));
        vo.setCancelReason(p.getCancelReason());
        vo.setCancelledByName(users.get(p.getCancelledBy()));
        vo.setCancelledAt(p.getCancelledAt());
        vo.setCancelRefund(p.getCancelRefund());
        vo.setEditable(p.getStatus() != PurchaseConstants.PO_CANCELLED);
        Map<Long, com.zhul.erp.modules.sales.support.ItemRemarks.Remark> remarks = itemRemarks.ofSoItems(lines.stream().map(PurchaseOrderItemDO::getSoItemId).toList());
        vo.setRemarkAlerts((int) lines.stream().filter(i -> Objects.equals(i.getRemarkAlert(), 1)).count());
        Map<Long, com.zhul.erp.modules.product.support.ProductTags.Tag> tags = productTags.of(
                lines.stream().map(PurchaseOrderItemDO::getProductId).toList());
        vo.setItems(lines.stream().map(i -> {
            PurchaseOrderVO.Item x = new PurchaseOrderVO.Item();
            x.setId(i.getId());
            var tag = i.getProductId() == null ? null : tags.get(i.getProductId());
            x.setProductId(tag == null ? i.getProductId() : tag.productId());
            x.setProductCandidate(tag != null && tag.candidate());
            var remark = remarks.get(i.getSoItemId());
            x.setItemRemark(remark == null ? "" : remark.text());
            x.setRemarkAlert(Objects.equals(i.getRemarkAlert(), 1));
            x.setRequirementId(i.getRequirementId());
            x.setSoId(i.getSoId());
            SalesOrderDO o = orders.get(i.getSoId());
            if (o != null) {
                x.setSoNo(o.getSoNo());
                CustomerDO c = customers.get(o.getCustomerId());
                x.setCustomerName(InquiryLookups.customerName(c));
                x.setCustomerCountry(c == null ? null : c.getCountry());
            }
            x.setStockType(i.getSoItemId() == null ? null : stockTypes.get(i.getSoItemId()));
            x.setModel(i.getModel());
            x.setBrand(i.getBrand());
            x.setDescription(i.getDescription());
            x.setQuantity(i.getQuantity());
            x.setSoReducedQuantity(Objects.requireNonNullElse(i.getSoReducedQuantity(), 0));
            x.setCancelledQuantity(Objects.requireNonNullElse(i.getCancelledQuantity(), 0));
            PurchaseRequirementDO r = reqById.get(i.getRequirementId());
            x.setCategory(r == null ? null : r.getCategory());
            // 已下单：需求型号因真实型号变更与本行不同时提醒与供应商核对（spec purchase/purchase-order「真实型号变更后的采购订单」）
            if (p.getStatus() == PurchaseConstants.PO_ORDERED && r != null
                    && !com.zhul.erp.modules.inquiry.support.DocModels.sameModel(r.getModel(), i.getModel())) {
                x.setModelUpdatedTo(r.getModel());
            }
            int available = r == null || r.getStatus() != PurchaseConstants.REQ_ACTIVE ? 0
                    : RequirementQty.available(r, q.getOrDefault(r.getId(), RequirementQty.Qty.ZERO));
            x.setMaxQuantity(available + i.getQuantity());
            x.setUnitPrice(i.getUnitPrice());
            x.setNetPriceCny(i.getNetPriceCny());
            x.setTargetPrice(i.getTargetPrice());
            x.setAmount(i.getAmount());
            x.setBargainAmount(i.getBargainAmount());
            x.setBargainRate(PurchaseCalc.rate(i.getBargainAmount(), PurchaseCalc.targetAmount(i.getTargetPrice(), i.getQuantity())));
            x.setOrderCancelled(r != null && r.getStatus() == PurchaseConstants.REQ_ORDER_CANCELLED);
            x.setShippedQty(shipped.getOrDefault(i.getId(), 0));
            x.setReceivedQty(received.getOrDefault(i.getId(), 0));
            x.setUnshippedQty(Math.max(0, i.getQuantity() - x.getShippedQty()));
            x.setPendingShortQty(shortQty.getOrDefault(i.getId(), 0));
            return x;
        }).toList());
        vo.setSalesRemarks(orders.values().stream()
                .filter(o -> StringUtils.hasText(o.getRemark()))
                .sorted(Comparator.comparing(SalesOrderDO::getSoNo))
                .map(o -> {
                    PurchaseOrderVO.SalesRemark x = new PurchaseOrderVO.SalesRemark();
                    x.setSoId(o.getId());
                    x.setSoNo(o.getSoNo());
                    x.setCustomerName(InquiryLookups.customerName(customers.get(o.getCustomerId())));
                    x.setRemark(o.getRemark().trim());
                    return x;
                }).toList());
        vo.setFees(drafts.fees(id).stream().map(f -> {
            PurchaseOrderVO.Fee x = new PurchaseOrderVO.Fee();
            x.setId(f.getId());
            x.setFeeName(f.getFeeName());
            x.setFeeCode(f.getFeeCode());
            x.setFeeLabel(f.getFeeLabel());
            x.setFeeType(f.getFeeType());
            x.setAmount(f.getAmount());
            return x;
        }).toList());
        vo.setAttachments(files.stream().map(f -> {
            PurchaseOrderVO.Attachment x = new PurchaseOrderVO.Attachment();
            x.setId(f.getId());
            x.setFileName(f.getFileName());
            x.setFileSize(f.getFileSize());
            x.setContentType(f.getContentType());
            x.setUploadedByName(users.get(f.getUploadedBy()));
            x.setCreateTime(f.getCreateTime());
            return x;
        }).toList());
        vo.setLogs(logRows.stream().map(l -> {
            PurchaseOrderVO.Log x = new PurchaseOrderVO.Log();
            x.setAction(l.getAction());
            x.setContent(l.getContent());
            x.setOperatorName(l.getOperatorId() == null ? "系统" : users.get(l.getOperatorId()));
            x.setCreateTime(l.getCreateTime());
            return x;
        }).toList());
        vo.setShipments(receivingLinks.shipments(id));
        vo.setReceipts(receivingLinks.receipts(id));
        vo.setHasShipments(vo.getShipments().stream().anyMatch(s -> s.getStatus() != WarehouseConstants.SHIP_VOID));
        return vo;
    }

    // ---------------------------------------------------------------- 保存

    /**
     * 数量校验按需求汇总：同一需求在本单可能有多行，各行的增减合并后不能超过需求可下单数量，
     * 不能每行各自用同一份剩余量（audit BUS-016）。调用方已锁住这些需求。
     */
    private void requireWithinRequirements(List<PurchaseOrderItemDO> lines, Map<Long, SavePurchaseOrderRequest.Line> wanted,
                                           Map<Long, PurchaseRequirementDO> reqs, Map<Long, RequirementQty.Qty> q) {
        Map<Long, List<PurchaseOrderItemDO>> changedByReq = new LinkedHashMap<>();
        for (PurchaseOrderItemDO i : lines) {
            if (wanted.get(i.getId()).getQuantity() != i.getQuantity()) {
                if (i.getQuantity() == 0) {
                    throw new BizException(i.getModel() + " 已取消，不能改数量，需要时请重新下单");
                }
                changedByReq.computeIfAbsent(i.getRequirementId(), k -> new ArrayList<>()).add(i);
            }
        }
        for (Map.Entry<Long, List<PurchaseOrderItemDO>> e : changedByReq.entrySet()) {
            PurchaseRequirementDO r = reqs.get(e.getKey());
            int available = r == null || r.getStatus() != PurchaseConstants.REQ_ACTIVE ? 0
                    : RequirementQty.available(r, q.getOrDefault(r.getId(), RequirementQty.Qty.ZERO));
            int increase = e.getValue().stream().mapToInt(i -> wanted.get(i.getId()).getQuantity() - i.getQuantity()).sum();
            if (increase <= available) {
                continue;
            }
            PurchaseOrderItemDO first = e.getValue().get(0);
            throw new BizException(e.getValue().size() == 1 ? first.getModel() + " 最多 " + (available + first.getQuantity()) + " 个"
                    : first.getModel() + " 同一需求的几行合计最多还能增加 " + Math.max(available, 0) + " 个");
        }
    }

    /** 读已提交：先读后锁，锁到采购单后要看到刚取消的数量与刚登记的发货 */
    @Override
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public PurchaseOrderVO save(Long id, SavePurchaseOrderRequest req) {
        PurchaseOrderDO p = lockVisible(id);
        if (p.getStatus() == PurchaseConstants.PO_CANCELLED) {
            throw new BizException("采购订单已取消，不能修改");
        }
        boolean ordered = p.getStatus() == PurchaseConstants.PO_ORDERED;
        Long operator = currentUser.resolve();
        Snapshot before = snapshot(p);
        List<String> changes = new ArrayList<>();

        // 换采购对象统一走「改到其他供应商」（同步需求的渠道、合并到已有草稿），保存不改采购对象
        String currency = req.getCurrencyCode().trim().toUpperCase(Locale.ROOT);
        // 已有付款、欠款抵扣或退款的不能改币种：已付金额按原币记账，换币后无法对应（audit BUS-004）
        if (ordered && !currency.equals(p.getCurrencyCode())
                && payables.hasMoneyMovement(FinanceConstants.SOURCE_PURCHASE_ORDER, id)) {
            throw new BizException("这张采购订单已有付款、欠款抵扣或退款，不能修改币种；如需修改，请先作废相关付款");
        }
        // 已有采购退货单（未作废）的不能改币种：退款或抵扣按生成时的币种与汇率登记，换币后应付冲减与成本冲减对不上（audit BUS-050）
        if (ordered && !currency.equals(p.getCurrencyCode()) && hasPurchaseReturn(id)) {
            throw new BizException("这张采购订单已有采购退货单，退款或抵扣按原币种登记，不能修改币种");
        }
        if (!currency.equals(p.getCurrencyCode()) || !PurchaseConstants.CNY.equals(currency)) {
            BigDecimal rate = PurchaseConstants.CNY.equals(currency) ? BigDecimal.ONE : exchangeRateService.require(currency).rate();
            p.setCurrencyCode(currency);
            p.setExchangeRate(rate);
        }
        applyInvoice(p, req);
        // 付款方式由页面按开票带出、采购员可改；没传时保留原值（旧数据为空时按开票带出）
        if (req.getPayMethod() != null) {
            p.setPayMethod(req.getPayMethod());
        } else if (p.getPayMethod() == null) {
            p.setPayMethod(PurchaseConstants.defaultPayMethod(p.getChannel(), Objects.equals(p.getInvoiceRequired(), 1)));
        }
        List<PaymentTermDTO> terms = PaymentTerms.normalize(req.getPaymentTerms());
        p.setPaymentTerms(PaymentTerms.toJson(terms));
        p.setContractNo(req.getContractNo() == null ? "" : req.getContractNo().trim());
        p.setContractAmount(req.getContractAmount() == null ? null : PurchaseCalc.money(req.getContractAmount()));
        LocalDate wantShip = ordered && req.getExpectedShipDate() == null ? p.getExpectedShipDate() : req.getExpectedShipDate();
        if (ordered && wantShip != null && p.getOrderDate() != null && wantShip.isBefore(p.getOrderDate())) {
            throw new BizException("预计发货日期不能早于下单日期");
        }
        if (!Objects.equals(wantShip, p.getExpectedShipDate())) {
            changes.add("预计发货日期 " + (p.getExpectedShipDate() == null ? "未填" : p.getExpectedShipDate()) + " → "
                    + (wantShip == null ? "未填" : wantShip));
            p.setExpectedShipDate(wantShip);
        }

        // 行：只能改本单已有的行；数量不超过需求可下单数量 + 本行原数量
        List<PurchaseOrderItemDO> lines = drafts.items(id);
        Map<Long, PurchaseOrderItemDO> byId = lines.stream().collect(Collectors.toMap(PurchaseOrderItemDO::getId, i -> i));
        Map<Long, SavePurchaseOrderRequest.Line> wanted = new LinkedHashMap<>();
        for (SavePurchaseOrderRequest.Line l : req.getItems()) {
            if (!byId.containsKey(l.getId())) {
                throw new BizException("型号不属于这张采购订单");
            }
            wanted.put(l.getId(), l);
        }
        if (wanted.size() != lines.size()) {
            throw new BizException("采购订单的型号已变化，请刷新后再保存");
        }
        for (PurchaseOrderItemDO i : lines) {
            Integer seen = wanted.get(i.getId()).getCancelledQuantity();
            if (seen != null && !seen.equals(Objects.requireNonNullElse(i.getCancelledQuantity(), 0))) {
                throw new BizException(i.getModel() + " 的数量刚被取消过，请刷新后再保存");
            }
        }
        List<Long> reqIds = lines.stream().map(PurchaseOrderItemDO::getRequirementId).distinct().toList();
        if (!reqIds.isEmpty()) {
            requirementMapper.lockByIds(reqIds);
        }
        Map<Long, PurchaseRequirementDO> reqs = reqIds.isEmpty() ? Map.of()
                : requirementMapper.selectBatchIds(reqIds).stream().collect(Collectors.toMap(PurchaseRequirementDO::getId, r -> r));
        Map<Long, RequirementQty.Qty> q = qty.byRequirement(reqIds);
        Map<Long, Integer> shipped = receivingQty.shippedByPoItem(lines.stream().map(PurchaseOrderItemDO::getId).toList());
        Map<Long, Integer> shortQty = receivingQty.pendingShortByPoItem(lines.stream().map(PurchaseOrderItemDO::getId).toList());
        requireWithinRequirements(lines, wanted, reqs, q);
        List<Long> qtyChanged = new ArrayList<>();
        for (PurchaseOrderItemDO i : lines) {
            SavePurchaseOrderRequest.Line l = wanted.get(i.getId());
            int newQty = l.getQuantity();
            if (newQty == 0 && i.getQuantity() > 0) {
                throw new BizException("数量须大于 0");
            }
            if (newQty != i.getQuantity()) {
                qtyChanged.add(i.getRequirementId());
                int sent = shipped.getOrDefault(i.getId(), 0);
                if (newQty < sent) {
                    throw new BizException(i.getModel() + " 已发 " + sent + " 个，数量不能小于 " + sent);
                }
                int waiting = shortQty.getOrDefault(i.getId(), 0);
                if (newQty < i.getQuantity() && newQty < sent + waiting) {
                    throw new BizException(i.getModel() + " 有 " + waiting + " 个少发还没处理，请先在到货差异里处理");
                }
                changes.add(i.getModel() + " 数量 " + i.getQuantity() + " → " + newQty);
                i.setQuantity(newQty);
            }
            BigDecimal price = l.getUnitPrice() == null ? null : PurchaseCalc.money(l.getUnitPrice());
            if (!sameMoney(price, i.getUnitPrice())) {
                changes.add(i.getModel() + " 单价 " + moneyText(p.getCurrencyCode(), i.getUnitPrice()) + " → " + moneyText(p.getCurrencyCode(), price));
                i.setUnitPrice(price);
            }
            itemMapper.updateById(i);
        }

        // 其他费用整体替换
        List<PurchaseOrderFeeDO> oldFees = drafts.fees(id);
        String feesBefore = feesText(oldFees.stream().map(PurchaseOrderServiceImpl::feeText).toList());
        oldFees.forEach(f -> {
            f.setDeletedAt(LocalDateTime.now());
            feeMapper.updateById(f);
        });
        // 原有的类型：已停用也照常能保存（BUS-114）
        java.util.Set<String> keptCodes = oldFees.stream().map(PurchaseOrderFeeDO::getFeeCode).collect(java.util.stream.Collectors.toSet());
        List<String> newFeeText = new ArrayList<>();
        int sort = 1;
        for (SavePurchaseOrderRequest.Fee f : req.getFees() == null ? List.<SavePurchaseOrderRequest.Fee>of() : req.getFees()) {
            PurchaseOrderFeeDO x = new PurchaseOrderFeeDO();
            x.setTenantId(p.getTenantId());
            x.setPoId(id);
            FeeTypeResolver.Purchase type = feeTypes.purchase(f.getFeeCode(), f.getFeeName(), f.getFeeType(), keptCodes);
            x.setFeeName(type.name());
            x.setFeeCode(type.code());
            x.setFeeLabel(type.label());
            x.setFeeType(type.direction());
            x.setAmount(PurchaseCalc.money(f.getAmount()));
            x.setSortOrder(sort++);
            feeMapper.insert(x);
            newFeeText.add(feeText(x));
        }
        String feesAfter = feesText(newFeeText);
        if (!feesBefore.equals(feesAfter)) {
            changes.add("其他费用 " + feesBefore + " → " + feesAfter);
        }
        drafts.recalc(p);
        drafts.requireDiscountWithin(p);
        touch.touch(qtyChanged);
        Snapshot after = snapshot(p);
        changes.addAll(before.diff(after));
        if (!changes.isEmpty()) {
            logs.add(id, ordered ? "修改" : "编辑草稿", String.join("；", changes), operator);
        }
        if (ordered) {
            progress.sync(lines.stream().map(PurchaseOrderItemDO::getSoItemId).toList());
            if (!changes.isEmpty()) {
                logService.recordOperateLog(PurchaseConstants.MENU_ORDER, "修改采购订单", null, Map.of("poNo", p.getPoNo(), "changes", changes));
            }
        }
        payables.syncPurchaseOrder(id);
        followupHooks.purchaseChanged(id);
        return detail(id);
    }

    /** 开票：不开票时清空税点与金额；已开票的不能改为不开票；开票时预计开票日期必填 */
    private static void applyInvoice(PurchaseOrderDO p, SavePurchaseOrderRequest req) {
        boolean invoice = Boolean.TRUE.equals(req.getInvoiceRequired());
        boolean done = Objects.equals(p.getInvoiceStatus(), PurchaseConstants.INVOICE_DONE);
        if (!invoice) {
            if (done) {
                throw new BizException("已开票，请先撤销已开票");
            }
            p.setInvoiceRequired(0);
            p.setTaxPoint(BigDecimal.ZERO);
            p.setInvoiceAmount(null);
            p.setExpectedInvoiceDate(null);
            p.setInvoiceStatus(PurchaseConstants.INVOICE_NONE);
            return;
        }
        if (req.getExpectedInvoiceDate() == null) {
            throw new BizException("请填写预计开票日期");
        }
        p.setInvoiceRequired(1);
        p.setTaxPoint(req.getTaxPoint() == null ? BigDecimal.ZERO : req.getTaxPoint().setScale(2, RoundingMode.HALF_UP));
        p.setInvoiceAmount(req.getInvoiceAmount() == null ? null : PurchaseCalc.money(req.getInvoiceAmount()));
        p.setExpectedInvoiceDate(req.getExpectedInvoiceDate());
        p.setInvoiceStatus(done ? PurchaseConstants.INVOICE_DONE : PurchaseConstants.INVOICE_PENDING);
    }

    /** 待开票、未取消且过了预计开票日期的天数；否则为空 */
    private static Integer invoiceOverdueDays(PurchaseOrderDO p) {
        if (!Objects.equals(p.getInvoiceStatus(), PurchaseConstants.INVOICE_PENDING) || p.getStatus() == PurchaseConstants.PO_CANCELLED
                || p.getExpectedInvoiceDate() == null) {
            return null;
        }
        long days = java.time.temporal.ChronoUnit.DAYS.between(p.getExpectedInvoiceDate(), LocalDate.now());
        return days > 0 ? (int) days : null;
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public PurchaseOrderVO registerInvoice(Long id, RegisterInvoiceRequest req) {
        PurchaseOrderDO p = lockVisible(id);
        if (p.getStatus() == PurchaseConstants.PO_CANCELLED) {
            throw new BizException("采购订单已取消，不能登记开票");
        }
        if (!Objects.equals(p.getInvoiceRequired(), 1)) {
            throw new BizException("这张采购订单不开票");
        }
        if (Objects.equals(p.getInvoiceStatus(), PurchaseConstants.INVOICE_DONE)) {
            throw new BizException("已登记过开票");
        }
        if (req.getInvoicedDate().isAfter(LocalDate.now())) {
            throw new BizException("实际开票日期不能晚于今天");
        }
        Snapshot before = snapshot(p);
        p.setInvoiceAmount(PurchaseCalc.money(req.getInvoiceAmount()));
        p.setTaxPoint(req.getTaxPoint().setScale(2, RoundingMode.HALF_UP));
        p.setInvoicedDate(req.getInvoicedDate());
        p.setInvoiceStatus(PurchaseConstants.INVOICE_DONE);
        drafts.recalc(p);
        attachmentService.sync(AttachmentService.PO_INVOICE, id, req.getAttachmentIds());
        List<String> changes = new ArrayList<>(before.diff(snapshot(p)));
        changes.add(0, "实际开票日期 " + req.getInvoicedDate());
        logs.add(id, "登记已开票", String.join("；", changes), currentUser.resolve());
        payables.syncPurchaseOrder(id);
        return detail(id);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public PurchaseOrderVO revokeInvoice(Long id, String reason) {
        PurchaseOrderDO p = lockVisible(id);
        if (!Objects.equals(p.getInvoiceStatus(), PurchaseConstants.INVOICE_DONE)) {
            throw new BizException("还没有登记已开票");
        }
        String why = reason == null ? "" : reason.trim();
        if (why.isEmpty()) {
            throw new BizException("请填写撤销原因");
        }
        p.setInvoicedDate(null);
        p.setInvoiceStatus(PurchaseConstants.INVOICE_PENDING);
        orderMapper.updateById(p);
        logs.add(id, "撤销已开票", why, currentUser.resolve());
        return detail(id);
    }

    /** 单头中需要记日志的字段 */
    private record Snapshot(String currency, String tax, String payMethod, String terms, String contractNo,
                            String contractAmount) {
        List<String> diff(Snapshot o) {
            List<String> out = new ArrayList<>();
            if (!currency.equals(o.currency)) {
                out.add("币种 " + currency + " → " + o.currency);
            }
            if (!tax.equals(o.tax)) {
                out.add(tax + " → " + o.tax);
            }
            if (!payMethod.equals(o.payMethod)) {
                out.add("付款方式：" + payMethod + " → " + o.payMethod);
            }
            if (!terms.equals(o.terms)) {
                out.add("付款条件 " + (terms.isEmpty() ? "未填" : terms) + " → " + (o.terms.isEmpty() ? "未填" : o.terms));
            }
            if (!contractNo.equals(o.contractNo)) {
                out.add("合同编号 " + (contractNo.isEmpty() ? "无" : contractNo) + " → " + (o.contractNo.isEmpty() ? "无" : o.contractNo));
            }
            if (!contractAmount.equals(o.contractAmount)) {
                out.add("合同金额 " + contractAmount + " → " + o.contractAmount);
            }
            return out;
        }
    }

    private static Snapshot snapshot(PurchaseOrderDO p) {
        String tax = Objects.equals(p.getInvoiceRequired(), 1)
                ? "开票 " + p.getTaxPoint().stripTrailingZeros().toPlainString() + "%（开票金额 "
                + (p.getInvoiceAmount() == null ? "按货款" : MoneyText.of(p.getCurrencyCode(), p.getInvoiceAmount())) + "）"
                : "不开票";
        return new Snapshot(p.getCurrencyCode(), tax,
                PurchaseConstants.PAY_METHOD_NAMES.getOrDefault(p.getPayMethod(), "未定"),
                PaymentTerms.text(PaymentTerms.fromJson(p.getPaymentTerms())),
                Objects.requireNonNullElse(p.getContractNo(), ""),
                p.getContractAmount() == null ? "无" : MoneyText.of(p.getCurrencyCode(), p.getContractAmount()));
    }

    private static boolean sameMoney(BigDecimal a, BigDecimal b) {
        return a == null ? b == null : b != null && a.compareTo(b) == 0;
    }

    private static String moneyText(String currency, BigDecimal v) {
        return v == null ? "未填" : currency + " " + v.toPlainString();
    }

    /** 操作日志里的费用行：优惠前加「优惠」 */
    private static String feeText(PurchaseOrderFeeDO f) {
        String name = StringUtils.hasText(f.getFeeLabel()) ? f.getFeeLabel() : f.getFeeName();
        return (Objects.equals(f.getFeeType(), PurchaseConstants.FEE_DISCOUNT) ? "优惠 " : "") + name + " " + f.getAmount();
    }

    /**
     * 付款时登记供应商优惠：给已下单的采购订单加一行优惠，重算合计与应付。
     * 由付款登记在同一事务内调用；付款权限已在付款登记校验，这里不按采购数据范围限制。
     */
    @Override
    @Transactional(rollbackFor = Exception.class)
    public void addDiscountOnPayment(Long poId, String name, BigDecimal amount) {
        // 先锁再读，与其他采购订单写操作一致，不用旧数据整行写回（audit BUS-071）
        orderMapper.lockById(poId);
        PurchaseOrderDO p = orderMapper.selectById(poId);
        if (p == null || p.getDeletedAt() != null) {
            throw new BizException("采购订单不存在");
        }
        if (p.getStatus() != PurchaseConstants.PO_ORDERED) {
            throw new BizException("只有已下单的采购订单可以登记优惠");
        }
        String feeName = name == null || name.isBlank() ? "平台优惠" : name.trim();
        // 付款弹窗填的是名称：按名称归类（BUS-114），名称原样保留
        String shortName = feeName.length() > 32 ? feeName.substring(0, 32) : feeName;
        FeeTypeResolver.Purchase type;
        try {
            type = feeTypes.purchase(FeeTypeResolver.inferPurchase(feeName, FeeTypeResolver.DISCOUNT), shortName, FeeTypeResolver.DISCOUNT);
        } catch (BizException e) {
            // 推断出的类型被停用：归「其他优惠」（不能停用），付款登记不因字典设置失败
            type = feeTypes.purchase(FeeTypeResolver.OTHER_DISCOUNT, shortName, FeeTypeResolver.DISCOUNT);
        }
        PurchaseOrderFeeDO x = new PurchaseOrderFeeDO();
        x.setTenantId(p.getTenantId());
        x.setPoId(poId);
        x.setFeeName(feeName);
        x.setFeeCode(type.code());
        x.setFeeLabel(type.label());
        x.setFeeType(PurchaseConstants.FEE_DISCOUNT);
        x.setAmount(PurchaseCalc.money(amount));
        x.setSortOrder(drafts.fees(poId).size() + 1);
        feeMapper.insert(x);
        drafts.recalc(p);
        drafts.requireDiscountWithin(p);
        String content = "添加优惠 " + feeName + " " + MoneyText.of(p.getCurrencyCode(), x.getAmount());
        logs.add(poId, "付款时登记优惠", content, currentUser.resolve());
        logService.recordOperateLog(PurchaseConstants.MENU_ORDER, "付款时登记优惠", null, Map.of("poNo", p.getPoNo(), "changes", content));
        payables.syncPurchaseOrder(poId);
        followupHooks.purchaseChanged(poId);
    }

    /** 采购订单有没作废的采购退货单 */
    private boolean hasPurchaseReturn(Long poId) {
        return purchaseReturnMapper.selectCount(new LambdaQueryWrapper<PurchaseReturnDO>()
                .eq(PurchaseReturnDO::getPoId, poId)
                .ne(PurchaseReturnDO::getStatus, PurchaseReturnConstants.VOID)
                .isNull(PurchaseReturnDO::getDeletedAt)) > 0;
    }

    private static String feesText(List<String> parts) {
        return parts.isEmpty() ? "无" : String.join("、", parts);
    }

    // ---------------------------------------------------------------- 草稿的行

    @Override
    @Transactional(rollbackFor = Exception.class)
    public PurchaseOrderVO removeItems(Long id, List<Long> itemIds) {
        PurchaseOrderDO p = lockVisible(id);
        requireDraft(p);
        List<PurchaseOrderItemDO> picked = pickItems(id, itemIds);
        Long operator = currentUser.resolve();
        for (PurchaseOrderItemDO i : picked) {
            i.setDeletedAt(LocalDateTime.now());
            itemMapper.updateById(i);
        }
        touch.touch(picked.stream().map(PurchaseOrderItemDO::getRequirementId).toList());
        logs.add(id, "移除型号", picked.stream().map(i -> i.getModel() + " × " + i.getQuantity()).collect(Collectors.joining("、"))
                + "（数量回到需求池）", operator);
        if (drafts.deleteIfEmpty(p, operator)) {
            return null;
        }
        drafts.recalc(p);
        return detail(id);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public Long moveItems(Long id, MoveItemsRequest req) {
        PurchaseOrderDO p = lockVisible(id);
        requireDraft(p);
        Counterparty target = Counterparty.of(req.getSupplierId(), req.getChannel(), req.getShopName());
        if (target.key().equals(Counterparty.of(p).key())) {
            throw new BizException("已经是这个采购对象");
        }
        String targetName = target.isShop() ? target.shopTitle() : drafts.requireSupplier(target.supplierId()).getName();
        List<PurchaseOrderItemDO> picked = pickItems(id, req.getItemIds());
        Long operator = currentUser.resolve();
        Map<Long, PurchaseRequirementDO> reqs = requirementMapper.selectBatchIds(picked.stream().map(PurchaseOrderItemDO::getRequirementId).distinct().toList())
                .stream().collect(Collectors.toMap(PurchaseRequirementDO::getId, r -> r));
        List<PurchaseDrafts.Placement> moves = new ArrayList<>(picked.size());
        for (PurchaseOrderItemDO i : picked) {
            i.setDeletedAt(LocalDateTime.now());
            itemMapper.updateById(i);
            moves.add(new PurchaseDrafts.Placement(reqs.get(i.getRequirementId()), p.getPurchaserId(), target, i.getQuantity(),
                    i.getUnitPrice()));
        }
        // 需求的「向谁买」跟着改，采购需求页与草稿保持一致
        for (PurchaseRequirementDO r : reqs.values()) {
            if (r.getStatus() == PurchaseConstants.REQ_ACTIVE) {
                target.applyTo(r);
                requirementMapper.updateById(r);
            }
        }
        String models = picked.stream().map(i -> i.getModel() + " × " + i.getQuantity()).collect(Collectors.joining("、"));
        logs.add(id, "改到其他供应商", models + " 改到 " + targetName, operator);
        String sourceName = titleOf(p);
        if (!drafts.deleteIfEmpty(p, operator)) {
            drafts.recalc(p);
        }
        List<PurchaseOrderDO> placed = drafts.place(moves, "从 " + sourceName + " 的草稿改过来", null, operator);
        return placed.get(0).getId();
    }

    /** 采购对象的显示名：老供应商名称，或「淘宝 · 店铺名」 */
    private String titleOf(PurchaseOrderDO p) {
        Counterparty cp = Counterparty.of(p);
        return cp.isShop() ? cp.shopTitle() : supplierNames(List.of(p.getSupplierId())).get(p.getSupplierId());
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public PurchaseOrderVO convertShop(Long id) {
        PurchaseOrderDO p = lockVisible(id);
        Counterparty cp = Counterparty.of(p);
        if (!cp.isShop()) {
            throw new BizException("采购对象已经是供应商");
        }
        if (p.getStatus() == PurchaseConstants.PO_CANCELLED) {
            throw new BizException("采购订单已取消");
        }
        CreateSupplierFromChannelRequest create = new CreateSupplierFromChannelRequest();
        create.setChannelName(cp.shopName());
        SupplierCreateResultVO res = supplierService.createFromChannel(create);
        Long supplierId = res.isDuplicate() && res.getExistingSupplier() != null ? res.getExistingSupplier().getId()
                : res.getCreatedSupplier().getId();
        Long operator = currentUser.resolve();
        List<PurchaseOrderDO> pos = orderMapper.selectList(new LambdaQueryWrapper<PurchaseOrderDO>()
                .eq(PurchaseOrderDO::getTenantId, PiStore.tenantId())
                .eq(PurchaseOrderDO::getChannel, cp.channel())
                .eq(PurchaseOrderDO::getShopName, cp.shopName())
                .in(PurchaseOrderDO::getStatus, PurchaseConstants.PO_DRAFT, PurchaseConstants.PO_ORDERED)
                .isNull(PurchaseOrderDO::getDeletedAt));
        for (PurchaseOrderDO x : pos) {
            orderMapper.lockById(x.getId());
            x.setSupplierId(supplierId);
            x.setChannel(PurchaseConstants.CHANNEL_SUPPLIER);
            x.setShopName("");
            orderMapper.updateById(x);
            logs.add(x.getId(), "转为供应商", cp.shopTitle() + " 转为供应商「" + cp.shopName() + "」", operator);
        }
        List<PurchaseRequirementDO> reqs = requirementMapper.selectList(new LambdaQueryWrapper<PurchaseRequirementDO>()
                .eq(PurchaseRequirementDO::getTenantId, PiStore.tenantId())
                .eq(PurchaseRequirementDO::getStatus, PurchaseConstants.REQ_ACTIVE)
                .isNull(PurchaseRequirementDO::getSuggestedSupplierId)
                .eq(PurchaseRequirementDO::getSuggestedChannel, cp.channel())
                .eq(PurchaseRequirementDO::getSuggestedShopName, cp.shopName())
                .isNull(PurchaseRequirementDO::getDeletedAt));
        for (PurchaseRequirementDO r : reqs) {
            Counterparty.supplier(supplierId).applyTo(r);
            requirementMapper.updateById(r);
        }
        logService.recordOperateLog(PurchaseConstants.MENU_ORDER, "店铺转为供应商", null,
                Map.of("shop", cp.shopTitle(), "supplierId", supplierId, "orders", pos.size(), "requirements", reqs.size()));
        pos.forEach(x -> payables.syncPurchaseOrder(x.getId()));
        return detail(id);
    }

    private List<PurchaseOrderItemDO> pickItems(Long poId, List<Long> itemIds) {
        Set<Long> wanted = new LinkedHashSet<>(itemIds == null ? List.of() : itemIds);
        List<PurchaseOrderItemDO> picked = drafts.items(poId).stream().filter(i -> wanted.contains(i.getId())).toList();
        if (picked.isEmpty() || picked.size() != wanted.size()) {
            throw new BizException("型号不属于这张采购订单");
        }
        return picked;
    }

    // ---------------------------------------------------------------- 确认下单、取消、删除

    @Override
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public PurchaseOrderVO confirm(Long id, ConfirmPurchaseOrderRequest req) {
        PurchaseOrderDO p = lockVisible(id);
        requireDraft(p);
        if (req.getOrderDate().isAfter(LocalDate.now())) {
            throw new BizException("下单日期不能晚于今天");
        }
        if (req.getExpectedShipDate().isBefore(req.getOrderDate())) {
            throw new BizException("预计发货日期不能早于下单日期");
        }
        List<PurchaseOrderItemDO> lines = drafts.items(id);
        if (lines.isEmpty()) {
            throw new BizException("采购订单没有型号");
        }
        // 单价可以为 0（样品、赠送、补发），留空才算没填
        long missing = lines.stream().filter(i -> i.getUnitPrice() == null).count();
        if (missing > 0) {
            throw new BizException("还有 " + missing + " 行没填单价");
        }
        if (PaymentTerms.fromJson(p.getPaymentTerms()).isEmpty()) {
            throw new BizException("请填写付款条件");
        }
        if (!Counterparty.of(p).isShop()) {
            drafts.requireSupplier(p.getSupplierId());
        }
        requirementMapper.lockByIds(lines.stream().map(PurchaseOrderItemDO::getRequirementId).distinct().toList());
        drafts.recalc(p);
        p.setPoNo(documentNumberService.next(DocumentType.PO));
        p.setStatus(PurchaseConstants.PO_ORDERED);
        p.setOrderDate(req.getOrderDate());
        p.setExpectedShipDate(req.getExpectedShipDate());
        p.setOrderedAt(LocalDateTime.now());
        orderMapper.updateById(p);
        Long operator = currentUser.resolve();
        touch.touch(lines.stream().map(PurchaseOrderItemDO::getRequirementId).toList());
        logs.add(id, "确认下单", "下单日期 " + req.getOrderDate() + "，预计 " + req.getExpectedShipDate() + " 发货，编号 " + p.getPoNo(), operator);
        progress.sync(lines.stream().map(PurchaseOrderItemDO::getSoItemId).toList());
        Map<String, Object> after = new LinkedHashMap<>();
        after.put("poNo", p.getPoNo());
        after.put("supplier", titleOf(p));
        after.put("total", p.getCurrencyCode() + " " + p.getTotalAmount());
        after.put("bargain", "CNY " + p.getBargainAmount());
        logService.recordOperateLog(PurchaseConstants.MENU_ORDER, "确认下单", null, after);
        payables.syncPurchaseOrder(id);
        followupHooks.purchaseChanged(id);
        return detail(id);
    }

    /**
     * 事务边界：拆行、两边合计、新单编号、需求、应付、订单进度在同一事务；锁顺序 采购订单 → 采购需求，与整单下单一致。
     * 金额：草稿与新单各自按 PurchaseDrafts.recalc 重算（两位小数 HALF_UP），不用差额倒推；
     * 填过开票金额的按货款比例拆，新单 HALF_UP 两位，余数留在草稿，两边相加不变。合同、附件、备注留在草稿。
     */
    @Override
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public PurchaseOrderVO confirmBatch(Long id, com.zhul.erp.modules.purchase.dto.ConfirmBatchRequest req) {
        PurchaseOrderDO p = lockVisible(id);
        requireDraft(p);
        List<PurchaseOrderItemDO> lines = drafts.items(id);
        Map<Long, PurchaseOrderItemDO> byId = lines.stream().collect(Collectors.toMap(PurchaseOrderItemDO::getId, i -> i));
        Map<Long, Integer> take = new LinkedHashMap<>();
        List<String> unpriced = new ArrayList<>();
        for (var l : req.getLines()) {
            PurchaseOrderItemDO i = byId.get(l.getItemId());
            if (i == null) {
                throw new BizException("有型号已不在这张草稿里，请刷新后重试");
            }
            if (take.put(l.getItemId(), l.getQuantity()) != null) {
                throw new BizException("同一个型号不能重复填写");
            }
            if (l.getQuantity() > i.getQuantity()) {
                throw new BizException(i.getModel() + " 草稿里只有 " + i.getQuantity() + " 个");
            }
            if (i.getUnitPrice() == null) {
                unpriced.add(i.getModel());
            }
        }
        if (!unpriced.isEmpty()) {
            throw new BizException(String.join("、", unpriced) + " 没填单价");
        }
        if (lines.stream().allMatch(i -> i.getQuantity().equals(take.get(i.getId())))) {
            return confirm(id, req);
        }
        drafts.recalc(p);
        BigDecimal goodsBefore = p.getItemAmount();
        BigDecimal invoiceBefore = p.getInvoiceAmount();
        PurchaseOrderDO batch = batchOf(p);
        orderMapper.insert(batch);
        List<String> text = new ArrayList<>(take.size());
        take.forEach((itemId, n) -> {
            PurchaseOrderItemDO i = byId.get(itemId);
            text.add(i.getModel() + " × " + n);
            if (n.equals(i.getQuantity())) {
                i.setPoId(batch.getId());
                itemMapper.updateById(i);
                return;
            }
            itemMapper.insert(batchLine(i, batch.getId(), n));
            i.setQuantity(i.getQuantity() - n);
            itemMapper.updateById(i);
        });
        if (Boolean.TRUE.equals(req.getWithFees())) {
            for (PurchaseOrderFeeDO f : drafts.fees(id)) {
                f.setPoId(batch.getId());
                feeMapper.updateById(f);
            }
        }
        drafts.recalc(batch);
        if (invoiceBefore != null && goodsBefore.signum() > 0) {
            BigDecimal part = PurchaseCalc.money(invoiceBefore.multiply(batch.getItemAmount())
                    .divide(goodsBefore, java.math.MathContext.DECIMAL64));
            batch.setInvoiceAmount(part);
            p.setInvoiceAmount(invoiceBefore.subtract(part));
            drafts.recalc(batch);
        }
        drafts.requireDiscountWithin(batch);
        drafts.recalc(p);
        PurchaseOrderVO vo = confirm(batch.getId(), req);
        Long operator = currentUser.resolve();
        logs.add(batch.getId(), "分批下单", "从草稿（" + titleOf(p) + "）先下 " + String.join("、", text), operator);
        logs.add(id, "分批下单", String.join("、", text) + " 已单独下单，编号 " + vo.getPoNo(), operator);
        return detail(batch.getId());
    }

    /** 新采购订单的单头：采购对象、采购员、付款、币种汇率与开票设置照草稿，合同、备注不带 */
    private static PurchaseOrderDO batchOf(PurchaseOrderDO p) {
        PurchaseOrderDO x = new PurchaseOrderDO();
        x.setTenantId(p.getTenantId());
        x.setSupplierId(p.getSupplierId());
        x.setChannel(p.getChannel());
        x.setShopName(p.getShopName());
        x.setStockType(p.getStockType());
        x.setPurchaserId(p.getPurchaserId());
        x.setStatus(PurchaseConstants.PO_DRAFT);
        x.setCurrencyCode(p.getCurrencyCode());
        x.setExchangeRate(p.getExchangeRate());
        x.setTaxIncluded(p.getTaxIncluded());
        x.setTaxRate(p.getTaxRate());
        x.setInvoiceRequired(p.getInvoiceRequired());
        x.setPayMethod(p.getPayMethod());
        x.setTaxPoint(p.getTaxPoint());
        x.setInvoiceCost(BigDecimal.ZERO);
        x.setExpectedInvoiceDate(p.getExpectedInvoiceDate());
        x.setInvoiceStatus(p.getInvoiceStatus());
        x.setItemAmount(BigDecimal.ZERO);
        x.setFeeAmount(BigDecimal.ZERO);
        x.setTotalAmount(BigDecimal.ZERO);
        x.setTotalAmountCny(BigDecimal.ZERO);
        x.setTargetAmount(BigDecimal.ZERO);
        x.setBargainAmount(BigDecimal.ZERO);
        x.setPaymentTerms(p.getPaymentTerms());
        x.setContractNo("");
        x.setCancelReason("");
        return x;
    }

    private static PurchaseOrderItemDO batchLine(PurchaseOrderItemDO i, Long poId, int quantity) {
        PurchaseOrderItemDO x = new PurchaseOrderItemDO();
        x.setTenantId(i.getTenantId());
        x.setPoId(poId);
        x.setRequirementId(i.getRequirementId());
        x.setSoId(i.getSoId());
        x.setSoItemId(i.getSoItemId());
        x.setProductId(i.getProductId());
        x.setModel(i.getModel());
        x.setBrand(i.getBrand());
        x.setDescription(i.getDescription());
        x.setQuantity(quantity);
        x.setUnitPrice(i.getUnitPrice());
        x.setTargetPrice(i.getTargetPrice());
        x.setAmount(BigDecimal.ZERO);
        x.setSortOrder(i.getSortOrder());
        return x;
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public PurchaseOrderVO cancel(Long id, CancelPurchaseOrderRequest req) {
        PurchaseOrderDO p = lockVisible(id);
        if (p.getStatus() != PurchaseConstants.PO_ORDERED) {
            throw new BizException(p.getStatus() == PurchaseConstants.PO_DRAFT ? "草稿不用取消，可以直接删除" : "采购订单已取消");
        }
        if (receivingLinks.hasShipments(id)) {
            throw new BizException("已有发货，请在到货差异里处理少发或退货");
        }
        String why = req.getReason().trim();
        // 有实付时必须选店铺 / 供应商是否退款（openspec po-cancel-refund）
        boolean hasPaid = !cancelSettlement.getObject().preview(id).isEmpty();
        if (hasPaid && req.getRefund() == null) {
            throw new BizException("请选择店铺 / 供应商是否退款");
        }
        p.setCancelRefund(!hasPaid ? 0 : req.getRefund() ? 1 : 2);
        p.setStatus(PurchaseConstants.PO_CANCELLED);
        p.setCancelReason(why);
        p.setCancelledBy(currentUser.resolve());
        p.setCancelledAt(LocalDateTime.now());
        orderMapper.updateById(p);
        List<PurchaseOrderItemDO> lines = drafts.items(id);
        closeEmptyCancelledRequirements(lines);
        touch.touch(lines.stream().map(PurchaseOrderItemDO::getRequirementId).toList());
        logs.add(id, "取消", "原因：" + why + (hasPaid ? "；" + (req.getRefund() ? "会退款" : "不退款") : "")
                + "；各型号数量回到需求池", p.getCancelledBy());
        progress.sync(lines.stream().map(PurchaseOrderItemDO::getSoItemId).toList());
        logService.recordOperateLog(PurchaseConstants.MENU_ORDER, "取消采购订单", Map.of("poNo", p.getPoNo(), "status", "已下单"),
                Map.of("poNo", p.getPoNo(), "status", "已取消", "reason", why));
        payables.syncPurchaseOrder(id);
        if (hasPaid) {
            List<String> notes = cancelSettlement.getObject().settle(id, p.getPoNo(), req.getRefund());
            if (!notes.isEmpty()) {
                logs.add(id, "取消收尾", String.join("；", notes), p.getCancelledBy());
            }
        }
        followupHooks.purchaseChanged(id);
        return detail(id);
    }

    /**
     * 取消未发货的型号：行数量减少并累计已取消数量，减到 0 的行保留；来源订单已减少的数量先扣（不回需求池），其余回到需求池；
     * 合计、应付在同一事务内重算，已付超出的部分成为供应商欠款。金额按 PurchaseDrafts.recalc 的两位小数 HALF_UP。
     * 读已提交：先读后锁，锁到采购单后要看到刚登记的发货，否则同一数量会既发货又取消。
     */
    @Override
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public PurchaseOrderVO cancelUnshipped(Long id, com.zhul.erp.modules.purchase.dto.CancelUnshippedRequest req) {
        PurchaseOrderDO p = lockVisible(id);
        MigratedGuard.requireEditable(p.getMigrated());
        if (p.getStatus() != PurchaseConstants.PO_ORDERED) {
            throw new BizException(p.getStatus() == PurchaseConstants.PO_DRAFT ? "草稿可以直接移出型号" : "采购订单已取消");
        }
        if (!receivingLinks.hasShipments(id)) {
            throw new BizException("还没有发货，请用「取消采购订单」或修改数量");
        }
        List<PurchaseOrderItemDO> lines = drafts.items(id);
        Map<Long, PurchaseOrderItemDO> byId = lines.stream().collect(Collectors.toMap(PurchaseOrderItemDO::getId, i -> i));
        Map<Long, Integer> cut = new LinkedHashMap<>();
        for (var l : req.getItems()) {
            if (!byId.containsKey(l.getItemId())) {
                throw new BizException("型号不属于这张采购订单");
            }
            if (cut.put(l.getItemId(), l.getQuantity()) != null) {
                throw new BizException("同一个型号不能重复填写");
            }
        }
        List<Long> reqIds = lines.stream().map(PurchaseOrderItemDO::getRequirementId).filter(Objects::nonNull).distinct().toList();
        if (!reqIds.isEmpty()) {
            requirementMapper.lockByIds(reqIds);
        }
        Map<Long, Integer> shipped = receivingQty.shippedByPoItem(lines.stream().map(PurchaseOrderItemDO::getId).toList());
        Map<Long, Integer> shortQty = receivingQty.pendingShortByPoItem(cut.keySet());
        cut.forEach((itemId, n) -> {
            PurchaseOrderItemDO i = byId.get(itemId);
            int sent = shipped.getOrDefault(itemId, 0);
            // 少发还没处理的数量在到货差异里选「不补了」时会减，这里不能再减一次
            int waiting = shortQty.getOrDefault(itemId, 0);
            int max = Math.max(0, i.getQuantity() - sent - waiting);
            if (n > max) {
                throw new BizException(i.getModel() + " 最多还能取消 " + max + " 个" + (waiting > 0
                        ? "，" + waiting + " 个少发请在到货差异里处理" : sent > 0 ? "（已发 " + sent + " 个）" : ""));
            }
        });
        if (lines.stream().allMatch(i -> i.getQuantity() - cut.getOrDefault(i.getId(), 0) <= 0)) {
            throw new BizException("所有型号都要取消，请用「取消采购订单」");
        }
        BigDecimal before = p.getTotalAmount();
        BigDecimal goodsBefore = p.getItemAmount();
        BigDecimal invoiceBefore = p.getInvoiceAmount();
        List<String> text = new ArrayList<>();
        cut.forEach((itemId, n) -> {
            PurchaseOrderItemDO i = byId.get(itemId);
            i.setQuantity(i.getQuantity() - n);
            i.setCancelledQuantity(Objects.requireNonNullElse(i.getCancelledQuantity(), 0) + n);
            // 来源订单已经减少的数量先扣：需求数量在部分取消时已同步减少，这部分不会回到需求池
            i.setSoReducedQuantity(Math.max(0, Objects.requireNonNullElse(i.getSoReducedQuantity(), 0) - n));
            itemMapper.updateById(i);
            text.add(i.getModel() + " × " + n);
        });
        drafts.recalc(p);
        // 填过开票金额、还没开票的，开票金额按货款减少的比例一起减（HALF_UP 两位）；已开票的不动
        if (invoiceBefore != null && goodsBefore.signum() > 0 && !Objects.equals(p.getInvoiceStatus(), PurchaseConstants.INVOICE_DONE)) {
            p.setInvoiceAmount(PurchaseCalc.money(invoiceBefore.multiply(p.getItemAmount())
                    .divide(goodsBefore, java.math.MathContext.DECIMAL64)));
            drafts.recalc(p);
        }
        if (p.getTotalAmount().signum() < 0 || drafts.discountExceeds(p)) {
            throw new BizException("取消后剩余货款不够抵优惠，请先修改优惠");
        }
        closeEmptyCancelledRequirements(lines);
        touch.touch(cut.keySet().stream().map(x -> byId.get(x).getRequirementId()).toList());
        String why = req.getReason().trim();
        logs.add(id, "取消未发货的型号", String.join("、", text) + "，原因：" + why + "；合计 "
                + moneyText(p.getCurrencyCode(), before) + " → " + moneyText(p.getCurrencyCode(), p.getTotalAmount())
                + (sameMoney(invoiceBefore, p.getInvoiceAmount()) ? "" : "；开票金额 " + moneyText(p.getCurrencyCode(), invoiceBefore)
                + " → " + moneyText(p.getCurrencyCode(), p.getInvoiceAmount())), currentUser.resolve());
        progress.sync(cut.keySet().stream().map(x -> byId.get(x).getSoItemId()).filter(Objects::nonNull).toList());
        logService.recordOperateLog(PurchaseConstants.MENU_ORDER, "取消未发货的型号",
                Map.of("poNo", p.getPoNo(), "total", p.getCurrencyCode() + " " + before),
                Map.of("poNo", p.getPoNo(), "total", p.getCurrencyCode() + " " + p.getTotalAmount(), "cancelled", text, "reason", why));
        payables.syncPurchaseOrder(id);
        cancelSettlement.getObject().expectRefund(id, "采购订单 " + p.getPoNo() + " 取消 " + String.join("、", text));
        followupHooks.purchaseChanged(id);
        return detail(id);
    }

    @Override
    public List<com.zhul.erp.modules.finance.dto.CancelSettlementVO> cancelPreview(Long id) {
        PurchaseOrderDO p = visible(id);
        if (p.getStatus() != PurchaseConstants.PO_ORDERED) {
            return List.of();
        }
        return cancelSettlement.getObject().preview(id);
    }

    @Override
    public com.zhul.erp.modules.finance.dto.PoPaidVO paid(Long id) {
        visible(id);
        return cancelSettlement.getObject().paid(id);
    }

    /** 来源订单已取消的需求：采购订单取消后已下单数量归零的，需求关闭 */
    private void closeEmptyCancelledRequirements(List<PurchaseOrderItemDO> lines) {
        List<Long> ids = lines.stream().map(PurchaseOrderItemDO::getRequirementId).distinct().toList();
        if (ids.isEmpty()) {
            return;
        }
        Map<Long, RequirementQty.Qty> q = qty.byRequirement(ids);
        for (PurchaseRequirementDO r : requirementMapper.selectBatchIds(ids)) {
            if (r.getStatus() == PurchaseConstants.REQ_ORDER_CANCELLED && q.getOrDefault(r.getId(), RequirementQty.Qty.ZERO).ordered() == 0) {
                r.setStatus(PurchaseConstants.REQ_CLOSED);
                requirementMapper.updateById(r);
            }
        }
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void deleteDraft(Long id) {
        PurchaseOrderDO p = lockVisible(id);
        requireDraft(p);
        Long operator = currentUser.resolve();
        LocalDateTime now = LocalDateTime.now();
        List<PurchaseOrderItemDO> removed = drafts.items(id);
        for (PurchaseOrderItemDO i : removed) {
            i.setDeletedAt(now);
            itemMapper.updateById(i);
        }
        touch.touch(removed.stream().map(PurchaseOrderItemDO::getRequirementId).toList());
        p.setDeletedAt(now);
        orderMapper.updateById(p);
        logs.add(id, "删除草稿", "各型号数量回到需求池", operator);
        logService.recordOperateLog(PurchaseConstants.MENU_ORDER, "删除草稿采购订单", Map.of("id", id), null);
    }

    private static void requireDraft(PurchaseOrderDO p) {
        if (p.getStatus() != PurchaseConstants.PO_DRAFT) {
            throw new BizException("只有草稿可以这样操作");
        }
    }

    // ---------------------------------------------------------------- 合同附件

    @Override
    @Transactional(rollbackFor = Exception.class)
    public PurchaseOrderVO uploadAttachment(Long id, MultipartFile file) {
        PurchaseOrderDO p = lockVisible(id);
        if (p.getStatus() == PurchaseConstants.PO_CANCELLED) {
            throw new BizException("采购订单已取消，不能上传合同");
        }
        if (Counterparty.of(p).isShop()) {
            throw new BizException("线上店铺的采购订单不需要上传合同");
        }
        long count = attachmentMapper.selectCount(new LambdaQueryWrapper<PurchaseOrderAttachmentDO>()
                .eq(PurchaseOrderAttachmentDO::getPoId, id)
                .isNull(PurchaseOrderAttachmentDO::getDeletedAt));
        if (count >= PurchaseConstants.MAX_ATTACHMENTS) {
            throw new BizException("每张采购订单最多 " + PurchaseConstants.MAX_ATTACHMENTS + " 个合同文件");
        }
        FileStorageService.StoredFile stored = fileStorage.store(StorageArea.PURCHASE, p.getTenantId(), file,
                Set.of("pdf", "jpg", "png"), PurchaseConstants.ATTACHMENT_MAX_BYTES, "只支持 PDF、JPG、PNG");
        PurchaseOrderAttachmentDO x = new PurchaseOrderAttachmentDO();
        x.setTenantId(p.getTenantId());
        x.setPoId(id);
        x.setFileKey(stored.fileKey());
        x.setStorage(stored.storage());
        x.setFileName(stored.fileName());
        x.setFileSize(stored.fileSize());
        x.setContentType(stored.contentType());
        x.setUploadedBy(currentUser.resolve());
        attachmentMapper.insert(x);
        logs.add(id, "上传合同", stored.fileName(), x.getUploadedBy());
        return detail(id);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public PurchaseOrderVO deleteAttachment(Long id, Long attachmentId) {
        lockVisible(id);
        PurchaseOrderAttachmentDO x = attachmentOf(id, attachmentId);
        x.setDeletedAt(LocalDateTime.now());
        attachmentMapper.updateById(x);
        logs.add(id, "删除合同", x.getFileName(), currentUser.resolve());
        return detail(id);
    }

    @Override
    public FileLink attachmentLink(Long id, Long attachmentId, boolean download) {
        visible(id);
        PurchaseOrderAttachmentDO x = attachmentOf(id, attachmentId);
        return fileStorage.link(x.getStorage(), x.getFileKey(), x.getFileName(), download);
    }

    private PurchaseOrderAttachmentDO attachmentOf(Long poId, Long attachmentId) {
        PurchaseOrderAttachmentDO x = attachmentId == null ? null : attachmentMapper.selectById(attachmentId);
        if (x == null || x.getDeletedAt() != null || !Objects.equals(x.getPoId(), poId)) {
            throw new BizException("合同文件不存在");
        }
        return x;
    }

    // ---------------------------------------------------------------- 通用

    private LambdaQueryWrapper<PurchaseOrderDO> scoped() {
        LambdaQueryWrapper<PurchaseOrderDO> w = new LambdaQueryWrapper<PurchaseOrderDO>()
                .eq(PurchaseOrderDO::getTenantId, PiStore.tenantId())
                .isNull(PurchaseOrderDO::getDeletedAt);
        dataScopeResolver.current().apply(w, PurchaseOrderDO::getPurchaserId);
        return w;
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public PurchaseOrderVO remarkChecked(Long id) {
        PurchaseOrderDO po = lockVisible(id);
        int n = itemMapper.update(null, new LambdaUpdateWrapper<PurchaseOrderItemDO>()
                .eq(PurchaseOrderItemDO::getPoId, po.getId())
                .eq(PurchaseOrderItemDO::getRemarkAlert, 1)
                .set(PurchaseOrderItemDO::getRemarkAlert, 0)
                .set(PurchaseOrderItemDO::getUpdateTime, LocalDateTime.now()));
        if (n > 0) {
            logs.add(po.getId(), "核对型号备注", "已与供应商核对 " + n + " 个型号的备注", currentUser.resolve());
        }
        return detail(id);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public PurchaseOrderVO updateRemark(Long id, String remark) {
        PurchaseOrderDO po = lockVisible(id);
        if (po.getStatus() == PurchaseConstants.PO_CANCELLED) {
            throw new BizException("采购订单已取消，备注不能再改");
        }
        String before = po.getRemark() == null ? "" : po.getRemark();
        String after = remark == null ? "" : remark.trim();
        if (after.length() > 500) {
            throw new BizException("备注最多 500 字");
        }
        if (!after.equals(before)) {
            orderMapper.update(null, new LambdaUpdateWrapper<PurchaseOrderDO>().eq(PurchaseOrderDO::getId, id)
                    .set(PurchaseOrderDO::getRemark, after).set(PurchaseOrderDO::getUpdateTime, LocalDateTime.now()));
            logs.add(id, "修改备注", (before.isEmpty() ? "无" : before) + " → " + (after.isEmpty() ? "无" : after), currentUser.resolve());
        }
        return detail(id);
    }

    private PurchaseOrderDO visible(Long id) {
        PurchaseOrderDO p = id == null ? null : orderMapper.selectById(id);
        if (p == null || p.getDeletedAt() != null || !Objects.equals(p.getTenantId(), PiStore.tenantId())
                || !dataScopeResolver.current().canSee(p.getPurchaserId())) {
            throw new BizException("采购订单不存在");
        }
        return p;
    }

    /** 加锁取采购单（修改类入口都经过这里）：历史迁移的采购单只读 */
    private PurchaseOrderDO lockVisible(Long id) {
        visible(id);
        orderMapper.lockById(id);
        PurchaseOrderDO p = visible(id);
        MigratedGuard.requireEditable(p.getMigrated());
        return p;
    }

    private Set<Long> orderCancelledRequirements(Collection<Long> ids) {
        List<Long> keys = ids.stream().filter(Objects::nonNull).distinct().toList();
        if (keys.isEmpty()) {
            return Set.of();
        }
        return requirementMapper.selectList(new LambdaQueryWrapper<PurchaseRequirementDO>()
                        .select(PurchaseRequirementDO::getId)
                        .in(PurchaseRequirementDO::getId, keys)
                        .eq(PurchaseRequirementDO::getStatus, PurchaseConstants.REQ_ORDER_CANCELLED))
                .stream().map(PurchaseRequirementDO::getId).collect(Collectors.toSet());
    }

    private Map<Long, String> soNos(Collection<Long> ids) {
        List<Long> keys = ids.stream().filter(Objects::nonNull).distinct().toList();
        Map<Long, String> map = new HashMap<>(keys.size() * 2 + 1);
        if (!keys.isEmpty()) {
            soMapper.selectBatchIds(keys).forEach(o -> map.put(o.getId(), o.getSoNo()));
        }
        return map;
    }

    /** 采购需求 ID → 品类（采购明细不存品类） */
    private Map<Long, String> requirementCategories(Collection<Long> ids) {
        List<Long> keys = ids.stream().filter(Objects::nonNull).distinct().toList();
        Map<Long, String> map = new HashMap<>(keys.size() * 2 + 1);
        if (!keys.isEmpty()) {
            requirementMapper.selectBatchIds(keys).forEach(r -> map.put(r.getId(), r.getCategory()));
        }
        return map;
    }

    /** 去掉空值、去重并保持出现顺序 */
    private static List<String> distinct(List<String> values) {
        return values.stream().filter(v -> v != null && !v.isBlank()).map(String::trim).distinct().toList();
    }

    private Map<Long, String> supplierNames(Collection<Long> ids) {
        List<Long> keys = ids.stream().filter(Objects::nonNull).distinct().toList();
        Map<Long, String> map = new HashMap<>(keys.size() * 2 + 1);
        if (!keys.isEmpty()) {
            supplierMapper.selectBatchIds(keys).forEach(s -> map.put(s.getId(), s.getName()));
        }
        return map;
    }
}
