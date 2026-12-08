package com.zhul.erp.modules.purchase.purchasereturn.support;

import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.modules.system.constants.DocumentType;
import com.zhul.erp.modules.finance.service.PayableSyncService;
import com.zhul.erp.modules.inventory.constants.InvConstants;
import com.zhul.erp.modules.inventory.service.InventoryCosting;
import com.zhul.erp.modules.purchase.constants.PurchaseConstants;
import com.zhul.erp.modules.purchase.entity.PurchaseOrderDO;
import com.zhul.erp.modules.purchase.entity.PurchaseOrderItemDO;
import com.zhul.erp.modules.purchase.entity.PurchaseRequirementDO;
import com.zhul.erp.modules.purchase.purchasereturn.entity.PurchaseReturnDO;
import com.zhul.erp.modules.purchase.purchasereturn.entity.PurchaseReturnItemDO;
import com.zhul.erp.modules.purchase.repository.PurchaseOrderItemMapper;
import com.zhul.erp.modules.purchase.repository.PurchaseRequirementMapper;
import com.zhul.erp.modules.purchase.support.OrderPurchaseProgress;
import com.zhul.erp.modules.purchase.support.PurchaseDrafts;
import com.zhul.erp.modules.purchase.support.PurchaseLogs;
import com.zhul.erp.modules.purchase.support.RequirementQty;
import com.zhul.erp.modules.purchase.support.RequirementTouch;
import com.zhul.erp.modules.sales.entity.SalesOrderItemDO;
import com.zhul.erp.modules.sales.repository.SalesOrderItemMapper;
import com.zhul.erp.modules.system.doclog.DocLogs;
import com.zhul.erp.modules.warehouse.support.ReceivingQty;
import com.zhul.erp.modules.warehouse.support.ReceivingSupport;
import com.zhul.erp.modules.inquiry.support.CurrentUserResolver;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * 库存退回后重新采购（openspec stock-return-repurchase D1、D4）：退回数量从原采购订单行的订购数量扣回，
 * 回到销售订单的采购需求；采购退货单作废时加回。做法同到货差异「退货不补」。调用方事务内执行，加锁顺序：采购订单 → 采购需求。
 */
@Component
@RequiredArgsConstructor
public class StockReorder {

    private final ReceivingSupport support;
    private final PurchaseOrderItemMapper poItemMapper;
    private final PurchaseRequirementMapper requirementMapper;
    private final RequirementQty requirementQty;
    private final ReceivingQty receivingQty;
    private final PurchaseDrafts drafts;
    private final RequirementTouch touch;
    private final OrderPurchaseProgress progress;
    private final PayableSyncService payables;
    private final PurchaseLogs logs;
    private final DocLogs docLogs;
    private final SalesOrderItemMapper soItemMapper;
    private final CurrentUserResolver currentUser;
    private final com.zhul.erp.modules.purchase.purchasereturn.repository.PurchaseReturnMapper returnMapper;
    private final com.zhul.erp.modules.purchase.purchasereturn.repository.PurchaseReturnItemMapper returnItemMapper;

    /** 一张未作废的重新采购退货单在某个销售订单型号行上的数量 */
    public record Ref(Long soItemId, Long returnId, String returnNo, Long poId, int quantity) {
    }

    /** 销售订单型号行 → 未作废的重新采购退货单（采购需求、订单进度上显示「退回重采」） */
    public Map<Long, List<Ref>> bySoItem(java.util.Collection<Long> soItemIds) {
        List<Long> ids = soItemIds.stream().filter(Objects::nonNull).distinct().toList();
        if (ids.isEmpty()) {
            return Map.of();
        }
        List<PurchaseReturnItemDO> items = returnItemMapper.selectList(new com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<PurchaseReturnItemDO>()
                .in(PurchaseReturnItemDO::getSoItemId, ids)
                .isNull(PurchaseReturnItemDO::getDeletedAt));
        if (items.isEmpty()) {
            return Map.of();
        }
        Map<Long, PurchaseReturnDO> returns = new java.util.HashMap<>();
        returnMapper.selectBatchIds(items.stream().map(PurchaseReturnItemDO::getPurchaseReturnId).distinct().toList()).stream()
                .filter(r -> r.getDeletedAt() == null && Objects.equals(r.getReorder(), 1)
                        && r.getStatus() != com.zhul.erp.modules.purchase.purchasereturn.PurchaseReturnConstants.VOID)
                .forEach(r -> returns.put(r.getId(), r));
        Map<String, Ref> merged = new LinkedHashMap<>();
        for (PurchaseReturnItemDO i : items) {
            PurchaseReturnDO r = returns.get(i.getPurchaseReturnId());
            if (r != null) {
                merged.merge(i.getSoItemId() + ":" + r.getId(), new Ref(i.getSoItemId(), r.getId(), r.getReturnNo(), r.getPoId(), i.getQuantity()),
                        (a, b) -> new Ref(a.soItemId(), a.returnId(), a.returnNo(), a.poId(), a.quantity() + b.quantity()));
            }
        }
        return merged.values().stream().collect(java.util.stream.Collectors.groupingBy(Ref::soItemId));
    }

    /** 退回的一行：原采购订单行与数量 */
    public record Line(Long poItemId, int quantity) {
    }

