package com.zhul.erp.modules.purchase.support;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.modules.inquiry.sourcing.entity.SourcingQuoteDO;
import com.zhul.erp.modules.inquiry.sourcing.repository.SourcingQuoteMapper;
import com.zhul.erp.modules.masterdata.entity.SupplierDO;
import com.zhul.erp.modules.masterdata.repository.SupplierMapper;
import com.zhul.erp.modules.logistics.constants.LogisticsConstants;
import com.zhul.erp.modules.logistics.entity.OutboundOrderItemDO;
import com.zhul.erp.modules.logistics.repository.OutboundOrderItemMapper;
import com.zhul.erp.modules.purchase.constants.PurchaseConstants;
import com.zhul.erp.modules.purchase.entity.PurchaseOrderDO;
import com.zhul.erp.modules.purchase.entity.PurchaseOrderItemDO;
import com.zhul.erp.modules.purchase.entity.PurchaseRequirementDO;
import com.zhul.erp.modules.purchase.repository.PurchaseOrderItemMapper;
import com.zhul.erp.modules.purchase.repository.PurchaseOrderMapper;
import com.zhul.erp.modules.purchase.repository.PurchaseRequirementMapper;
import com.zhul.erp.modules.quotation.entity.QuotationItemDO;
import com.zhul.erp.modules.quotation.repository.QuotationItemMapper;
import com.zhul.erp.modules.sales.entity.SalesOrderDO;
import com.zhul.erp.modules.sales.entity.SalesOrderItemDO;
import com.zhul.erp.modules.sales.support.PiStore;
import com.zhul.erp.modules.warehouse.entity.PurchaseReceiptItemDO;
import com.zhul.erp.modules.warehouse.entity.ShootTaskDO;
import com.zhul.erp.modules.warehouse.entity.SupplierShipmentItemDO;
import com.zhul.erp.modules.warehouse.repository.PurchaseReceiptItemMapper;
import com.zhul.erp.modules.warehouse.repository.ShootTaskMapper;
import com.zhul.erp.modules.warehouse.repository.SupplierShipmentItemMapper;
import com.zhul.erp.modules.warehouse.support.ReceivingQty;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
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
 * 采购需求的生命周期，由销售订单在自己的事务内调用：生成订单时生成需求（重转时接回已下单数量、自动排入草稿），
 * 取消订单时关闭或标记需求，改采购员时把草稿行移到新采购员名下。
 */
@Component
@RequiredArgsConstructor
public class RequirementLifecycle {

    private final PurchaseRequirementMapper requirementMapper;
    private final PurchaseOrderMapper orderMapper;
    private final PurchaseOrderItemMapper itemMapper;
    private final QuotationItemMapper quotationItemMapper;
    private final SourcingQuoteMapper sourcingQuoteMapper;
    private final SupplierMapper supplierMapper;
    private final RequirementQty qty;
    private final PurchaseDrafts drafts;
    private final PurchaseLogs logs;
    private final OrderPurchaseProgress progress;
    private final RequirementTouch touch;
    private final ReceivingQty receivingQty;
    private final SupplierShipmentItemMapper shipmentItemMapper;
    private final PurchaseReceiptItemMapper receiptItemMapper;
    private final ShootTaskMapper shootTaskMapper;
    private final OutboundOrderItemMapper outboundItemMapper;
    private final PurchaseNotices notices;

    // ---------------------------------------------------------------- 订单生成

