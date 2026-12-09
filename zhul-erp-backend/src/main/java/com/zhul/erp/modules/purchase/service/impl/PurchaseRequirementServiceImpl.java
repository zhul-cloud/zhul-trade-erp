package com.zhul.erp.modules.purchase.service.impl;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.modules.inquiry.support.CurrentUserResolver;
import com.zhul.erp.framework.security.DataScope;
import com.zhul.erp.framework.security.DataScopeResolver;
import com.zhul.erp.framework.security.PermissionChecker;
import com.zhul.erp.modules.inquiry.support.InquiryLookups;
import com.zhul.erp.modules.masterdata.entity.CustomerDO;
import com.zhul.erp.modules.masterdata.entity.SupplierDO;
import com.zhul.erp.modules.masterdata.repository.CustomerMapper;
import com.zhul.erp.modules.masterdata.repository.SupplierMapper;
import com.zhul.erp.modules.purchase.constants.PurchaseConstants;
import com.zhul.erp.modules.purchase.dto.AssignRequirementsRequest;
import com.zhul.erp.modules.purchase.dto.GeneratePreviewVO;
import com.zhul.erp.modules.purchase.dto.GeneratePurchaseRequest;
import com.zhul.erp.modules.purchase.dto.RequirementOrderVO;
import com.zhul.erp.modules.purchase.dto.RequirementPageQuery;
import com.zhul.erp.modules.purchase.dto.SourceRequest;
import com.zhul.erp.modules.purchase.dto.RequirementStatsVO;
import com.zhul.erp.modules.purchase.dto.RequirementVO;
import com.zhul.erp.modules.purchase.dto.SplitRequirementRequest;
import com.zhul.erp.modules.purchase.dto.RemoveRequirementRequest;
import com.zhul.erp.modules.purchase.entity.PurchaseOrderDO;
import com.zhul.erp.modules.purchase.entity.PurchaseOrderItemDO;
import com.zhul.erp.modules.purchase.entity.PurchaseRequirementDO;
import com.zhul.erp.modules.purchase.repository.PurchaseOrderItemMapper;
import com.zhul.erp.modules.purchase.repository.PurchaseOrderMapper;
import com.zhul.erp.modules.purchase.repository.PurchaseRequirementMapper;
import com.zhul.erp.modules.purchase.service.PurchaseRequirementService;
import com.zhul.erp.modules.purchase.support.Counterparty;
import com.zhul.erp.modules.purchase.support.PurchaseDrafts;
import com.zhul.erp.modules.purchase.support.RequirementLifecycle;
import com.zhul.erp.modules.purchase.support.RequirementQty;
import com.zhul.erp.modules.sales.entity.SalesOrderDO;
import com.zhul.erp.modules.sales.entity.SalesOrderItemDO;
import com.zhul.erp.modules.sales.repository.SalesOrderItemMapper;
import com.zhul.erp.modules.sales.repository.SalesOrderMapper;
import com.zhul.erp.modules.sales.support.PiStore;
import com.zhul.erp.modules.system.entity.SysConfigDO;
import com.zhul.erp.modules.system.repository.SysConfigMapper;
import com.zhul.erp.modules.system.service.LogService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;

@Service
@RequiredArgsConstructor
public class PurchaseRequirementServiceImpl implements PurchaseRequirementService {

    private static final int KEYWORD_LIMIT = 500;
    private static final String PERM_ASSIGN = "purchase:requirement:assign";
    /** 需求在已下单（2）或草稿 + 已下单（1, 2）采购订单上的数量 */
    private static final String PLACED_SQL = "(SELECT COALESCE(SUM(pi.quantity), 0) FROM purchase_order_item pi "
            + "JOIN purchase_order po ON po.id = pi.po_id WHERE pi.requirement_id = purchase_requirement.id "
            + "AND pi.deleted_at IS NULL AND po.deleted_at IS NULL AND po.status IN (%s))";

    private final PurchaseRequirementMapper requirementMapper;
    private final com.zhul.erp.modules.sales.support.ItemRemarks itemRemarks;
    private final PurchaseOrderMapper orderMapper;
    private final PurchaseOrderItemMapper itemMapper;
    private final SalesOrderMapper soMapper;
    private final SalesOrderItemMapper soItemMapper;
    private final CustomerMapper customerMapper;
    private final SupplierMapper supplierMapper;
    private final RequirementQty qty;
    private final PurchaseDrafts drafts;
    private final RequirementLifecycle lifecycle;
    private final DataScopeResolver dataScopeResolver;
    private final PermissionChecker perm;
    private final CurrentUserResolver currentUser;
    private final InquiryLookups lookups;
    private final LogService logService;
    private final SysConfigMapper sysConfigMapper;
    private final com.zhul.erp.modules.purchase.support.OrderPurchaseProgress progress;
    private final com.zhul.erp.modules.purchase.purchasereturn.support.StockReorder stockReorder;

    // ---------------------------------------------------------------- 列表与统计

