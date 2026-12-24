package com.zhul.erp.modules.inventory.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.utils.MoneyText;
import com.zhul.erp.modules.finance.constants.FinanceConstants;
import com.zhul.erp.modules.finance.entity.PayableDO;
import com.zhul.erp.modules.finance.repository.PayableMapper;
import com.zhul.erp.modules.finance.service.OrderCostService;
import com.zhul.erp.modules.finance.support.ConfirmLimits;
import com.zhul.erp.modules.finance.support.FxRates;
import com.zhul.erp.modules.finance.support.OrderCostCalc;
import com.zhul.erp.modules.inventory.constants.InvConstants;
import com.zhul.erp.modules.inventory.entity.InvBalanceDO;
import com.zhul.erp.modules.inventory.entity.InvBatchDO;
import com.zhul.erp.modules.inventory.entity.InvCostAdjustDO;
import com.zhul.erp.modules.inventory.entity.InvCostAdjustItemDO;
import com.zhul.erp.modules.inventory.entity.InvMoveDO;
import com.zhul.erp.modules.inventory.repository.InvBalanceMapper;
import com.zhul.erp.modules.inventory.repository.InvBatchMapper;
import com.zhul.erp.modules.inventory.repository.InvCostAdjustItemMapper;
import com.zhul.erp.modules.inventory.repository.InvCostAdjustMapper;
import com.zhul.erp.modules.inventory.repository.InvMoveMapper;
import com.zhul.erp.modules.inventory.service.InventoryPosting.CostMove;
import com.zhul.erp.modules.inventory.service.InventoryPosting.Doc;
import com.zhul.erp.modules.inventory.service.InventoryPosting.Loc;
import com.zhul.erp.modules.product.entity.ProductDO;
import com.zhul.erp.modules.product.repository.ProductMapper;
import com.zhul.erp.modules.purchase.entity.PurchaseOrderDO;
import com.zhul.erp.modules.purchase.entity.PurchaseOrderItemDO;
import com.zhul.erp.modules.purchase.repository.PurchaseOrderItemMapper;
import com.zhul.erp.modules.purchase.repository.PurchaseOrderMapper;
import com.zhul.erp.modules.sales.support.PiStore;
import com.zhul.erp.modules.system.constants.DocumentType;
import com.zhul.erp.modules.system.doclog.DocLogs;
import com.zhul.erp.modules.system.service.DocumentNumberService;
import com.zhul.erp.modules.warehouse.constants.WarehouseConstants;
import com.zhul.erp.modules.warehouse.entity.PurchaseReceiptItemDO;
import com.zhul.erp.modules.warehouse.entity.ReceivingDiscrepancyDO;
import com.zhul.erp.modules.warehouse.repository.PurchaseReceiptItemMapper;
import com.zhul.erp.modules.warehouse.repository.ReceivingDiscrepancyMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * 批次成本与成本调整（spec finance/inventory-cost「批次成本」「成本调整」，openspec inventory-costing 决策 2、4、5）。
 * <ul>
 *   <li>批次单位成本 = 货款 + 开票成本 + 采购费用 + 质量索赔（负数），算法与订单成本共用 {@link OrderCostCalc#unitCost}；
 *       各项 HALF_UP 6 位。</li>
 *   <li>重算后单位成本有变化的批次，按在库、已出运、其他出库拆分，数量 × 单位成本差（各项 HALF_UP 2 位）记一张成本调整单；
 *       在库部分同时记「成本调整」流水（数量 0）。同样的单据状态再算一次不会再生成调整（只比较数值）。</li>
 *   <li>达到金额或比例上限的调整单为「待确认」（openspec fx-difference-confirm D8）：只写单据与明细，不改批次、不记流水，
 *       批次用 pending_adjust_id 指向它；之后再重算时更新这张单，没有差异时取消；确认时按当时的单据与库存重算后生效。</li>
 * </ul>
 * 加锁顺序：批次（ID 升序）→ 调整单，重算与确认一致。
 * 只处理采购入库批次（含期初生成的采购批次）；退货入库、系统外入库批次入库后不随采购订单调整。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class InventoryCosting {

    private static final MathContext MC = MathContext.DECIMAL128;
    /** 不参与拆分的流水：批次的入库本身（含冲销）、商品合并、成本调整 */
    private static final Set<String> NOT_OUTFLOW = Set.of(InvConstants.BIZ_PURCHASE_IN, InvConstants.BIZ_PURCHASE_IN_REVERSE,
            InvConstants.BIZ_OPENING, InvConstants.BIZ_MERGE, InvConstants.BIZ_COST_ADJUST, InvConstants.BIZ_SYSTEM_IN,
            InvConstants.BIZ_RETURN_IN, InvConstants.BIZ_RETURN_IN_UNDO);
    private static final Set<String> SHIPPED = Set.of(InvConstants.BIZ_SALES_OUT, InvConstants.BIZ_SALES_OUT_UNDO);

    private final InvBatchMapper batchMapper;
    private final InvBalanceMapper balanceMapper;
    private final InvMoveMapper moveMapper;
    private final InvCostAdjustMapper adjustMapper;
    private final InvCostAdjustItemMapper adjustItemMapper;
    private final PurchaseOrderMapper poMapper;
    private final PurchaseOrderItemMapper poItemMapper;
    private final PayableMapper payableMapper;
    private final ReceivingDiscrepancyMapper discrepancyMapper;
    private final PurchaseReceiptItemMapper receiptItemMapper;
    private final ProductMapper productMapper;
    private final InventoryPosting posting;
    private final DocumentNumberService numbers;
    private final DocLogs docLogs;
    private final ConfirmLimits limits;

    /** 单位成本四项（人民币，6 位） */
    public record Cost(BigDecimal goods, BigDecimal invoice, BigDecimal fee, BigDecimal claim) {
        public static final Cost ZERO = new Cost(BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO).scaled();

        public static Cost of(InvBatchDO b) {
            return new Cost(nz(b.getCostGoods()), nz(b.getCostInvoice()), nz(b.getCostFee()), nz(b.getCostClaim())).scaled();
        }

        Cost scaled() {
            return new Cost(s6(goods), s6(invoice), s6(fee), s6(claim));
        }

        public BigDecimal total() {
            return goods.add(invoice).add(fee).add(claim);
        }

        public Cost minus(Cost o) {
            return new Cost(goods.subtract(o.goods), invoice.subtract(o.invoice), fee.subtract(o.fee), claim.subtract(o.claim));
        }

        public boolean sameAs(Cost o) {
            return goods.compareTo(o.goods) == 0 && invoice.compareTo(o.invoice) == 0 && fee.compareTo(o.fee) == 0
                    && claim.compareTo(o.claim) == 0;
        }
    }

    /** 触发成本调整的原因与来源单据（InvConstants.CA_*） */
    public record Trigger(int reason, String docType, Long docId, String docNo) {
        public static Trigger of(int reason) {
            return new Trigger(reason, "", null, "");
        }
    }

    /** 拆分出的一部分：在库按仓库 × 状态，已出运按出运单 × 型号行，其他出库按出库单 */
    record Part(int part, Long warehouseId, Long productId, int status, String docType, Long docId, String docNo, Long soItemId,
                int qty) {
    }

    // ---------------------------------------------------------------- 计算

    /** 新建的采购批次按当前单据定成本（还没有流水，不生成调整）；没有采购订单行的保持原值 */
    @Transactional(propagation = Propagation.MANDATORY, rollbackFor = Exception.class)
    public void initialize(InvBatchDO b) {
        Cost c = compute(List.of(b)).get(b.getId());
        if (c != null) {
            set(b, c);
            batchMapper.updateById(b);
        }
    }

    static void set(InvBatchDO b, Cost c) {
        b.setCostGoods(c.goods());
        b.setCostInvoice(c.invoice());
        b.setCostFee(c.fee());
        b.setCostClaim(c.claim());
        b.setUnitPriceCny(c.total());
    }

    /** 按当前单据算批次成本：只算有采购订单行的采购批次，其他批次不在结果里 */
    public Map<Long, Cost> compute(List<InvBatchDO> batches) {
        List<InvBatchDO> list = batches.stream()
                .filter(b -> b.getPoItemId() != null && Objects.equals(b.getSourceType(), InvConstants.BATCH_PURCHASE)).toList();
        Map<Long, Cost> out = new HashMap<>();
        if (list.isEmpty()) {
            return out;
        }
        Map<Long, PurchaseOrderItemDO> poItems = poItemMapper.selectBatchIds(list.stream().map(InvBatchDO::getPoItemId).distinct().toList())
                .stream().collect(Collectors.toMap(PurchaseOrderItemDO::getId, Function.identity()));
        Set<Long> poIds = poItems.values().stream().map(PurchaseOrderItemDO::getPoId).collect(Collectors.toSet());
        Map<Long, PurchaseOrderDO> pos = poIds.isEmpty() ? Map.of() : poMapper.selectBatchIds(poIds).stream()
                .collect(Collectors.toMap(PurchaseOrderDO::getId, Function.identity()));
        Map<Long, PayableDO> payables = poIds.isEmpty() ? Map.of() : payableMapper.selectList(new LambdaQueryWrapper<PayableDO>()
                        .eq(PayableDO::getSourceType, FinanceConstants.SOURCE_PURCHASE_ORDER)
                        .in(PayableDO::getSourceId, poIds)
                        .isNull(PayableDO::getDeletedAt))
                .stream().collect(Collectors.toMap(PayableDO::getSourceId, Function.identity(), (a, b) -> a));
        Map<Long, OrderCostCalc.Po> calcPos = new HashMap<>();
        Map<Long, BigDecimal> rates = new HashMap<>();
        pos.forEach((id, p) -> {
            OrderCostCalc.Po cp = OrderCostService.toCalcPo(p, payables.get(id));
            calcPos.put(id, cp);
            rates.put(id, OrderCostCalc.actualRate(cp));
        });
        Map<Long, BigDecimal> discounts = discounts(list);
        Map<Long, Integer> inQty = discounts.isEmpty() ? Map.of() : inQty(list);
        for (InvBatchDO b : list) {
            PurchaseOrderItemDO pi = poItems.get(b.getPoItemId());
            OrderCostCalc.Po po = pi == null ? null : calcPos.get(pi.getPoId());
            if (po == null) {
                continue;
            }
            BigDecimal rate = rates.get(po.id());
            OrderCostCalc.UnitCost u = OrderCostCalc.unitCost(po, pi.getUnitPrice(), rate);
            BigDecimal claim = BigDecimal.ZERO;
            BigDecimal discount = b.getSourceItemId() == null ? null : discounts.get(b.getSourceItemId());
            int qty = inQty.getOrDefault(b.getId(), 0);
            if (discount != null && discount.signum() != 0 && qty > 0) {
                claim = discount.multiply(rate, MC).divide(BigDecimal.valueOf(qty), MC).negate();
            }
            out.put(b.getId(), new Cost(u.goods(), u.invoice(), u.fee(), claim).scaled());
        }
        return out;
    }

    /** 入库单行 → 已处理的折价接收的折价合计（原币） */
    private Map<Long, BigDecimal> discounts(List<InvBatchDO> batches) {
        List<Long> receiptItemIds = batches.stream().map(InvBatchDO::getSourceItemId).filter(Objects::nonNull).distinct().toList();
        Map<Long, BigDecimal> out = new HashMap<>();
        if (receiptItemIds.isEmpty()) {
            return out;
        }
        for (ReceivingDiscrepancyDO d : discrepancyMapper.selectList(new LambdaQueryWrapper<ReceivingDiscrepancyDO>()
                .in(ReceivingDiscrepancyDO::getReceiptItemId, receiptItemIds)
                .eq(ReceivingDiscrepancyDO::getStatus, WarehouseConstants.DIFF_HANDLED)
                .eq(ReceivingDiscrepancyDO::getResolution, WarehouseConstants.RES_DISCOUNT)
                .isNull(ReceivingDiscrepancyDO::getDeletedAt))) {
            if (d.getDiscountAmount() != null) {
                out.merge(d.getReceiptItemId(), d.getDiscountAmount(), BigDecimal::add);
            }
        }
        return out;
    }

    /** 批次的入库数量：入库流水（含期初、扣冲销）；还没有流水时取入库单行的实收（合格 + 不良） */
    private Map<Long, Integer> inQty(List<InvBatchDO> batches) {
        Map<Long, Integer> out = new HashMap<>();
        moveMapper.selectList(new LambdaQueryWrapper<InvMoveDO>()
                        .select(InvMoveDO::getBatchId, InvMoveDO::getQuantity)
                        .eq(InvMoveDO::getTenantId, PiStore.tenantId())
                        .in(InvMoveDO::getBatchId, batches.stream().map(InvBatchDO::getId).toList())
                        .in(InvMoveDO::getBizType, List.of(InvConstants.BIZ_PURCHASE_IN, InvConstants.BIZ_PURCHASE_IN_REVERSE,
                                InvConstants.BIZ_OPENING))
                        .in(InvMoveDO::getOpType, List.of(InvConstants.OP_IN, InvConstants.OP_OUT)))
                .forEach(m -> out.merge(m.getBatchId(), m.getQuantity(), Integer::sum));
        List<Long> missing = batches.stream().filter(b -> !out.containsKey(b.getId()) && b.getSourceItemId() != null)
                .map(InvBatchDO::getSourceItemId).toList();
        if (!missing.isEmpty()) {
            Map<Long, PurchaseReceiptItemDO> items = receiptItemMapper.selectBatchIds(missing).stream()
                    .collect(Collectors.toMap(PurchaseReceiptItemDO::getId, Function.identity()));
            for (InvBatchDO b : batches) {
                PurchaseReceiptItemDO i = b.getSourceItemId() == null ? null : items.get(b.getSourceItemId());
                if (!out.containsKey(b.getId()) && i != null) {
                    out.put(b.getId(), InventoryHooks.nz(i.getQualifiedQty()) + InventoryHooks.nz(i.getDefectiveQty()));
                }
            }
        }
        return out;
    }

    // ---------------------------------------------------------------- 重算与调整

    /** 某些采购订单下的全部采购批次 */
    public List<InvBatchDO> batchesOfOrders(Collection<Long> poIds) {
        if (poIds.isEmpty()) {
            return List.of();
        }
        List<Long> poItemIds = poItemMapper.selectList(new LambdaQueryWrapper<PurchaseOrderItemDO>()
                        .select(PurchaseOrderItemDO::getId)
                        .in(PurchaseOrderItemDO::getPoId, poIds))
                .stream().map(PurchaseOrderItemDO::getId).toList();
        return poItemIds.isEmpty() ? List.of() : batchMapper.selectList(new LambdaQueryWrapper<InvBatchDO>()
                .eq(InvBatchDO::getTenantId, PiStore.tenantId())
                .eq(InvBatchDO::getSourceType, InvConstants.BATCH_PURCHASE)
                .in(InvBatchDO::getPoItemId, poItemIds)
                .isNull(InvBatchDO::getDeletedAt)
                .orderByAsc(InvBatchDO::getId));
    }

    /** 当前租户入库日期在 since 之后（含）的采购批次；since 为空时全部 */
    public List<InvBatchDO> purchaseBatches(LocalDate since) {
        return batchMapper.selectList(new LambdaQueryWrapper<InvBatchDO>()
                .eq(InvBatchDO::getTenantId, PiStore.tenantId())
                .eq(InvBatchDO::getSourceType, InvConstants.BATCH_PURCHASE)
                .isNotNull(InvBatchDO::getPoItemId)
                .ge(since != null, InvBatchDO::getInDate, since)
                .isNull(InvBatchDO::getDeletedAt)
                .orderByAsc(InvBatchDO::getId));
    }

    /** 重算入库日期在 since 之后（含）的批次所属采购订单下的全部批次（每日核对） */
    @Transactional(propagation = Propagation.MANDATORY, rollbackFor = Exception.class)
    public InvCostAdjustDO recostRecent(LocalDate since, Trigger trigger) {
        List<Long> poItemIds = purchaseBatches(since).stream().map(InvBatchDO::getPoItemId).distinct().toList();
        if (poItemIds.isEmpty()) {
            return null;
        }
        Set<Long> poIds = poItemMapper.selectBatchIds(poItemIds).stream().map(PurchaseOrderItemDO::getPoId).collect(Collectors.toSet());
        return recost(poIds, trigger);
    }

    /** 重算采购订单下的批次；有变化时生成一张成本调整单并返回（可能是待确认的），没有新生成的返回 null */
    @Transactional(propagation = Propagation.MANDATORY, rollbackFor = Exception.class)
    public InvCostAdjustDO recost(Collection<Long> poIds, Trigger trigger) {
        return recostBatches(batchesOfOrders(poIds), trigger);
    }

    @Transactional(propagation = Propagation.MANDATORY, rollbackFor = Exception.class)
    public InvCostAdjustDO recostBatches(List<InvBatchDO> batches, Trigger trigger) {
        if (batches.isEmpty()) {
            return null;
        }
        List<InvBatchDO> locked = lockWithPending(batches.stream().map(InvBatchDO::getId).toList());
        // 已在待确认单里的批次：更新那张单，不另生成
        pendingIds(locked).forEach(id -> refresh(lockAdjust(id), of(locked, id)));
        Set<Long> wanted = batches.stream().map(InvBatchDO::getId).collect(Collectors.toSet());
        List<Change> changes = changes(locked.stream()
                .filter(b -> b.getPendingAdjustId() == null && wanted.contains(b.getId())).toList());
        if (changes.isEmpty()) {
            return null;
        }
        List<InvCostAdjustItemDO> items = items(changes);
        LocalDate today = LocalDate.now();
        InvCostAdjustDO a = new InvCostAdjustDO();
        a.setTenantId(PiStore.tenantId());
        a.setAdjustNo(numbers.next(DocumentType.CA));
        a.setAdjustDate(today);
        a.setPeriodMonth(InventoryPeriods.month(today));
        a.setReason(trigger.reason());
        a.setSourceDocType(Objects.requireNonNullElse(trigger.docType(), ""));
        a.setSourceDocId(trigger.docId());
        a.setSourceDocNo(Objects.requireNonNullElse(trigger.docNo(), ""));
        a.setCurrencyCode("CNY");
        a.setRemark("");
        a.setConfirmNote("");
        a.setConfirmedByName("");
        amounts(a, changes, items);
        a.setConfirmReason(trigger.reason() == InvConstants.CA_UPGRADE ? "" : confirmReason(a));
        boolean pending = !a.getConfirmReason().isEmpty();
        a.setStatus(pending ? InvConstants.ADJUST_PENDING : InvConstants.ADJUST_EFFECTIVE);
        adjustMapper.insert(a);
        insertItems(a, items);
        if (pending) {
            link(changes.stream().map(c -> c.batch().getId()).toList(), a.getId());
        } else {
            effect(a, changes);
        }
        String reason = InvConstants.CA_REASON_NAMES.getOrDefault(trigger.reason(), "");
        docLogs.addBySystem(DocumentType.CA, a.getId(), "生成", reason
                + (a.getSourceDocNo().isEmpty() ? "" : " " + a.getSourceDocNo()) + "，" + changes.size() + " 个批次，" + amountText(a)
                + (pending ? "；" + a.getConfirmReason() + "，确认后才生效" : ""));
        log.info("生成成本调整单，adjustNo={}, reason={}, batches={}, pending={}", a.getAdjustNo(), reason, changes.size(), pending);
        return a;
    }

    /**
     * 确认待确认的调整单：先按当时的单据与库存重算，和页面显示的（shown 为三部分金额：在库、销售成本、其他出库）相同才生效；
     * 不同时只更新单据，返回 false，由用户看过最新数字再确认。重算后没有差异的自动取消，同样返回 false。
     */
    @Transactional(propagation = Propagation.MANDATORY, rollbackFor = Exception.class)
    public boolean confirm(Long id, List<BigDecimal> shown, Long operator, String operatorName, String note) {
        List<InvBatchDO> batches = of(lockWithPending(batchMapper.selectList(new LambdaQueryWrapper<InvBatchDO>()
                .select(InvBatchDO::getId)
                .eq(InvBatchDO::getTenantId, PiStore.tenantId())
                .eq(InvBatchDO::getPendingAdjustId, id)).stream().map(InvBatchDO::getId).toList()), id);
        InvCostAdjustDO a = lockAdjust(id);
        if (a.getStatus() == InvConstants.ADJUST_EFFECTIVE) {
            throw new BizException("这张成本调整单已生效");
        }
        if (a.getStatus() == InvConstants.ADJUST_CANCELLED) {
            throw new BizException("这张成本调整单已取消");
        }
        List<Change> changes = refresh(a, batches);
        if (changes == null || shown.get(0).compareTo(a.getStockAmount()) != 0 || shown.get(1).compareTo(a.getCogsAmount()) != 0
                || shown.get(2).compareTo(a.getOtherAmount()) != 0) {
            return false;
        }
        LocalDate today = LocalDate.now();
        a.setAdjustDate(today);
        a.setPeriodMonth(InventoryPeriods.month(today));
        a.setStatus(InvConstants.ADJUST_EFFECTIVE);
        a.setConfirmNote(note);
        a.setConfirmedBy(operator);
        a.setConfirmedByName(operatorName);
        a.setConfirmedAt(LocalDateTime.now());
        adjustMapper.updateById(a);
        link(batches.stream().map(InvBatchDO::getId).toList(), null);
        effect(a, changes);
        docLogs.add(DocumentType.CA, id, "确认", amountText(a) + (note.isEmpty() ? "" : "，" + note));
        return true;
    }

    // ---------------------------------------------------------------- 计算、待确认单的更新与生效

    /** 一个批次的变化：新单位成本与按去向拆分的明细（还没有调整单 ID） */
    private record Change(InvBatchDO batch, Cost now, List<InvCostAdjustItemDO> items) {
    }

    /** 单位成本有变化的批次；已没有任何数量的批次（如入库已冲销）直接更新单位成本，不影响金额，不在结果里 */
    private List<Change> changes(List<InvBatchDO> batches) {
        Map<Long, Cost> fresh = compute(batches);
        List<Change> out = new ArrayList<>();
        for (InvBatchDO b : batches) {
            Cost now = fresh.get(b.getId());
            Cost old = Cost.of(b);
            if (now == null || now.sameAs(old)) {
                continue;
            }
            Cost diff = now.minus(old);
            List<InvCostAdjustItemDO> mine = parts(b.getId()).stream().map(p -> item(b, p, old, now, diff)).toList();
            if (mine.isEmpty()) {
                set(b, now);
                batchMapper.updateById(b);
            } else {
                out.add(new Change(b, now, mine));
            }
        }
        return out;
    }

    /**
     * 按现在的单据与库存更新待确认单：没有差异时取消；数字有变化时换掉明细并记日志。
     * 返回这次的变化；更新过内容或取消时返回 null（确认时须让用户先看最新数字）。
     */
    private List<Change> refresh(InvCostAdjustDO a, List<InvBatchDO> batches) {
        List<Change> changes = changes(batches);
        if (changes.isEmpty()) {
            a.setStatus(InvConstants.ADJUST_CANCELLED);
            adjustMapper.updateById(a);
            link(batches.stream().map(InvBatchDO::getId).toList(), null);
            docLogs.addBySystem(DocumentType.CA, a.getId(), "取消", "来源单据变化后批次成本没有差异，自动取消");
            return null;
        }
        List<InvCostAdjustItemDO> items = items(changes);
        List<InvCostAdjustItemDO> before = adjustItemMapper.selectList(new LambdaQueryWrapper<InvCostAdjustItemDO>()
                .eq(InvCostAdjustItemDO::getTenantId, PiStore.tenantId())
                .eq(InvCostAdjustItemDO::getAdjustId, a.getId())
                .isNull(InvCostAdjustItemDO::getDeletedAt));
        if (keys(before).equals(keys(items))) {
            // 生效时按已存的明细记流水
            Map<String, Long> ids = before.stream().collect(Collectors.toMap(InventoryCosting::key, InvCostAdjustItemDO::getId, (x, y) -> x));
            items.forEach(i -> i.setId(ids.get(key(i))));
            return changes;
        }
        adjustItemMapper.update(null, new LambdaUpdateWrapper<InvCostAdjustItemDO>()
                .eq(InvCostAdjustItemDO::getTenantId, PiStore.tenantId())
                .eq(InvCostAdjustItemDO::getAdjustId, a.getId())
                .isNull(InvCostAdjustItemDO::getDeletedAt)
                .set(InvCostAdjustItemDO::getDeletedAt, LocalDateTime.now()));
        insertItems(a, items);
        String old = amountText(a);
        amounts(a, changes, items);
        String reason = confirmReason(a);
        if (!reason.isEmpty()) {
            a.setConfirmReason(reason);
        }
        adjustMapper.updateById(a);
        Set<Long> still = changes.stream().map(c -> c.batch().getId()).collect(Collectors.toSet());
        link(batches.stream().map(InvBatchDO::getId).filter(x -> !still.contains(x)).toList(), null);
        docLogs.addBySystem(DocumentType.CA, a.getId(), "更新", "来源单据或库存变化，" + old + " → " + amountText(a));
        return null;
    }

    /** 生效：更新批次单位成本，在库部分记「成本调整」流水 */
    private void effect(InvCostAdjustDO a, List<Change> changes) {
        Doc doc = Doc.of(InvConstants.BIZ_COST_ADJUST, "CA", a.getId(), a.getAdjustNo())
                .label(InvConstants.CA_REASON_NAMES.getOrDefault(a.getReason(), ""));
        List<CostMove> moves = new ArrayList<>();
        for (Change c : changes) {
            set(c.batch(), c.now());
            batchMapper.updateById(c.batch());
            for (InvCostAdjustItemDO i : c.items()) {
                if (i.getPart() == InvConstants.PART_STOCK) {
                    moves.add(new CostMove(new Loc(i.getWarehouseId(), i.getProductId(), i.getBatchId(), stockStatusOf(i)),
                            c.batch().getUnitPriceCny(), i.getAmountGoods(), i.getAmountInvoice(), i.getAmountFee(),
                            i.getAmountClaim(), doc.item(i.getId())));
                }
            }
        }
        posting.postCostAdjust(moves);
    }

    private void insertItems(InvCostAdjustDO a, List<InvCostAdjustItemDO> items) {
        for (InvCostAdjustItemDO i : items) {
            i.setAdjustId(a.getId());
            adjustItemMapper.insert(i);
        }
    }

    private static List<InvCostAdjustItemDO> items(List<Change> changes) {
        return changes.stream().flatMap(c -> c.items().stream()).toList();
    }

    /** 表头的批次数、首个型号、三部分合计与最大变化比例 */
    private void amounts(InvCostAdjustDO a, List<Change> changes, List<InvCostAdjustItemDO> items) {
        a.setBatchCount(changes.size());
        a.setFirstModel(model(changes.get(0).batch().getProductId()));
        a.setStockAmount(sum(items, InvConstants.PART_STOCK));
        a.setCogsAmount(sum(items, InvConstants.PART_SHIPPED));
        a.setOtherAmount(sum(items, InvConstants.PART_OTHER));
        a.setMaxChangePercent(changes.stream().map(c -> changePercent(Cost.of(c.batch()).total(), c.now().total()))
                .filter(Objects::nonNull).max(BigDecimal::compareTo).orElse(null));
    }

    /** 单位成本变化比例的绝对值（%，HALF_UP 2 位）；原单位成本为 0 时没有比例 */
    public static BigDecimal changePercent(BigDecimal old, BigDecimal now) {
        return old.signum() == 0 ? null
                : now.subtract(old).abs().multiply(BigDecimal.valueOf(100)).divide(old.abs(), 2, RoundingMode.HALF_UP);
    }

    private String confirmReason(InvCostAdjustDO a) {
        return confirmReason(a.getStockAmount().add(a.getCogsAmount()).add(a.getOtherAmount()), a.getMaxChangePercent(),
                limits.costAmount(), limits.costPercent());
    }

    /** 达到了哪个上限；空表示不用确认。比例上限只在合计不少于 100 元时适用 */
    public static String confirmReason(BigDecimal total, BigDecimal percent, BigDecimal amountLimit, BigDecimal percentLimit) {
        List<String> out = new ArrayList<>(2);
        if (total.abs().compareTo(amountLimit) >= 0) {
            out.add("合计 " + MoneyText.of(FxRates.CNY, total) + "，达到金额上限 " + MoneyText.of(FxRates.CNY, amountLimit));
        }
        if (percent != null && percent.compareTo(percentLimit) >= 0 && total.abs().compareTo(ConfirmLimits.COST_PERCENT_FLOOR) >= 0) {
            out.add("单位成本变化 " + percent.toPlainString() + "%，达到比例上限 " + percentLimit.stripTrailingZeros().toPlainString() + "%");
        }
        return String.join("；", out);
    }

    private static String amountText(InvCostAdjustDO a) {
        return "在库 " + MoneyText.of(FxRates.CNY, a.getStockAmount()) + "，销售成本 " + MoneyText.of(FxRates.CNY, a.getCogsAmount())
                + "，其他出库 " + MoneyText.of(FxRates.CNY, a.getOtherAmount());
    }

    /** 明细的内容（不含 ID）：去向、数量、新旧单位成本与四项金额都相同才算没变 */
    private static String key(InvCostAdjustItemDO i) {
        return i.getBatchId() + "|" + i.getProductId() + "|" + i.getPart() + "|" + i.getWarehouseId() + "|" + i.getDocType() + "|" + i.getDocId()
                + "|" + i.getSoItemId() + "|" + i.getQuantity() + "|" + s6(i.getOldUnitCost()) + "|" + s6(i.getNewUnitCost()) + "|"
                + money(i.getAmountGoods()) + "|" + money(i.getAmountInvoice()) + "|" + money(i.getAmountFee()) + "|" + money(i.getAmountClaim());
    }

    private static List<String> keys(List<InvCostAdjustItemDO> items) {
        return items.stream().map(InventoryCosting::key).sorted().toList();
    }

    /** 按 ID 升序锁批次，连同它们所在待确认单里的其他批次；返回锁定后的最新行 */
    private List<InvBatchDO> lockWithPending(Collection<Long> ids) {
        Set<Long> all = new TreeSet<>(ids);
        if (all.isEmpty()) {
            return List.of();
        }
        // 先不加锁找出同一张待确认单的其他批次，一次锁全
        Set<Long> seen = pendingIds(batchMapper.selectBatchIds(all));
        all.addAll(siblings(seen, false));
        List<InvBatchDO> locked = lockBatches(all);
        // 等锁期间刚生成的待确认单：再补锁它的批次（加锁读，不受事务快照影响）
        Set<Long> fresh = pendingIds(locked);
        fresh.removeAll(seen);
        return !fresh.isEmpty() && all.addAll(siblings(fresh, true)) ? lockBatches(all) : locked;
    }

    private List<InvBatchDO> lockBatches(Set<Long> ids) {
        return batchMapper.selectList(new LambdaQueryWrapper<InvBatchDO>()
                .eq(InvBatchDO::getTenantId, PiStore.tenantId())
                .in(InvBatchDO::getId, ids)
                .orderByAsc(InvBatchDO::getId)
                .last("FOR UPDATE"));
    }

    private static Set<Long> pendingIds(List<InvBatchDO> batches) {
        return batches.stream().map(InvBatchDO::getPendingAdjustId).filter(Objects::nonNull).collect(Collectors.toCollection(TreeSet::new));
    }

    private List<Long> siblings(Set<Long> adjustIds, boolean lock) {
        return adjustIds.isEmpty() ? List.of() : batchMapper.selectList(new LambdaQueryWrapper<InvBatchDO>()
                        .select(InvBatchDO::getId)
                        .eq(InvBatchDO::getTenantId, PiStore.tenantId())
                        .in(InvBatchDO::getPendingAdjustId, adjustIds)
                        .last(lock, "FOR UPDATE"))
                .stream().map(InvBatchDO::getId).toList();
    }

    private static List<InvBatchDO> of(List<InvBatchDO> batches, Long adjustId) {
        return batches.stream().filter(b -> adjustId.equals(b.getPendingAdjustId())).toList();
    }

    private InvCostAdjustDO lockAdjust(Long id) {
        InvCostAdjustDO a = adjustMapper.selectOne(new LambdaQueryWrapper<InvCostAdjustDO>()
                .eq(InvCostAdjustDO::getId, id)
                .eq(InvCostAdjustDO::getTenantId, PiStore.tenantId())
                .isNull(InvCostAdjustDO::getDeletedAt)
                .last("FOR UPDATE"));
        if (a == null) {
            throw new BizException("成本调整单不存在");
        }
        return a;
    }

    /** 批次指向待确认单；adjustId 为空时解除 */
    private void link(List<Long> batchIds, Long adjustId) {
        if (!batchIds.isEmpty()) {
            batchMapper.update(null, new LambdaUpdateWrapper<InvBatchDO>()
                    .in(InvBatchDO::getId, batchIds)
                    .eq(InvBatchDO::getTenantId, PiStore.tenantId())
                    .set(InvBatchDO::getPendingAdjustId, adjustId));
        }
    }

    /** 在库部分的状态记在 docType 上（在库行没有出库单据），见 {@link #item} */
    private static int stockStatusOf(InvCostAdjustItemDO i) {
        return "DEFECTIVE".equals(i.getDocType()) ? InvConstants.DEFECTIVE : InvConstants.GOOD;
    }

    private static InvCostAdjustItemDO item(InvBatchDO b, Part p, Cost old, Cost now, Cost diff) {
        InvCostAdjustItemDO i = new InvCostAdjustItemDO();
        i.setTenantId(b.getTenantId());
        i.setBatchId(b.getId());
        i.setProductId(p.productId());
        i.setPart(p.part());
        i.setWarehouseId(p.warehouseId());
        i.setDocType(p.part() == InvConstants.PART_STOCK ? (p.status() == InvConstants.DEFECTIVE ? "DEFECTIVE" : "")
                : Objects.requireNonNullElse(p.docType(), ""));
        i.setDocId(p.docId());
        i.setDocNo(Objects.requireNonNullElse(p.docNo(), ""));
        i.setSoItemId(p.soItemId());
        i.setQuantity(p.qty());
        i.setOldUnitCost(old.total());
        i.setNewUnitCost(now.total());
        i.setDiffGoods(diff.goods());
        i.setDiffInvoice(diff.invoice());
        i.setDiffFee(diff.fee());
        i.setDiffClaim(diff.claim());
        i.setCurrencyCode("CNY");
        BigDecimal q = BigDecimal.valueOf(p.qty());
        i.setAmountGoods(money(diff.goods().multiply(q)));
        i.setAmountInvoice(money(diff.invoice().multiply(q)));
        i.setAmountFee(money(diff.fee().multiply(q)));
        i.setAmountClaim(money(diff.claim().multiply(q)));
        i.setAmountCny(i.getAmountGoods().add(i.getAmountInvoice()).add(i.getAmountFee()).add(i.getAmountClaim()));
        return i;
    }

    /**
     * 批次现在的去向：在库 = 各仓库 × 状态的结存；已出运 = 销售出库流水按出运单 × 型号行的净数量；
     * 其他出库 = 其余离开公司的流水（其他出库、采购退货出库及其作废）按单据的净数量。数量为 0 的不列。
     */
    List<Part> parts(Long batchId) {
        List<Part> out = new ArrayList<>();
        for (InvBalanceDO b : balanceMapper.selectList(new LambdaQueryWrapper<InvBalanceDO>()
                .eq(InvBalanceDO::getTenantId, PiStore.tenantId())
                .eq(InvBalanceDO::getBatchId, batchId)
                .gt(InvBalanceDO::getOnHand, 0)
                .orderByAsc(InvBalanceDO::getWarehouseId, InvBalanceDO::getStockStatus))) {
            out.add(new Part(InvConstants.PART_STOCK, b.getWarehouseId(), b.getProductId(), b.getStockStatus(), "", null, "", null,
                    b.getOnHand()));
        }
        Map<String, Part> flows = new LinkedHashMap<>();
        for (InvMoveDO m : moveMapper.selectList(new LambdaQueryWrapper<InvMoveDO>()
                .eq(InvMoveDO::getTenantId, PiStore.tenantId())
                .eq(InvMoveDO::getBatchId, batchId)
                .in(InvMoveDO::getOpType, List.of(InvConstants.OP_IN, InvConstants.OP_OUT))
                .notIn(InvMoveDO::getBizType, NOT_OUTFLOW)
                .orderByAsc(InvMoveDO::getId))) {
            boolean shipped = SHIPPED.contains(m.getBizType());
            Long soItem = shipped && Objects.equals(m.getTargetType(), InvConstants.TARGET_SO_ITEM) ? m.getTargetId() : null;
            String key = (shipped ? "S" : "O") + "|" + m.getDocType() + "|" + m.getDocId() + "|" + soItem + "|" + m.getProductId();
            Part prev = flows.get(key);
            int qty = (prev == null ? 0 : prev.qty()) - m.getQuantity();
            flows.put(key, new Part(shipped ? InvConstants.PART_SHIPPED : InvConstants.PART_OTHER, null, m.getProductId(),
                    m.getStockStatus(), m.getDocType(), m.getDocId(), m.getDocNo(), soItem, qty));
        }
        flows.values().stream().filter(p -> p.qty() > 0).forEach(out::add);
        return out;
    }

    private String model(Long productId) {
        ProductDO p = productId == null ? null : productMapper.selectById(productId);
        return p == null ? "" : Objects.requireNonNullElse(p.getMpnDisplay(), Objects.requireNonNullElse(p.getMpnRaw(), ""));
    }

    private static BigDecimal sum(List<InvCostAdjustItemDO> items, int part) {
        return items.stream().filter(i -> i.getPart() == part).map(InvCostAdjustItemDO::getAmountCny)
                .reduce(BigDecimal.ZERO.setScale(2), BigDecimal::add);
    }

    private static BigDecimal money(BigDecimal v) {
        return v.setScale(2, RoundingMode.HALF_UP);
    }

    private static BigDecimal s6(BigDecimal v) {
        return v.setScale(6, RoundingMode.HALF_UP);
    }

    private static BigDecimal nz(BigDecimal v) {
        return v == null ? BigDecimal.ZERO : v;
    }
}