    /** 每个型号行生成一条需求；同一 PI 重转时接回「订单已取消」需求的已下单数量；有采购员和启用的建议供应商的排入草稿 */
    public List<PurchaseRequirementDO> onOrderCreated(SalesOrderDO o, List<SalesOrderItemDO> items) {
        Map<Long, SourcingQuoteDO> quotes = costQuotes(items.stream().map(SalesOrderItemDO::getQuotationItemId).toList());
        List<PurchaseRequirementDO> reqs = new ArrayList<>(items.size());
        for (SalesOrderItemDO i : items) {
            PurchaseRequirementDO r = new PurchaseRequirementDO();
            r.setTenantId(o.getTenantId());
            r.setSoId(o.getId());
            r.setSoItemId(i.getId());
            r.setQuotationItemId(Objects.requireNonNullElse(i.getQuotationItemId(), 0L));
            r.setProductId(i.getProductId());
            r.setModel(i.getModel());
            r.setBrand(i.getBrand());
            r.setCategory(Objects.requireNonNullElse(i.getCategory(), ""));
            r.setDescription(Objects.requireNonNullElse(i.getDescription(), ""));
            r.setQuantity(i.getQuantity());
            r.setTargetPrice(i.getCostPrice());
            r.setPurchaserId(i.getPurchaserId());
            applySuggestion(r, quotes.get(r.getQuotationItemId()));
            r.setStatus(PurchaseConstants.REQ_ACTIVE);
            requirementMapper.insert(r);
            reqs.add(r);
        }
        reattach(o, reqs);
        placeAvailable(reqs, "由订单 " + o.getSoNo() + " 自动生成", null);
        progress.sync(items.stream().map(SalesOrderItemDO::getId).toList());
        notices.orderCreated(o, reqs);
        return reqs;
    }

    /** 这些报价行之前取消的订单，是否还有已向供应商下单的货（重转时会接回） */
    public boolean hasCancelledGoods(Collection<Long> quotationItemIds) {
        List<Long> ids = quotationItemIds.stream().filter(x -> x != null && x > 0).distinct().toList();
        return !ids.isEmpty() && requirementMapper.selectList(new LambdaQueryWrapper<PurchaseRequirementDO>()
                        .select(PurchaseRequirementDO::getId)
                        .eq(PurchaseRequirementDO::getTenantId, PiStore.tenantId())
                        .in(PurchaseRequirementDO::getQuotationItemId, ids)
                        .eq(PurchaseRequirementDO::getStatus, PurchaseConstants.REQ_ORDER_CANCELLED)
                        .isNull(PurchaseRequirementDO::getDeletedAt))
                .stream().anyMatch(r -> !orderedItems(r.getId()).isEmpty());
    }

    /** 报价行 → 被选为采购成本价的回价 */
    private Map<Long, SourcingQuoteDO> costQuotes(Collection<Long> quotationItemIds) {
        List<Long> ids = quotationItemIds.stream().filter(x -> x != null && x > 0).distinct().toList();
        Map<Long, SourcingQuoteDO> result = new HashMap<>(ids.size() * 2 + 1);
        if (ids.isEmpty()) {
            return result;
        }
        Map<Long, Long> quoteOf = new HashMap<>(ids.size() * 2);
        quotationItemMapper.selectList(new LambdaQueryWrapper<QuotationItemDO>()
                        .select(QuotationItemDO::getId, QuotationItemDO::getCostQuoteId)
                        .in(QuotationItemDO::getId, ids)
                        .isNotNull(QuotationItemDO::getCostQuoteId))
                .forEach(q -> quoteOf.put(q.getId(), q.getCostQuoteId()));
        if (quoteOf.isEmpty()) {
            return result;
        }
        Map<Long, SourcingQuoteDO> byId = new HashMap<>(quoteOf.size() * 2);
        sourcingQuoteMapper.selectBatchIds(new LinkedHashSet<>(quoteOf.values())).forEach(q -> byId.put(q.getId(), q));
        quoteOf.forEach((item, quote) -> {
            SourcingQuoteDO q = byId.get(quote);
            if (q != null) {
                result.put(item, q);
            }
        });
        return result;
    }

    private static void applySuggestion(PurchaseRequirementDO r, SourcingQuoteDO q) {
        r.setSuggestedChannel(0);
        r.setSuggestedShopName("");
        if (q == null) {
            return;
        }
        if (q.getSupplierId() != null && q.getSupplierId() > 0) {
            r.setSuggestedSupplierId(q.getSupplierId());
            r.setSuggestedChannel(PurchaseConstants.CHANNEL_SUPPLIER);
        } else if (q.getShopName() != null && !q.getShopName().isBlank() && q.getChannel() != null
                && q.getChannel() != PurchaseConstants.CHANNEL_SUPPLIER && PurchaseConstants.CHANNEL_NAMES.containsKey(q.getChannel())) {
            r.setSuggestedChannel(q.getChannel());
            r.setSuggestedShopName(q.getShopName().trim());
        }
    }