    /** 两个视图共用的筛选条件 */
    private LambdaQueryWrapper<PurchaseRequirementDO> filtered(RequirementPageQuery q) {
        int tenant = PiStore.tenantId();
        LambdaQueryWrapper<PurchaseRequirementDO> w = scoped();
        String view = StringUtils.hasText(q.getView()) ? q.getView().trim() : "open";
        if ("open".equals(view)) {
            w.eq(PurchaseRequirementDO::getStatus, PurchaseConstants.REQ_ACTIVE)
                    .apply("purchase_requirement.quantity > " + PLACED_SQL.formatted("2"));
        } else if ("need".equals(view)) {
            w.eq(PurchaseRequirementDO::getStatus, PurchaseConstants.REQ_ACTIVE)
                    .apply("purchase_requirement.quantity > " + PLACED_SQL.formatted("1, 2"));
        }
        if (Boolean.TRUE.equals(q.getMine())) {
            Long me = currentUser.resolve();
            w.eq(PurchaseRequirementDO::getPurchaserId, me == null ? -1L : me);
        }
        if (q.getPurchaserId() != null) {
            w.eq(PurchaseRequirementDO::getPurchaserId, q.getPurchaserId());
        }
        if (q.getSupplierId() != null) {
            w.eq(PurchaseRequirementDO::getSuggestedSupplierId, q.getSupplierId());
        }
        if ("supplier".equals(q.getSourceType())) {
            w.isNotNull(PurchaseRequirementDO::getSuggestedSupplierId);
        } else if ("shop".equals(q.getSourceType())) {
            w.isNull(PurchaseRequirementDO::getSuggestedSupplierId).ne(PurchaseRequirementDO::getSuggestedShopName, "");
        } else if ("none".equals(q.getSourceType())) {
            w.isNull(PurchaseRequirementDO::getSuggestedSupplierId).eq(PurchaseRequirementDO::getSuggestedShopName, "");
        }
        if (Boolean.TRUE.equals(q.getOverdue())) {
            w.eq(PurchaseRequirementDO::getStatus, PurchaseConstants.REQ_ACTIVE)
                    .apply("purchase_requirement.quantity > " + PLACED_SQL.formatted("2"))
                    .le(PurchaseRequirementDO::getCreateTime, overdueCutoff());
        }
        if (q.getStockType() != null) {
            w.apply("EXISTS (SELECT 1 FROM sales_order_item si WHERE si.id = purchase_requirement.so_item_id AND si.stock_type = {0})",
                    q.getStockType());
        }
        if (StringUtils.hasText(q.getKeyword())) {
            String kw = q.getKeyword().trim();
            List<Long> customerIds = customerMapper.selectList(new LambdaQueryWrapper<CustomerDO>()
                            .select(CustomerDO::getId)
                            .eq(CustomerDO::getTenantId, tenant)
                            .and(x -> x.like(CustomerDO::getName, kw).or().like(CustomerDO::getShortName, kw))
                            .last("LIMIT " + KEYWORD_LIMIT))
                    .stream().map(CustomerDO::getId).toList();
            List<Long> soIds = soMapper.selectList(new LambdaQueryWrapper<SalesOrderDO>()
                            .select(SalesOrderDO::getId)
                            .eq(SalesOrderDO::getTenantId, tenant)
                            .and(x -> {
                                x.like(SalesOrderDO::getSoNo, kw);
                                if (!customerIds.isEmpty()) {
                                    x.or().in(SalesOrderDO::getCustomerId, customerIds);
                                }
                            })
                            .last("LIMIT " + KEYWORD_LIMIT))
                    .stream().map(SalesOrderDO::getId).toList();
            w.and(x -> {
                x.like(PurchaseRequirementDO::getModel, kw).or().like(PurchaseRequirementDO::getDescription, kw);
                if (!soIds.isEmpty()) {
                    x.or().in(PurchaseRequirementDO::getSoId, soIds);
                }
            });
        }
        return w;
    }

    private static int pageSize(Integer v) {
        return v == null || v <= 0 ? 20 : Math.min(v, 100);
    }

    @Override
    public PageResult<RequirementVO> page(RequirementPageQuery q) {
        LambdaQueryWrapper<PurchaseRequirementDO> w = filtered(q);
        int size = pageSize(q.getPageSize());
        int page = Math.max(1, q.getPage() == null ? 1 : q.getPage());
        long total = requirementMapper.selectCount(w);
        if (total == 0) {
            return PageResult.of(0L, List.of());
        }
        w.orderByDesc(PurchaseRequirementDO::getUpdateTime).orderByDesc(PurchaseRequirementDO::getId)
                .last("LIMIT " + (long) (page - 1) * size + ", " + size);
        return PageResult.of(total, toVos(requirementMapper.selectList(w)));
    }