    /** 生成前检查并锁原采购订单：批次都要有销售订单行和采购订单行，且来自同一张已下单的采购订单；返回这张采购订单 */
    public PurchaseOrderDO check(List<Line> lines, Long requestedPoId) {
        if (lines.stream().anyMatch(l -> l.poItemId() == null)) {
            throw new BizException("批次没有关联销售订单和采购订单，不能重新采购");
        }
        List<Long> poIds = lines.stream().map(l -> support.poItemOf(l.poItemId()).getPoId()).distinct().toList();
        if (poIds.size() > 1 || (requestedPoId != null && !Objects.equals(requestedPoId, poIds.get(0)))) {
            throw new BizException("重新采购时，选的批次要来自同一张采购订单");
        }
        PurchaseOrderDO po = support.lockPo(poIds.get(0), false);
        if (po.getStatus() != PurchaseConstants.PO_ORDERED) {
            throw new BizException("采购订单 " + po.getPoNo() + " 不是已下单状态，不能重新采购");
        }
        Map<Long, Integer> wanted = sum(lines);
        Map<Long, Integer> qualified = receivingQty.qualifiedByPoItem(wanted.keySet());
        for (Map.Entry<Long, Integer> e : wanted.entrySet()) {
            PurchaseOrderItemDO item = poItemMapper.selectById(e.getKey());
            if (item.getSoItemId() == null || item.getRequirementId() == null) {
                throw new BizException(item.getModel() + " 不是按销售订单采购的，不能重新采购");
            }
            int max = Math.min(item.getQuantity(), qualified.getOrDefault(item.getId(), 0));
            if (e.getValue() > max) {
                throw new BizException(item.getModel() + " 最多只能重新采购 " + max + " 个");
            }
        }
        return po;
    }

    /** 扣回订购数量（采购订单已由 check 锁住） */
    public void apply(PurchaseReturnDO p, PurchaseOrderDO po, List<PurchaseReturnItemDO> items) {
        List<String> text = new ArrayList<>();
        List<Long> reqIds = new ArrayList<>();
        List<Long> soItemIds = new ArrayList<>();
        for (Map.Entry<Long, Integer> e : sum(lines(items)).entrySet()) {
            PurchaseOrderItemDO item = poItemMapper.selectById(e.getKey());
            int before = item.getQuantity();
            item.setQuantity(before - e.getValue());
            poItemMapper.updateById(item);
            reqIds.add(item.getRequirementId());
            soItemIds.add(item.getSoItemId());
            text.add(item.getModel() + " 订购数量 " + before + " → " + item.getQuantity());
            soLog(item, "库存退回 " + e.getValue() + " 个，重新采购（" + p.getReturnNo() + "）");
        }
        after(po, reqIds, soItemIds, p);
        logs.add(po.getId(), "库存退回重新采购", String.join("；", text) + "，退回的数量回到采购需求（" + p.getReturnNo() + "）",
                currentUser.resolve());
    }

    /** 作废时加回订购数量；这部分已排到其他采购订单（需求可下单数量不够）时不能作废 */
    public void undo(PurchaseReturnDO p, List<PurchaseReturnItemDO> items) {
        Map<Long, Integer> back = sum(lines(items));
        if (back.isEmpty()) {
            return;
        }
        PurchaseOrderDO po = support.lockPo(support.poItemOf(back.keySet().iterator().next()).getPoId(), false);
        if (po.getStatus() != PurchaseConstants.PO_ORDERED) {
            throw new BizException("采购订单 " + po.getPoNo() + " 已取消，不能作废");
        }
        List<PurchaseOrderItemDO> rows = back.keySet().stream().map(poItemMapper::selectById).toList();
        List<Long> reqIds = rows.stream().map(PurchaseOrderItemDO::getRequirementId).distinct().toList();
        requirementMapper.lockByIds(reqIds);
        List<String> text = new ArrayList<>();
        for (PurchaseOrderItemDO item : rows) {
            int q = back.get(item.getId());
            PurchaseRequirementDO r = requirementMapper.selectById(item.getRequirementId());
            int available = r == null || r.getStatus() != PurchaseConstants.REQ_ACTIVE ? 0
                    : RequirementQty.available(r, requirementQty.of(r.getId()));
            if (available < q) {
                throw new BizException("这部分数量已经排到其他采购订单，不能作废");
            }
            int before = item.getQuantity();
            item.setQuantity(before + q);
            poItemMapper.updateById(item);
            text.add(item.getModel() + " 订购数量 " + before + " → " + item.getQuantity());
            soLog(item, "作废采购退货单 " + p.getReturnNo() + "，" + q + " 个不再重新采购");
        }
        after(po, reqIds, rows.stream().map(PurchaseOrderItemDO::getSoItemId).toList(), p);
        logs.add(po.getId(), "作废库存退回", String.join("；", text) + "（" + p.getReturnNo() + " 作废）", currentUser.resolve());
    }

    private void after(PurchaseOrderDO po, List<Long> reqIds, List<Long> soItemIds, PurchaseReturnDO p) {
        drafts.recalc(po);
        touch.touch(reqIds);
        progress.sync(soItemIds);
        payables.syncPurchaseOrder(po.getId(), new InventoryCosting.Trigger(InvConstants.CA_PO_FEE, "PR", p.getId(), p.getReturnNo()));
    }

    private void soLog(PurchaseOrderItemDO item, String text) {
        SalesOrderItemDO so = soItemMapper.selectById(item.getSoItemId());
        if (so != null) {
            docLogs.add(DocumentType.SO, so.getSoId(), "重新采购", item.getModel() + " " + text);
        }
    }

    private static List<Line> lines(List<PurchaseReturnItemDO> items) {
        return items.stream().map(i -> new Line(i.getPoItemId(), i.getQuantity())).toList();
    }

    private static Map<Long, Integer> sum(List<Line> lines) {
        Map<Long, Integer> out = new LinkedHashMap<>();
        lines.stream().filter(l -> l.poItemId() != null && l.quantity() > 0).forEach(l -> out.merge(l.poItemId(), l.quantity(), Integer::sum));
        return out;
    }
}