    /** 同一 PI 重新转订单：按报价行接回「订单已取消」需求在已下单采购订单上的数量 */
    private void reattach(SalesOrderDO o, List<PurchaseRequirementDO> reqs) {
        for (PurchaseRequirementDO r : reqs) {
            if (r.getQuotationItemId() == null || r.getQuotationItemId() <= 0) {
                continue;
            }
            List<PurchaseRequirementDO> olds = requirementMapper.selectList(new LambdaQueryWrapper<PurchaseRequirementDO>()
                    .eq(PurchaseRequirementDO::getTenantId, PiStore.tenantId())
                    .eq(PurchaseRequirementDO::getQuotationItemId, r.getQuotationItemId())
                    .eq(PurchaseRequirementDO::getStatus, PurchaseConstants.REQ_ORDER_CANCELLED)
                    .isNull(PurchaseRequirementDO::getDeletedAt)
                    .orderByAsc(PurchaseRequirementDO::getId));
            if (olds.isEmpty()) {
                continue;
            }
            requirementMapper.lockByIds(olds.stream().map(PurchaseRequirementDO::getId).toList());
            int need = r.getQuantity();
            for (PurchaseRequirementDO old : olds) {
                if (need <= 0) {
                    break;
                }
                int moved = 0;
                for (PurchaseOrderItemDO i : orderedItems(old.getId())) {
                    if (need <= 0) {
                        break;
                    }
                    int take = Math.min(need, i.getQuantity());
                    int shipped = receivingQty.shippedByPoItem(List.of(i.getId())).getOrDefault(i.getId(), 0);
                    if (take == i.getQuantity()) {
                        i.setRequirementId(r.getId());
                        i.setSoId(r.getSoId());
                        i.setSoItemId(r.getSoItemId());
                        itemMapper.updateById(i);
                        moveGoods(i.getId(), r);
                    } else if (shipped == 0) {
                        i.setQuantity(i.getQuantity() - take);
                        itemMapper.updateById(i);
                        PurchaseOrderItemDO x = copyOf(i);
                        x.setRequirementId(r.getId());
                        x.setSoId(r.getSoId());
                        x.setSoItemId(r.getSoItemId());
                        x.setQuantity(take);
                        itemMapper.insert(x);
                    } else if (shipped <= take) {
                        // 已发货的行整行（连同货）给新订单，剩下的数量拆成新行留在原需求上，不拆分发货与入库记录
                        PurchaseOrderItemDO rest = copyOf(i);
                        rest.setRequirementId(i.getRequirementId());
                        rest.setSoId(i.getSoId());
                        rest.setSoItemId(i.getSoItemId());
                        rest.setQuantity(i.getQuantity() - take);
                        itemMapper.insert(rest);
                        i.setQuantity(take);
                        i.setRequirementId(r.getId());
                        i.setSoId(r.getSoId());
                        i.setSoItemId(r.getSoItemId());
                        itemMapper.updateById(i);
                        moveGoods(i.getId(), r);
                    } else {
                        throw new BizException(i.getModel() + " 已发货 " + shipped + " 个，新订单只要 " + take
                                + " 个，系统无法自动分配多出的货；请先在原订单上处理多出的数量后再转订单");
                    }
                    PurchaseOrderDO po = orderMapper.selectById(i.getPoId());
                    drafts.recalc(po);
                    touch.touch(List.of(r.getId(), old.getId()));
                    logs.add(po.getId(), "接回订单", i.getModel() + " × " + take + " 接回重新转出的订单 " + o.getSoNo(), null);
                    need -= take;
                    moved += take;
                }
                if (moved > 0) {
                    moveHandedOutbound(old.getSoItemId(), r.getSoItemId());
                }
                old.setQuantity(old.getQuantity() - moved);
                if (old.getQuantity() <= 0) {
                    old.setQuantity(0);
                    old.setStatus(PurchaseConstants.REQ_CLOSED);
                }
                requirementMapper.updateById(old);
            }
        }
    }