    /** 按订单：先按订单分组（订单按其需求最近的更新时间倒序）分页，再取这一页订单的需求 */
    @Override
    public PageResult<RequirementOrderVO> orders(RequirementPageQuery q) {
        Map<Long, java.time.LocalDateTime> latest = new HashMap<>();
        requirementMapper.selectList(filtered(q).select(PurchaseRequirementDO::getSoId, PurchaseRequirementDO::getUpdateTime))
                .forEach(r -> latest.merge(r.getSoId(), r.getUpdateTime(), (a, b) -> a.isAfter(b) ? a : b));
        if (latest.isEmpty()) {
            return PageResult.of(0L, List.of());
        }
        List<Long> sorted = latest.entrySet().stream()
                .sorted((x, y) -> {
                    int c = y.getValue().compareTo(x.getValue());
                    return c != 0 ? c : Long.compare(y.getKey(), x.getKey());
                })
                .map(Map.Entry::getKey).toList();
        int size = pageSize(q.getPageSize());
        int page = Math.max(1, q.getPage() == null ? 1 : q.getPage());
        List<Long> pageIds = sorted.stream().skip((long) (page - 1) * size).limit(size).toList();
        if (pageIds.isEmpty()) {
            return PageResult.of((long) sorted.size(), List.of());
        }
        List<RequirementVO> lines = toVos(requirementMapper.selectList(filtered(q).in(PurchaseRequirementDO::getSoId, pageIds)
                .orderByDesc(PurchaseRequirementDO::getUpdateTime).orderByDesc(PurchaseRequirementDO::getId)));
        Map<Long, List<RequirementVO>> bySo = lines.stream().collect(Collectors.groupingBy(RequirementVO::getSoId, LinkedHashMap::new, Collectors.toList()));
        Map<Long, SalesOrderDO> orders = new HashMap<>();
        soMapper.selectBatchIds(pageIds).forEach(o -> orders.put(o.getId(), o));
        Map<Long, CustomerDO> customers = lookups.customers(orders.values().stream().map(SalesOrderDO::getCustomerId).toList());
        Map<Long, String> owners = lookups.userNames(orders.values().stream().map(SalesOrderDO::getOwnerId).toList());
        List<RequirementOrderVO> out = new ArrayList<>(pageIds.size());
        for (Long soId : pageIds) {
            SalesOrderDO o = orders.get(soId);
            List<RequirementVO> ls = bySo.getOrDefault(soId, List.of());
            RequirementOrderVO vo = new RequirementOrderVO();
            vo.setSoId(soId);
            if (o != null) {
                vo.setSoNo(o.getSoNo());
                vo.setSalesDate(o.getSalesDate());
                CustomerDO c = customers.get(o.getCustomerId());
                vo.setCustomerName(InquiryLookups.customerName(c));
                vo.setCustomerCountry(c == null ? null : c.getCountry());
                vo.setCustomerType(o.getCustomerType());
                vo.setStockType(o.getStockType());
                vo.setSource(o.getSource());
                vo.setOwnerName(owners.get(o.getOwnerId()));
                vo.setSalesRemark(o.getRemark() == null ? "" : o.getRemark());
            }
            vo.setOrderedCount((int) ls.stream().filter(x -> "ordered".equals(x.getStatus())).count());
            vo.setPartialCount((int) ls.stream().filter(x -> "partial".equals(x.getStatus())).count());
            vo.setDraftCount((int) ls.stream().filter(x -> "draft".equals(x.getStatus())).count());
            vo.setPendingCount((int) ls.stream().filter(x -> "pending".equals(x.getStatus())).count());
            vo.setOverdueCount((int) ls.stream().filter(x -> x.getOverdueHours() != null).count());
            vo.setUpdateTime(latest.get(soId));
            vo.setLines(ls);
            out.add(vo);
        }
        return PageResult.of((long) sorted.size(), out);
    }

    @Override
    public RequirementStatsVO stats(boolean mine) {
        RequirementQuery base = new RequirementQuery(mine);
        RequirementStatsVO vo = new RequirementStatsVO();
        vo.setOpen(requirementMapper.selectCount(base.open()));
        vo.setNeed(requirementMapper.selectCount(base.need()));
        vo.setUnplanned(requirementMapper.selectCount(base.open().isNull(PurchaseRequirementDO::getSuggestedSupplierId)
                .eq(PurchaseRequirementDO::getSuggestedShopName, "")));
        vo.setInDraft(vo.getOpen() - vo.getNeed());
        vo.setOverdue(requirementMapper.selectCount(base.open().le(PurchaseRequirementDO::getCreateTime, overdueCutoff())));
        DataScope scope = dataScopeResolver.current();
        vo.setUnassigned((scope.isAll() || canAssign()) && !mine ? requirementMapper.selectCount(base.need()
                .isNull(PurchaseRequirementDO::getPurchaserId)) : 0L);
        LambdaQueryWrapper<PurchaseOrderDO> d = new LambdaQueryWrapper<PurchaseOrderDO>()
                .eq(PurchaseOrderDO::getTenantId, PiStore.tenantId())
                .eq(PurchaseOrderDO::getStatus, PurchaseConstants.PO_DRAFT)
                .isNull(PurchaseOrderDO::getDeletedAt);
        scope.apply(d, PurchaseOrderDO::getPurchaserId);
        if (mine) {
            Long me = currentUser.resolve();
            d.eq(PurchaseOrderDO::getPurchaserId, me == null ? -1L : me);
        }
        vo.setDrafts(orderMapper.selectCount(d));
        return vo;
    }

    /** 统计用的基础条件：数据范围、有效、（可选）只看我负责的 */
    private final class RequirementQuery {
        private final boolean mine;

        RequirementQuery(boolean mine) {
            this.mine = mine;
        }

        private LambdaQueryWrapper<PurchaseRequirementDO> base() {
            LambdaQueryWrapper<PurchaseRequirementDO> w = scoped().eq(PurchaseRequirementDO::getStatus, PurchaseConstants.REQ_ACTIVE);
            if (mine) {
                Long me = currentUser.resolve();
                w.eq(PurchaseRequirementDO::getPurchaserId, me == null ? -1L : me);
            }
            return w;
        }

        LambdaQueryWrapper<PurchaseRequirementDO> open() {
            return base().apply("purchase_requirement.quantity > " + PLACED_SQL.formatted("2"));
        }

        LambdaQueryWrapper<PurchaseRequirementDO> need() {
            return base().apply("purchase_requirement.quantity > " + PLACED_SQL.formatted("1, 2"));
        }
    }