    /** 需求在已下单采购订单上的行（先下单的先接回） */
    private List<PurchaseOrderItemDO> orderedItems(Long requirementId) {
        List<PurchaseOrderItemDO> rows = itemMapper.selectList(new LambdaQueryWrapper<PurchaseOrderItemDO>()
                .eq(PurchaseOrderItemDO::getRequirementId, requirementId)
                .isNull(PurchaseOrderItemDO::getDeletedAt)
                .orderByAsc(PurchaseOrderItemDO::getId));
        List<PurchaseOrderItemDO> out = new ArrayList<>(rows.size());
        for (PurchaseOrderItemDO i : rows) {
            PurchaseOrderDO po = orderMapper.selectById(i.getPoId());
            if (po != null && po.getDeletedAt() == null && po.getStatus() == PurchaseConstants.PO_ORDERED) {
                orderMapper.lockById(po.getId());
                out.add(i);
            }
        }
        return out;
    }

    /**
     * 采购行接回新订单时，已发、入库与实拍记录跟着改挂到新订单的型号行：新订单能看到已入库数量并按实收出库，
     * 库存不重复计算（audit BUS-005）。差异挂在采购行上，随采购行一起走。
     */
    private void moveGoods(Long poItemId, PurchaseRequirementDO r) {
        shipmentItemMapper.update(null, new LambdaUpdateWrapper<SupplierShipmentItemDO>()
                .set(SupplierShipmentItemDO::getRequirementId, r.getId())
                .set(SupplierShipmentItemDO::getSoItemId, r.getSoItemId())
                .eq(SupplierShipmentItemDO::getPoItemId, poItemId));
        List<Long> receiptItems = receiptItemMapper.selectList(new LambdaQueryWrapper<PurchaseReceiptItemDO>()
                        .select(PurchaseReceiptItemDO::getId)
                        .eq(PurchaseReceiptItemDO::getPoItemId, poItemId))
                .stream().map(PurchaseReceiptItemDO::getId).toList();
        if (receiptItems.isEmpty()) {
            return;
        }
        receiptItemMapper.update(null, new LambdaUpdateWrapper<PurchaseReceiptItemDO>()
                .set(PurchaseReceiptItemDO::getRequirementId, r.getId())
                .set(PurchaseReceiptItemDO::getSoItemId, r.getSoItemId())
                .in(PurchaseReceiptItemDO::getId, receiptItems));
        shootTaskMapper.update(null, new LambdaUpdateWrapper<ShootTaskDO>()
                .set(ShootTaskDO::getSoId, r.getSoId())
                .in(ShootTaskDO::getReceiptItemId, receiptItems));
    }

    /**
     * 原订单型号行上已交货代、已出运的出库明细跟着改挂到新订单：新订单的出库占用含这部分，
     * 不会把已发出的货再算成可出库（audit BUS-027）。待打包、已打包的在取消订单时已要求先撤回。
     */
    private void moveHandedOutbound(Long fromSoItemId, Long toSoItemId) {
        if (fromSoItemId == null || toSoItemId == null || fromSoItemId.equals(toSoItemId)) {
            return;
        }
        outboundItemMapper.update(null, new LambdaUpdateWrapper<OutboundOrderItemDO>()
                .set(OutboundOrderItemDO::getSoItemId, toSoItemId)
                .eq(OutboundOrderItemDO::getSoItemId, fromSoItemId)
                .isNull(OutboundOrderItemDO::getDeletedAt)
                .inSql(OutboundOrderItemDO::getOutboundId, "SELECT id FROM outbound_order WHERE status = "
                        + LogisticsConstants.OB_HANDED + " AND deleted_at IS NULL"));
    }

    private static PurchaseOrderItemDO copyOf(PurchaseOrderItemDO i) {
        PurchaseOrderItemDO x = new PurchaseOrderItemDO();
        x.setTenantId(i.getTenantId());
        x.setPoId(i.getPoId());
        x.setProductId(i.getProductId());
        x.setModel(i.getModel());
        x.setBrand(i.getBrand());
        x.setDescription(i.getDescription());
        x.setUnitPrice(i.getUnitPrice());
        x.setTargetPrice(i.getTargetPrice());
        x.setAmount(BigDecimal.ZERO);
        x.setSortOrder(i.getSortOrder());
        return x;
    }

    /** 有采购员、渠道已定（建议供应商已关联且启用，或建议了线上店铺）的需求，把可下单数量排入草稿 */
    public void placeAvailable(List<PurchaseRequirementDO> reqs, String note, Long operatorId) {
        Map<Long, SupplierDO> suppliers = activeSuppliers(reqs.stream().map(PurchaseRequirementDO::getSuggestedSupplierId).toList());
        Map<Long, RequirementQty.Qty> q = qty.byRequirement(reqs.stream().map(PurchaseRequirementDO::getId).toList());
        List<PurchaseDrafts.Placement> list = new ArrayList<>();
        for (PurchaseRequirementDO r : reqs) {
            Counterparty cp = Counterparty.suggestedBy(r);
            if (r.getStatus() != PurchaseConstants.REQ_ACTIVE || r.getPurchaserId() == null || cp == null
                    || (!cp.isShop() && !suppliers.containsKey(cp.supplierId()))) {
                continue;
            }
            int available = RequirementQty.available(r, q.getOrDefault(r.getId(), RequirementQty.Qty.ZERO));
            if (available > 0) {
                list.add(new PurchaseDrafts.Placement(r, r.getPurchaserId(), cp, available));
            }
        }
        drafts.place(list, null, note, operatorId);
    }

    /**
     * 选定采购渠道：写到需求的建议渠道上（没有采购员的归到 operator），草稿里的数量改到新采购对象（保留单价），
     * 还没排入的按新渠道排入草稿。调用方已锁住需求、校验过可见与状态。
     */
    public void changeSource(List<PurchaseRequirementDO> reqs, Counterparty cp, Long operatorId, String note) {
        if (!cp.isShop()) {
            drafts.requireSupplier(cp.supplierId());
        }
        Set<Long> touched = new LinkedHashSet<>();
        List<PurchaseDrafts.Placement> moves = new ArrayList<>();
        for (PurchaseRequirementDO r : reqs) {
            cp.applyTo(r);
            if (r.getPurchaserId() == null) {
                r.setPurchaserId(operatorId);
            }
            requirementMapper.updateById(r);
            for (PurchaseOrderItemDO i : draftItems(r.getId())) {
                PurchaseOrderDO po = orderMapper.selectById(i.getPoId());
                if (Counterparty.of(po).key().equals(cp.key()) && Objects.equals(po.getPurchaserId(), r.getPurchaserId())) {
                    continue;
                }
                i.setDeletedAt(LocalDateTime.now());
                itemMapper.updateById(i);
                touched.add(i.getPoId());
                moves.add(new PurchaseDrafts.Placement(r, r.getPurchaserId(), cp, i.getQuantity(), i.getUnitPrice()));
            }
        }
        drafts.settle(touched, operatorId);
        drafts.place(moves, null, note, operatorId);
        placeAvailable(reqs, note, operatorId);
    }

    private Map<Long, SupplierDO> activeSuppliers(Collection<Long> ids) {
        List<Long> keys = ids.stream().filter(Objects::nonNull).distinct().toList();
        Map<Long, SupplierDO> map = new HashMap<>(keys.size() * 2 + 1);
        if (!keys.isEmpty()) {
            supplierMapper.selectBatchIds(keys).stream()
                    .filter(s -> s.getDeletedAt() == null && Objects.equals(s.getStatus(), 1)
                            && Objects.equals(s.getTenantId(), PiStore.tenantId()))
                    .forEach(s -> map.put(s.getId(), s));
        }
        return map;
    }

    // ---------------------------------------------------------------- 真实型号变更（openspec actual-model-and-description）