    private List<RequirementVO> toVos(List<PurchaseRequirementDO> rows) {
        List<Long> ids = rows.stream().map(PurchaseRequirementDO::getId).toList();
        Map<Long, RequirementQty.Qty> q = qty.byRequirement(ids);
        Map<Long, SalesOrderDO> orders = new HashMap<>();
        soMapper.selectBatchIds(rows.stream().map(PurchaseRequirementDO::getSoId).distinct().toList()).forEach(o -> orders.put(o.getId(), o));
        Map<Long, Integer> stock = new HashMap<>();
        soItemMapper.selectBatchIds(rows.stream().map(PurchaseRequirementDO::getSoItemId).distinct().toList())
                .forEach(i -> stock.put(i.getId(), i.getStockType()));
        Map<Long, CustomerDO> customers = lookups.customers(orders.values().stream().map(SalesOrderDO::getCustomerId).toList());
        Map<Long, List<PurchaseOrderItemDO>> lines = ids.isEmpty() ? Map.of()
                : itemMapper.selectList(new LambdaQueryWrapper<PurchaseOrderItemDO>()
                        .in(PurchaseOrderItemDO::getRequirementId, ids)
                        .isNull(PurchaseOrderItemDO::getDeletedAt))
                .stream().collect(Collectors.groupingBy(PurchaseOrderItemDO::getRequirementId));
        Map<Long, PurchaseOrderDO> pos = new HashMap<>();
        Set<Long> poIds = lines.values().stream().flatMap(List::stream).map(PurchaseOrderItemDO::getPoId).collect(Collectors.toSet());
        if (!poIds.isEmpty()) {
            orderMapper.selectBatchIds(poIds).stream()
                    .filter(p -> p.getDeletedAt() == null && p.getStatus() != PurchaseConstants.PO_CANCELLED)
                    .forEach(p -> pos.put(p.getId(), p));
        }
        Map<Long, String> suppliers = supplierNames(Stream.concat(rows.stream().map(PurchaseRequirementDO::getSuggestedSupplierId),
                pos.values().stream().map(PurchaseOrderDO::getSupplierId)).toList());
        Map<Long, String> users = lookups.userNames(Stream.concat(rows.stream().map(PurchaseRequirementDO::getPurchaserId),
                pos.values().stream().map(PurchaseOrderDO::getPurchaserId)).toList());
        int overdueHours = overdueHours();
        LocalDateTime now = LocalDateTime.now();
        Map<Long, com.zhul.erp.modules.sales.support.ItemRemarks.Remark> remarks = itemRemarks.ofSoItems(rows.stream().map(PurchaseRequirementDO::getSoItemId).toList());
        Map<Long, List<com.zhul.erp.modules.purchase.purchasereturn.support.StockReorder.Ref>> reorders = stockReorder.bySoItem(
                rows.stream().map(PurchaseRequirementDO::getSoItemId).toList());
        List<RequirementVO> out = new ArrayList<>(rows.size());
        for (PurchaseRequirementDO r : rows) {
            RequirementQty.Qty x = q.getOrDefault(r.getId(), RequirementQty.Qty.ZERO);
            RequirementVO vo = new RequirementVO();
            vo.setId(r.getId());
            var remark = remarks.get(r.getSoItemId());
            vo.setItemRemark(remark == null ? "" : remark.text());
            vo.setSoId(r.getSoId());
            SalesOrderDO o = orders.get(r.getSoId());
            if (o != null) {
                vo.setSoNo(o.getSoNo());
                vo.setSalesDate(o.getSalesDate());
                CustomerDO c = customers.get(o.getCustomerId());
                vo.setCustomerName(InquiryLookups.customerName(c));
                vo.setCustomerCountry(c == null ? null : c.getCountry());
            }
            vo.setModel(r.getModel());
            vo.setBrand(r.getBrand());
            vo.setCategory(r.getCategory());
            vo.setDescription(r.getDescription());
            vo.setQuantity(r.getQuantity());
            vo.setRemovedQty(r.getRemovedQty() == null ? 0 : r.getRemovedQty());
            vo.setRemoveReason(r.getRemoveReason());
            vo.setDraftQty(x.draft());
            vo.setOrderedQty(x.ordered());
            vo.setAvailableQty(r.getStatus() == PurchaseConstants.REQ_ACTIVE ? RequirementQty.available(r, x) : 0);
            vo.setTargetPrice(r.getTargetPrice());
            vo.setPurchaserId(r.getPurchaserId());
            vo.setPurchaserName(users.get(r.getPurchaserId()));
            vo.setSuggestedSupplierId(r.getSuggestedSupplierId());
            vo.setSuggestedSupplierName(suppliers.get(r.getSuggestedSupplierId()));
            vo.setSuggestedChannel(r.getSuggestedChannel());
            vo.setSuggestedChannelName(PurchaseConstants.CHANNEL_NAMES.get(r.getSuggestedChannel()));
            vo.setSuggestedShopName(r.getSuggestedShopName());
            vo.setStockType(stock.get(r.getSoItemId()));
            String[] st = statusOf(r, x);
            vo.setStatus(st[0]);
            vo.setStatusName(st[1]);
            vo.setOverdueHours(overdue(r, x, overdueHours, now));
            List<RequirementVO.PoRef> refs = new ArrayList<>();
            for (PurchaseOrderItemDO i : lines.getOrDefault(r.getId(), List.of())) {
                PurchaseOrderDO p = pos.get(i.getPoId());
                if (p == null) {
                    continue;
                }
                RequirementVO.PoRef ref = new RequirementVO.PoRef();
                ref.setId(p.getId());
                ref.setPoNo(p.getPoNo());
                ref.setStatus(p.getStatus());
                Counterparty cp = Counterparty.of(p);
                ref.setShop(cp.isShop());
                ref.setSupplierName(cp.isShop() ? cp.shopTitle() : suppliers.get(p.getSupplierId()));
                ref.setPurchaserName(users.get(p.getPurchaserId()));
                ref.setQuantity(i.getQuantity());
                refs.add(ref);
            }
            vo.setPurchaseOrders(refs);
            vo.setReorders(reorders.getOrDefault(r.getSoItemId(), List.of()).stream().map(x0 -> {
                RequirementVO.ReorderRef rr = new RequirementVO.ReorderRef();
                PurchaseOrderDO p = pos.get(x0.poId());
                rr.setReturnId(x0.returnId());
                rr.setReturnNo(x0.returnNo());
                rr.setPoId(x0.poId());
                rr.setPoNo(p == null ? null : p.getPoNo());
                rr.setSupplierName(p == null ? null : suppliers.get(p.getSupplierId()));
                rr.setQuantity(x0.quantity());
                return rr;
            }).toList());
            vo.setCreateTime(r.getCreateTime());
            vo.setCreateBy(r.getCreateBy());
            vo.setUpdateTime(r.getUpdateTime());
            vo.setUpdateBy(r.getUpdateBy());
            out.add(vo);
        }
        return out;
    }

    /** 超时未下单：有效、还没全部下单（草稿中也算）、生成超过时限；返回超出时限的小时数，没超时为 null */
    static Long overdue(PurchaseRequirementDO r, RequirementQty.Qty x, int hours, LocalDateTime now) {
        if (r.getStatus() != PurchaseConstants.REQ_ACTIVE || x.ordered() >= r.getQuantity() || r.getCreateTime() == null) {
            return null;
        }
        LocalDateTime due = r.getCreateTime().plusHours(hours);
        return now.isBefore(due) ? null : Duration.between(due, now).toHours();
    }

    private LocalDateTime overdueCutoff() {
        return LocalDateTime.now().minusHours(overdueHours());
    }

    /** 超时时限（小时）：租户设置优先，其次平台模板，没配或填错时用默认值 */
    private int overdueHours() {
        String v = sysConfigMapper.selectList(new LambdaQueryWrapper<SysConfigDO>()
                        .eq(SysConfigDO::getConfigKey, PurchaseConstants.CONFIG_OVERDUE_HOURS)
                        .in(SysConfigDO::getTenantId, List.of(0, PiStore.tenantId()))
                        .isNull(SysConfigDO::getDeletedAt))
                .stream().max(Comparator.comparing(SysConfigDO::getTenantId)).map(SysConfigDO::getConfigValue).orElse(null);
        try {
            int n = v == null ? 0 : Integer.parseInt(v.trim());
            return n > 0 ? n : PurchaseConstants.DEFAULT_OVERDUE_HOURS;
        } catch (NumberFormatException e) {
            return PurchaseConstants.DEFAULT_OVERDUE_HOURS;
        }
    }

    /** 显示状态：由数量得出 */
    static String[] statusOf(PurchaseRequirementDO r, RequirementQty.Qty x) {
        if (r.getStatus() == PurchaseConstants.REQ_CLOSED) {
            return new String[]{"closed", PurchaseConstants.REQ_VIEW_CLOSED};
        }
        if (r.getStatus() == PurchaseConstants.REQ_ORDER_CANCELLED) {
            return new String[]{"orderCancelled", PurchaseConstants.REQ_VIEW_ORDER_CANCELLED};
        }
        if (x.ordered() >= r.getQuantity()) {
            return new String[]{"ordered", PurchaseConstants.REQ_VIEW_ORDERED};
        }
        if (x.ordered() > 0) {
            return new String[]{"partial", PurchaseConstants.REQ_VIEW_PARTIAL};
        }
        if (x.draft() > 0) {
            return new String[]{"draft", PurchaseConstants.REQ_VIEW_DRAFT};
        }
        return new String[]{"pending", PurchaseConstants.REQ_VIEW_PENDING};
    }

    private Map<Long, String> supplierNames(Collection<Long> ids) {
        List<Long> keys = ids.stream().filter(Objects::nonNull).distinct().toList();
        Map<Long, String> map = new HashMap<>(keys.size() * 2 + 1);
        if (!keys.isEmpty()) {
            supplierMapper.selectBatchIds(keys).forEach(s -> map.put(s.getId(), s.getName()));
        }
        return map;
    }

    // ---------------------------------------------------------------- 拆分与指派

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void split(Long id, SplitRequirementRequest req) {
        PurchaseRequirementDO r = lockVisible(List.of(id)).get(0);
        if (r.getStatus() != PurchaseConstants.REQ_ACTIVE) {
            throw new BizException("需求已关闭，不能拆分");
        }
        if (req.getPurchaserId() != null) {
            requireUser(req.getPurchaserId());
        }
        Counterparty target = req.getSupplierId() != null || StringUtils.hasText(req.getShopName())
                ? Counterparty.of(req.getSupplierId(), req.getChannel(), req.getShopName()) : null;
        if (target != null && !target.isShop()) {
            drafts.requireSupplier(target.supplierId());
        }
        RequirementQty.Qty x = qty.of(id);
        int notOrdered = r.getQuantity() - x.ordered();
        int max = x.ordered() > 0 ? notOrdered : r.getQuantity() - 1;
        int n = req.getQuantity();
        if (max <= 0) {
            throw new BizException(x.ordered() > 0 ? "这条需求已经全部下单，不能拆分" : "需求只有 1 个，不能拆分");
        }
        if (n > max) {
            throw new BizException("最多能拆出 " + max + " 个");
        }
        Long operator = currentUser.resolve();
        int fromDraft = Math.max(0, n - RequirementQty.available(r, x));
        Set<Long> touched = new LinkedHashSet<>();
        if (fromDraft > 0) {
            drafts.takeFromDrafts(r.getId(), fromDraft, touched);
        }
        r.setQuantity(r.getQuantity() - n);
        requirementMapper.updateById(r);
        PurchaseRequirementDO y = new PurchaseRequirementDO();
        y.setTenantId(r.getTenantId());
        y.setSoId(r.getSoId());
        y.setSoItemId(r.getSoItemId());
        y.setQuotationItemId(r.getQuotationItemId());
        y.setProductId(r.getProductId());
        y.setModel(r.getModel());
        y.setBrand(r.getBrand());
        y.setQuantity(n);
        y.setTargetPrice(r.getTargetPrice());
        y.setPurchaserId(req.getPurchaserId() != null ? req.getPurchaserId() : r.getPurchaserId());
        y.setCategory(r.getCategory());
        y.setDescription(r.getDescription());
        if (target != null) {
            target.applyTo(y);
        } else {
            y.setSuggestedSupplierId(r.getSuggestedSupplierId());
            y.setSuggestedChannel(r.getSuggestedChannel());
            y.setSuggestedShopName(r.getSuggestedShopName());
        }
        y.setStatus(PurchaseConstants.REQ_ACTIVE);
        requirementMapper.insert(y);
        drafts.settle(touched, operator);
        lifecycle.placeAvailable(List.of(y), "拆分需求", operator);
        logService.recordOperateLog(PurchaseConstants.MENU_REQUIREMENT, "拆分采购需求", null,
                Map.of("model", r.getModel(), "remain", r.getQuantity(), "split", n));
    }