    /**
     * 销售订单型号行因真实型号变更改了型号：需求（订单已取消的除外）跟着改并更新时间；草稿采购订单行跟着改；
     * 已下单的采购订单不改，只写日志提醒与供应商核对（详情另按需求型号比较后标红）。soItemModels：订单型号行 ID → 新型号
     */
    public void onSoItemModelChanged(Map<Long, String> soItemModels, Long operatorId) {
        if (soItemModels.isEmpty()) {
            return;
        }
        List<PurchaseRequirementDO> reqs = requirementMapper.selectList(new LambdaQueryWrapper<PurchaseRequirementDO>()
                .in(PurchaseRequirementDO::getSoItemId, soItemModels.keySet())
                .ne(PurchaseRequirementDO::getStatus, PurchaseConstants.REQ_ORDER_CANCELLED)
                .isNull(PurchaseRequirementDO::getDeletedAt));
        if (reqs.isEmpty()) {
            return;
        }
        List<Long> reqIds = reqs.stream().map(PurchaseRequirementDO::getId).toList();
        requirementMapper.lockByIds(reqIds);
        Map<Long, String> oldModels = new HashMap<>();
        for (PurchaseRequirementDO r : reqs) {
            String model = soItemModels.get(r.getSoItemId());
            oldModels.put(r.getId(), r.getModel());
            requirementMapper.update(null, new LambdaUpdateWrapper<PurchaseRequirementDO>()
                    .eq(PurchaseRequirementDO::getId, r.getId())
                    .set(PurchaseRequirementDO::getModel, model));
        }
        touch.touch(reqIds);
        List<PurchaseOrderItemDO> lines = itemMapper.selectList(new LambdaQueryWrapper<PurchaseOrderItemDO>()
                .in(PurchaseOrderItemDO::getRequirementId, reqIds)
                .isNull(PurchaseOrderItemDO::getDeletedAt));
        if (lines.isEmpty()) {
            return;
        }
        Map<Long, PurchaseOrderDO> orders = orderMapper.selectBatchIds(lines.stream().map(PurchaseOrderItemDO::getPoId).distinct().toList())
                .stream().collect(Collectors.toMap(PurchaseOrderDO::getId, o -> o));
        Map<Long, Long> soItemOf = reqs.stream().collect(Collectors.toMap(PurchaseRequirementDO::getId, PurchaseRequirementDO::getSoItemId));
        LocalDateTime now = LocalDateTime.now();
        for (PurchaseOrderItemDO line : lines) {
            PurchaseOrderDO po = orders.get(line.getPoId());
            if (po == null || po.getDeletedAt() != null || po.getStatus() == PurchaseConstants.PO_CANCELLED) {
                continue;
            }
            String model = soItemModels.get(soItemOf.get(line.getRequirementId()));
            String old = Objects.requireNonNullElse(line.getModel(), oldModels.get(line.getRequirementId()));
            if (po.getStatus() == PurchaseConstants.PO_DRAFT) {
                itemMapper.update(null, new LambdaUpdateWrapper<PurchaseOrderItemDO>()
                        .eq(PurchaseOrderItemDO::getId, line.getId())
                        .set(PurchaseOrderItemDO::getModel, model)
                        .set(PurchaseOrderItemDO::getUpdateTime, now));
                logs.add(po.getId(), "真实型号更新", old + " → " + model, operatorId);
            } else {
                logs.add(po.getId(), "真实型号更新", old + " → " + model + "（已下单，本单未修改，请与供应商核对）", operatorId);
            }
        }
    }

    // ---------------------------------------------------------------- 订单取消

    /** 没下单的需求关闭、草稿行删除；有已下单数量的标「订单已取消」，数量收成已下单数量，交给采购员处理 */
    public void onOrderCancelled(SalesOrderDO o, Long operatorId) {
        List<PurchaseRequirementDO> reqs = requirementMapper.selectList(new LambdaQueryWrapper<PurchaseRequirementDO>()
                .eq(PurchaseRequirementDO::getSoId, o.getId())
                .eq(PurchaseRequirementDO::getStatus, PurchaseConstants.REQ_ACTIVE)
                .isNull(PurchaseRequirementDO::getDeletedAt));
        if (reqs.isEmpty()) {
            return;
        }
        requirementMapper.lockByIds(reqs.stream().map(PurchaseRequirementDO::getId).toList());
        Map<Long, RequirementQty.Qty> q = qty.byRequirement(reqs.stream().map(PurchaseRequirementDO::getId).toList());
        Set<Long> touched = new LinkedHashSet<>();
        Set<Long> flagged = new LinkedHashSet<>();
        Map<Long, List<String>> modelsByPo = new LinkedHashMap<>();
        for (PurchaseRequirementDO r : reqs) {
            RequirementQty.Qty x = q.getOrDefault(r.getId(), RequirementQty.Qty.ZERO);
            if (x.draft() > 0) {
                drafts.takeFromDrafts(r.getId(), x.draft(), touched);
            }
            if (x.ordered() > 0) {
                r.setStatus(PurchaseConstants.REQ_ORDER_CANCELLED);
                r.setQuantity(x.ordered());
                orderedItems(r.getId()).forEach(i -> {
                    flagged.add(i.getPoId());
                    modelsByPo.computeIfAbsent(i.getPoId(), k -> new ArrayList<>()).add(r.getModel());
                });
            } else {
                r.setStatus(PurchaseConstants.REQ_CLOSED);
            }
            requirementMapper.updateById(r);
        }
        drafts.settle(touched, operatorId);
        for (Long poId : flagged) {
            logs.add(poId, "来源订单已取消", "订单 " + o.getSoNo() + " 已取消，请决定取消采购订单或保留货物", operatorId);
        }
        notices.orderCancelled(o, modelsByPo);
    }