    /** 删除原因（openspec purchase-requirement-delete） */
    private static final Map<String, String> REMOVE_REASONS = Map.of("stock", "仓库有库存", "outside", "在系统外采购", "other", "其他");

    /**
     * 删除需求里还没下单的数量（含草稿中的）：先从草稿行扣出，再减需求数量；全部没下单时整条软删除。
     * 一个事务内完成，需求加行锁，防止与下单、拆分并发；结束后重算来源型号行的进度。
     */
    @Override
    @Transactional(rollbackFor = Exception.class)
    public void remove(Long id, RemoveRequirementRequest req) {
        String note = req.getNote() == null ? "" : req.getNote().trim();
        if ("other".equals(req.getReason()) && note.isEmpty()) {
            throw new BizException("请填写删除说明");
        }
        PurchaseRequirementDO r = lockVisible(List.of(id)).get(0);
        if (r.getStatus() != PurchaseConstants.REQ_ACTIVE) {
            throw new BizException("需求已关闭，不能删除");
        }
        RequirementQty.Qty x = qty.of(id);
        int n = r.getQuantity() - x.ordered();
        if (n <= 0) {
            throw new BizException("这条需求已经全部下单，不能删除");
        }
        Long operator = currentUser.resolve();
        Set<Long> touched = new LinkedHashSet<>();
        if (x.draft() > 0) {
            drafts.takeFromDrafts(r.getId(), x.draft(), touched);
        }
        String reason = REMOVE_REASONS.get(req.getReason()) + (note.isEmpty() ? "" : "：" + note);
        r.setQuantity(x.ordered());
        r.setRemovedQty((r.getRemovedQty() == null ? 0 : r.getRemovedQty()) + n);
        r.setRemoveReason(reason);
        if (x.ordered() == 0) {
            r.setDeletedAt(LocalDateTime.now());
        }
        requirementMapper.updateById(r);
        drafts.settle(touched, operator);
        progress.sync(List.of(r.getSoItemId()));
        SalesOrderDO o = soMapper.selectById(r.getSoId());
        Map<String, Object> after = new LinkedHashMap<>();
        after.put("soNo", o == null ? "" : o.getSoNo());
        after.put("items", r.getModel() + " × " + n);
        after.put("reason", reason);
        after.put("remain", r.getQuantity());
        logService.recordOperateLog(PurchaseConstants.MENU_REQUIREMENT, "删除采购需求", null, after);
        logService.recordOperateLog(com.zhul.erp.modules.sales.constants.SalesConstants.MENU_SO, "删除采购需求", null, after);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void assign(AssignRequirementsRequest req) {
        if (req.getPurchaserId() != null) {
            requireUser(req.getPurchaserId());
        }
        List<PurchaseRequirementDO> rows = lockVisible(req.getIds());
        Map<Long, RequirementQty.Qty> q = qty.byRequirement(req.getIds());
        List<PurchaseRequirementDO> open = rows.stream()
                .filter(r -> r.getStatus() == PurchaseConstants.REQ_ACTIVE
                        && q.getOrDefault(r.getId(), RequirementQty.Qty.ZERO).ordered() < r.getQuantity())
                .toList();
        if (open.isEmpty()) {
            throw new BizException("选中的需求都已下单或已关闭");
        }
        Map<Long, String> names = lookups.userNames(Stream.concat(open.stream().map(PurchaseRequirementDO::getPurchaserId),
                Stream.of(req.getPurchaserId())).toList());
        List<String> changes = open.stream().filter(r -> !Objects.equals(r.getPurchaserId(), req.getPurchaserId()))
                .map(r -> r.getModel() + " " + names.getOrDefault(r.getPurchaserId(), "未指定") + " → "
                        + names.getOrDefault(req.getPurchaserId(), "未指定"))
                .toList();
        lifecycle.reassign(open, req.getPurchaserId(), currentUser.resolve());
        syncOrderPurchasers(open);
        logService.recordOperateLog(PurchaseConstants.MENU_REQUIREMENT, "指派采购员", null, Map.of("items", changes));
    }

    /** 订单型号行的采购员跟着第一条有效需求，保持旧的显示与筛选一致 */
    private void syncOrderPurchasers(List<PurchaseRequirementDO> reqs) {
        for (Long soItemId : reqs.stream().map(PurchaseRequirementDO::getSoItemId).collect(Collectors.toCollection(LinkedHashSet::new))) {
            PurchaseRequirementDO first = requirementMapper.selectOne(new LambdaQueryWrapper<PurchaseRequirementDO>()
                    .eq(PurchaseRequirementDO::getSoItemId, soItemId)
                    .eq(PurchaseRequirementDO::getStatus, PurchaseConstants.REQ_ACTIVE)
                    .isNull(PurchaseRequirementDO::getDeletedAt)
                    .orderByAsc(PurchaseRequirementDO::getId)
                    .last("LIMIT 1"));
            SalesOrderItemDO i = soItemMapper.selectById(soItemId);
            if (first != null && i != null && !Objects.equals(i.getPurchaserId(), first.getPurchaserId())) {
                i.setPurchaserId(first.getPurchaserId());
                soItemMapper.updateById(i);
            }
        }
    }

    // ---------------------------------------------------------------- 选定采购渠道

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void source(SourceRequest req) {
        Counterparty cp = Counterparty.of(req.getSupplierId(), req.getChannel(), req.getShopName());
        Long me = currentUser.resolve();
        List<PurchaseRequirementDO> rows = lockVisible(req.getIds());
        Map<Long, RequirementQty.Qty> q = qty.byRequirement(req.getIds());
        List<PurchaseRequirementDO> open = rows.stream()
                .filter(r -> r.getStatus() == PurchaseConstants.REQ_ACTIVE
                        && q.getOrDefault(r.getId(), RequirementQty.Qty.ZERO).ordered() < r.getQuantity())
                .toList();
        if (open.isEmpty()) {
            throw new BizException("选中的型号都已下单或已关闭");
        }
        String title = cp.isShop() ? cp.shopTitle() : supplierNames(List.of(cp.supplierId())).get(cp.supplierId());
        lifecycle.changeSource(open, cp, me, "选定渠道「" + title + "」");
        syncOrderPurchasers(open);
        logService.recordOperateLog(PurchaseConstants.MENU_REQUIREMENT, "选定采购渠道", null,
                Map.of("source", String.valueOf(title), "items", open.stream().map(PurchaseRequirementDO::getModel).toList()));
    }

    // ---------------------------------------------------------------- 需求池生成采购订单

    @Override
    public GeneratePreviewVO preview(List<Long> ids) {
        List<PurchaseRequirementDO> rows = visibleAvailable(ids, false);
        Map<Long, RequirementQty.Qty> q = qty.byRequirement(ids);
        Map<Long, String> suppliers = supplierNames(rows.stream().map(PurchaseRequirementDO::getSuggestedSupplierId).toList());
        Map<Long, String> soNos = new HashMap<>();
        soMapper.selectBatchIds(rows.stream().map(PurchaseRequirementDO::getSoId).distinct().toList())
                .forEach(o -> soNos.put(o.getId(), o.getSoNo()));
        Map<Long, String> users = lookups.userNames(rows.stream().map(PurchaseRequirementDO::getPurchaserId).toList());
        Map<Long, Integer> stock = drafts.stockTypes(rows);
        Map<String, GeneratePreviewVO.Group> groups = new LinkedHashMap<>();
        for (PurchaseRequirementDO r : rows) {
            String key;
            if (r.getSuggestedSupplierId() != null) {
                key = "supplier:" + r.getSuggestedSupplierId();
            } else if (StringUtils.hasText(r.getSuggestedShopName())) {
                key = "shop:" + r.getSuggestedChannel() + ":" + r.getSuggestedShopName();
            } else {
                key = "none";
            }
            int stockType = stock.get(r.getId());
            GeneratePreviewVO.Group g = groups.computeIfAbsent(key + ":" + stockType, k -> {
                GeneratePreviewVO.Group x = new GeneratePreviewVO.Group();
                x.setKey(k);
                x.setStockType(stockType);
                x.setLines(new ArrayList<>());
                x.setMatchedByName(false);
                if (r.getSuggestedSupplierId() != null) {
                    x.setSupplierId(r.getSuggestedSupplierId());
                    x.setSupplierName(suppliers.get(r.getSuggestedSupplierId()));
                    x.setTitle(x.getSupplierName());
                } else if (StringUtils.hasText(r.getSuggestedShopName())) {
                    x.setChannel(r.getSuggestedChannel());
                    x.setShopName(r.getSuggestedShopName());
                    String channel = PurchaseConstants.CHANNEL_NAMES.get(r.getSuggestedChannel());
                    x.setTitle((channel == null ? "" : channel + " · ") + r.getSuggestedShopName());
                    SupplierDO same = activeByName(r.getSuggestedShopName());
                    if (same != null) {
                        x.setSupplierId(same.getId());
                        x.setSupplierName(same.getName());
                        x.setMatchedByName(true);
                    }
                } else {
                    x.setTitle("没有建议供应商");
                }
                return x;
            });
            GeneratePreviewVO.Line line = new GeneratePreviewVO.Line();
            line.setRequirementId(r.getId());
            line.setModel(r.getModel());
            line.setBrand(r.getBrand());
            line.setSoNo(soNos.get(r.getSoId()));
            RequirementQty.Qty lq = q.getOrDefault(r.getId(), RequirementQty.Qty.ZERO);
            line.setAvailableQty(r.getQuantity() - lq.ordered());
            line.setDraftQty(lq.draft());
            line.setPurchaserName(users.get(r.getPurchaserId()));
            g.getLines().add(line);
        }
        GeneratePreviewVO vo = new GeneratePreviewVO();
        vo.setGroups(new ArrayList<>(groups.values()));
        return vo;
    }

    private SupplierDO activeByName(String name) {
        return supplierMapper.selectOne(new LambdaQueryWrapper<SupplierDO>()
                .eq(SupplierDO::getTenantId, PiStore.tenantId())
                .eq(SupplierDO::getName, name.trim())
                .eq(SupplierDO::getStatus, 1)
                .isNull(SupplierDO::getDeletedAt)
                .last("LIMIT 1"));
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public List<Long> generate(GeneratePurchaseRequest req) {
        List<Long> all = req.getGroups().stream().flatMap(g -> g.getRequirementIds().stream()).toList();
        if (new HashSet<>(all).size() != all.size()) {
            throw new BizException("同一条需求不能放进两组");
        }
        Long me = currentUser.resolve();
        if (me == null) {
            throw new BizException("请先登录");
        }
        List<PurchaseRequirementDO> rows = visibleAvailable(all, true);
        Map<Long, PurchaseRequirementDO> byId = rows.stream().collect(Collectors.toMap(PurchaseRequirementDO::getId, r -> r));
        Map<Long, RequirementQty.Qty> q = qty.byRequirement(all);
        List<PurchaseDrafts.Placement> list = new ArrayList<>(all.size());
        Set<Long> touched = new LinkedHashSet<>();
        for (GeneratePurchaseRequest.Group g : req.getGroups()) {
            Counterparty cp = Counterparty.of(g.getSupplierId(), g.getChannel(), g.getShopName());
            if (!cp.isShop()) {
                drafts.requireSupplier(cp.supplierId());
            }
            for (Long id : g.getRequirementIds()) {
                PurchaseRequirementDO r = byId.get(id);
                if (r.getPurchaserId() == null) {
                    r.setPurchaserId(me);
                    requirementMapper.updateById(r);
                }
                // 已在草稿里的数量挪到这一组（保留已填单价）；本来就在同一采购员、同一采购对象草稿里的不动
                for (PurchaseOrderItemDO i : lifecycle.draftItems(id)) {
                    PurchaseOrderDO po = orderMapper.selectById(i.getPoId());
                    if (Counterparty.of(po).key().equals(cp.key()) && Objects.equals(po.getPurchaserId(), me)) {
                        continue;
                    }
                    i.setDeletedAt(LocalDateTime.now());
                    itemMapper.updateById(i);
                    touched.add(i.getPoId());
                    list.add(new PurchaseDrafts.Placement(r, me, cp, i.getQuantity(), i.getUnitPrice()));
                }
                list.add(new PurchaseDrafts.Placement(r, me, cp,
                        RequirementQty.available(r, q.getOrDefault(id, RequirementQty.Qty.ZERO))));
            }
        }
        syncOrderPurchasers(rows);
        drafts.settle(touched, me);
        List<PurchaseOrderDO> pos = drafts.place(list, null, "由需求池生成", me);
        logService.recordOperateLog(PurchaseConstants.MENU_REQUIREMENT, "生成采购订单", null,
                Map.of("requirements", all.size(), "drafts", pos.size()));
        return pos.stream().map(PurchaseOrderDO::getId).distinct().toList();
    }

    // ---------------------------------------------------------------- 通用

    private LambdaQueryWrapper<PurchaseRequirementDO> scoped() {
        LambdaQueryWrapper<PurchaseRequirementDO> w = new LambdaQueryWrapper<PurchaseRequirementDO>()
                .eq(PurchaseRequirementDO::getTenantId, PiStore.tenantId())
                .isNull(PurchaseRequirementDO::getDeletedAt);
        DataScope scope = dataScopeResolver.current();
        if (!scope.isAll() && canAssign()) {
            // 有指派权限的人（如供应链主管）还要看到没有采购员的需求，才能统一分配
            if (scope.ownerIds().isEmpty()) {
                w.isNull(PurchaseRequirementDO::getPurchaserId);
            } else {
                w.and(x -> x.in(PurchaseRequirementDO::getPurchaserId, scope.ownerIds())
                        .or().isNull(PurchaseRequirementDO::getPurchaserId));
            }
        } else {
            scope.apply(w, PurchaseRequirementDO::getPurchaserId);
        }
        return w;
    }

    private boolean canAssign() {
        return perm.has(PERM_ASSIGN);
    }

    /** 当前用户数据范围内的需求（加锁，按传入顺序）；没有采购员的只有数据权限为全部或有指派权限时可见 */
    private List<PurchaseRequirementDO> lockVisible(List<Long> ids) {
        List<Long> keys = ids.stream().filter(Objects::nonNull).distinct().toList();
        if (keys.isEmpty()) {
            throw new BizException("请选择需求");
        }
        requirementMapper.lockByIds(keys);
        Map<Long, PurchaseRequirementDO> found = requirementMapper.selectList(scoped().in(PurchaseRequirementDO::getId, keys))
                .stream().collect(Collectors.toMap(PurchaseRequirementDO::getId, r -> r));
        if (found.size() != keys.size()) {
            throw new BizException("需求不存在");
        }
        return keys.stream().map(found::get).toList();
    }

    /** 可见、有效且还没全部下单的需求（草稿中的数量可以重新分组） */
    private List<PurchaseRequirementDO> visibleAvailable(List<Long> ids, boolean lock) {
        List<PurchaseRequirementDO> rows = lock ? lockVisible(ids) : requirementMapper.selectList(scoped().in(PurchaseRequirementDO::getId,
                ids.isEmpty() ? List.of(0L) : ids));
        if (rows.size() != new HashSet<>(ids).size()) {
            throw new BizException("需求不存在");
        }
        Map<Long, RequirementQty.Qty> q = qty.byRequirement(ids);
        for (PurchaseRequirementDO r : rows) {
            // 已在草稿里的数量也可以生成（挪到新的分组），只有全部下单的不行
            if (r.getStatus() != PurchaseConstants.REQ_ACTIVE
                    || q.getOrDefault(r.getId(), RequirementQty.Qty.ZERO).ordered() >= r.getQuantity()) {
                throw new BizException(r.getModel() + " 已经全部下单，不能再生成");
            }
        }
        return rows;
    }

    private void requireUser(Long id) {
        if (lookups.userNames(List.of(id)).isEmpty()) {
            throw new BizException("采购员不存在");
        }
    }
}