    // ---------------------------------------------------------------- 改采购员

    /**
     * 改需求的采购员：草稿行移到新采购员对同一供应商的草稿（保留已填单价），
     * 没排入草稿的按建议供应商排入；新采购员为空时草稿行回到需求池。已下单的数量不动。
     */
    public void reassign(List<PurchaseRequirementDO> reqs, Long purchaserId, Long operatorId) {
        Map<Long, Long> before = new HashMap<>();
        reqs.forEach(r -> before.put(r.getId(), r.getPurchaserId()));
        Set<Long> touched = new LinkedHashSet<>();
        List<PurchaseDrafts.Placement> moves = new ArrayList<>();
        for (PurchaseRequirementDO r : reqs) {
            for (PurchaseOrderItemDO i : draftItems(r.getId())) {
                i.setDeletedAt(LocalDateTime.now());
                itemMapper.updateById(i);
                touched.add(i.getPoId());
                if (purchaserId != null) {
                    PurchaseOrderDO po = orderMapper.selectById(i.getPoId());
                    moves.add(new PurchaseDrafts.Placement(r, purchaserId, Counterparty.of(po), i.getQuantity(), i.getUnitPrice()));
                }
            }
            r.setPurchaserId(purchaserId);
            requirementMapper.updateById(r);
        }
        drafts.settle(touched, operatorId);
        drafts.place(moves, null, "改采购员", operatorId);
        if (purchaserId != null) {
            placeAvailable(reqs, "改采购员", operatorId);
        }
        notices.reassigned(reqs, before, purchaserId);
    }

    /** 订单详情改型号的采购员：改这些型号还没全部下单的有效需求 */
    public void reassignSoItems(Collection<Long> soItemIds, Long purchaserId, Long operatorId) {
        List<PurchaseRequirementDO> reqs = soItemIds.isEmpty() ? List.of()
                : requirementMapper.selectList(new LambdaQueryWrapper<PurchaseRequirementDO>()
                        .in(PurchaseRequirementDO::getSoItemId, soItemIds)
                        .eq(PurchaseRequirementDO::getStatus, PurchaseConstants.REQ_ACTIVE)
                        .isNull(PurchaseRequirementDO::getDeletedAt));
        if (reqs.isEmpty()) {
            return;
        }
        requirementMapper.lockByIds(reqs.stream().map(PurchaseRequirementDO::getId).toList());
        Map<Long, RequirementQty.Qty> q = qty.byRequirement(reqs.stream().map(PurchaseRequirementDO::getId).toList());
        List<PurchaseRequirementDO> open = reqs.stream()
                .filter(r -> q.getOrDefault(r.getId(), RequirementQty.Qty.ZERO).ordered() < r.getQuantity()).toList();
        if (!open.isEmpty()) {
            reassign(open, purchaserId, operatorId);
        }
    }

    /** 需求在草稿采购订单上的行（加锁草稿） */
    public List<PurchaseOrderItemDO> draftItems(Long requirementId) {
        List<PurchaseOrderItemDO> rows = itemMapper.selectList(new LambdaQueryWrapper<PurchaseOrderItemDO>()
                .eq(PurchaseOrderItemDO::getRequirementId, requirementId)
                .isNull(PurchaseOrderItemDO::getDeletedAt)
                .orderByAsc(PurchaseOrderItemDO::getId));
        List<PurchaseOrderItemDO> out = new ArrayList<>(rows.size());
        for (PurchaseOrderItemDO i : rows) {
            PurchaseOrderDO po = orderMapper.selectById(i.getPoId());
            if (po != null && po.getDeletedAt() == null && po.getStatus() == PurchaseConstants.PO_DRAFT) {
                orderMapper.lockById(po.getId());
                out.add(i);
            }
        }
        return out;
    }
}
