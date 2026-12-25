package com.zhul.erp.modules.finance.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.finance.constants.FinanceConstants;
import com.zhul.erp.modules.finance.dto.FxCutoverVO;
import com.zhul.erp.modules.finance.dto.OrderCostVO;
import com.zhul.erp.modules.finance.entity.FxCutoverItemDO;
import com.zhul.erp.modules.finance.entity.FxDifferenceDO;
import com.zhul.erp.modules.finance.entity.FxDifferenceItemDO;
import com.zhul.erp.modules.finance.entity.FxSettlementAllocationDO;
import com.zhul.erp.modules.finance.entity.FxSettlementDO;
import com.zhul.erp.modules.finance.repository.FxCutoverItemMapper;
import com.zhul.erp.modules.finance.repository.FxDifferenceItemMapper;
import com.zhul.erp.modules.finance.repository.FxDifferenceMapper;
import com.zhul.erp.modules.finance.repository.FxSettlementAllocationMapper;
import com.zhul.erp.modules.finance.repository.FxSettlementMapper;
import com.zhul.erp.modules.finance.support.FxDifferenceCalc;
import com.zhul.erp.modules.inventory.constants.InvConstants;
import com.zhul.erp.modules.inventory.entity.InvPeriodDO;
import com.zhul.erp.modules.inventory.repository.InvPeriodMapper;
import com.zhul.erp.modules.inventory.service.InventoryPeriods;
import com.zhul.erp.modules.sales.constants.SalesConstants;
import com.zhul.erp.modules.sales.entity.PaymentReceiptDO;
import com.zhul.erp.modules.sales.entity.ProformaInvoiceDO;
import com.zhul.erp.modules.sales.entity.SalesOrderDO;
import com.zhul.erp.modules.sales.repository.PaymentReceiptMapper;
import com.zhul.erp.modules.sales.repository.ProformaInvoiceMapper;
import com.zhul.erp.modules.sales.repository.SalesOrderMapper;
import com.zhul.erp.modules.sales.support.ReceiptMoney;
import com.zhul.erp.modules.system.constants.DocumentType;
import com.zhul.erp.modules.system.service.DocumentNumberService;
import com.zhul.erp.modules.system.service.LogService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.stream.Collectors;

/**
 * 汇兑差异启用切换与改用下单汇率的切换（spec finance/fx-difference「启用时的切换」「改用下单汇率的切换」，openspec fx-order-rate）：
 * 平台账号按公司执行，先预览影响清单，再执行；可以重复执行，也可以恢复。只影响还没结账的月份。
 * <ul>
 *   <li>在已结账月份结过汇的收款单：标为旧口径，金额不变；</li>
 *   <li>其余汇率不等于下单汇率的外币收款单：改为所属 PI 或手动订单的汇率快照，人民币按它重算（HALF_UP 2 位），未认领的恢复为记账汇率；</li>
 *   <li>结汇日期在未结账月份、还没有差异单的有效结汇单：补生成待确认的差异单；</li>
 *   <li>已有的待确认差异单：在原单上重算；已确认或在已结账月份的，拒绝执行。</li>
 * </ul>
 * 事务边界：一家公司一个事务。预览与执行走同一段代码，预览在事务末尾回滚，两边的数字一定相同。
 */
@Service
public class FxCutoverService {

    private static final int RESTORED = 1;
    private static final int LEGACY = 2;
    private static final int DIFFERENCE = 3;
    private static final int RECALCULATED = 4;
    /** 改用下单汇率的批次；批次 1（记账汇率启用切换）不能再恢复，否则两种口径混在一起 */
    private static final int BATCH = 2;

    private final PaymentReceiptMapper receiptMapper;
    private final FxSettlementMapper settlementMapper;
    private final FxSettlementAllocationMapper allocationMapper;
    private final FxDifferenceMapper differenceMapper;
    private final FxDifferenceItemMapper differenceItemMapper;
    private final FxCutoverItemMapper itemMapper;
    private final InvPeriodMapper periodMapper;
    private final SalesOrderMapper orderMapper;
    private final ProformaInvoiceMapper piMapper;
    private final OrderCostService orderCost;
    private final FxDifferenceService differences;
    private final InventoryPeriods periods;
    private final DocumentNumberService numbers;
    private final LogService logService;
    private final TransactionTemplate tx;

    public FxCutoverService(PaymentReceiptMapper receiptMapper,
                            FxSettlementMapper settlementMapper,
                            FxSettlementAllocationMapper allocationMapper,
                            FxDifferenceMapper differenceMapper,
                            FxDifferenceItemMapper differenceItemMapper,
                            FxCutoverItemMapper itemMapper,
                            InvPeriodMapper periodMapper,
                            SalesOrderMapper orderMapper,
                            ProformaInvoiceMapper piMapper,
                            OrderCostService orderCost,
                            FxDifferenceService differences,
                            InventoryPeriods periods,
                            DocumentNumberService numbers,
                            LogService logService,
                            PlatformTransactionManager txManager) {
        this.receiptMapper = receiptMapper;
        this.settlementMapper = settlementMapper;
        this.allocationMapper = allocationMapper;
        this.differenceMapper = differenceMapper;
        this.differenceItemMapper = differenceItemMapper;
        this.itemMapper = itemMapper;
        this.periodMapper = periodMapper;
        this.orderMapper = orderMapper;
        this.piMapper = piMapper;
        this.orderCost = orderCost;
        this.differences = differences;
        this.periods = periods;
        this.numbers = numbers;
        this.logService = logService;
        // 嵌套事务：预览在末尾回滚到起点，不影响外层事务
        this.tx = new TransactionTemplate(txManager);
        this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_NESTED);
    }

    public FxCutoverVO preview(int tenantId) {
        return run(tenantId, true);
    }

    public FxCutoverVO execute(int tenantId) {
        return run(tenantId, false);
    }

    private FxCutoverVO run(int tenantId, boolean preview) {
        FxCutoverVO[] out = new FxCutoverVO[1];
        TenantContext.runAs(tenantId, () -> out[0] = tx.execute(status -> {
            if (preview) {
                status.setRollbackOnly();
            }
            return cutover(tenantId, preview);
        }));
        return out[0];
    }

    private FxCutoverVO cutover(int tenant, boolean preview) {
        Set<String> closed = periodMapper.selectList(new LambdaQueryWrapper<InvPeriodDO>()
                        .eq(InvPeriodDO::getTenantId, tenant)
                        .eq(InvPeriodDO::getStatus, InvConstants.PERIOD_CLOSED)
                        .isNull(InvPeriodDO::getDeletedAt))
                .stream().map(InvPeriodDO::getPeriodMonth).collect(Collectors.toSet());
        // 先锁结汇单再锁收款单，与作废结汇单的顺序一致；加锁读到的是最新数据，等锁期间被作废的不会再算进来
        List<FxSettlementDO> settlements = settlementMapper.selectList(new LambdaQueryWrapper<FxSettlementDO>()
                .eq(FxSettlementDO::getTenantId, tenant)
                .eq(FxSettlementDO::getStatus, FinanceConstants.FX_VALID)
                .eq(FxSettlementDO::getMigrated, 0)
                .isNull(FxSettlementDO::getDeletedAt)
                .orderByAsc(FxSettlementDO::getId)
                .last("FOR UPDATE"));
        // 有效外币收款单（人民币收款、余额抵扣不参与结汇，结汇状态为不适用），只留汇率要改的
        List<PaymentReceiptDO> all = receiptMapper.selectList(new LambdaQueryWrapper<PaymentReceiptDO>()
                .eq(PaymentReceiptDO::getTenantId, tenant)
                .eq(PaymentReceiptDO::getKind, SalesConstants.KIND_RECEIPT)
                .eq(PaymentReceiptDO::getStatus, SalesConstants.RECORD_VALID)
                .ne(PaymentReceiptDO::getCurrencyCode, "CNY")
                .ne(PaymentReceiptDO::getSettleStatus, SalesConstants.SETTLE_NA)
                .eq(PaymentReceiptDO::getFxLegacy, 0)
                .eq(PaymentReceiptDO::getMigrated, 0)
                .isNotNull(PaymentReceiptDO::getBookRate)
                .isNull(PaymentReceiptDO::getDeletedAt)
                .orderByAsc(PaymentReceiptDO::getId)
                .last("FOR UPDATE"));
        Map<Long, BigDecimal> target = orderRates(tenant, all);
        List<PaymentReceiptDO> touched = all.stream().filter(r -> r.getExchangeRate().compareTo(r.getBookRate()) != 0
                || r.getBookRate().compareTo(target.get(r.getId())) != 0).toList();
        Map<Long, List<FxSettlementAllocationDO>> allocs = settlements.isEmpty() ? Map.of()
                : allocationMapper.selectList(new LambdaQueryWrapper<FxSettlementAllocationDO>()
                        .eq(FxSettlementAllocationDO::getTenantId, tenant)
                        .in(FxSettlementAllocationDO::getSettlementId, settlements.stream().map(FxSettlementDO::getId).toList())
                        .isNull(FxSettlementAllocationDO::getDeletedAt)
                        .orderByAsc(FxSettlementAllocationDO::getSortOrder)
                        .last("FOR UPDATE"))
                .stream().collect(Collectors.groupingBy(FxSettlementAllocationDO::getSettlementId));
        Set<Long> closedReceipts = new HashSet<>();
        settlements.stream().filter(s -> closed.contains(InventoryPeriods.month(s.getSettleDate())))
                .forEach(s -> allocs.getOrDefault(s.getId(), List.of()).forEach(a -> closedReceipts.add(a.getReceiptId())));

        // 已结账月份结过汇的，汇兑损益不能再补，改收入会让利润对不上，所以金额不变
        Set<Long> toLegacy = touched.stream().map(PaymentReceiptDO::getId).filter(closedReceipts::contains).collect(Collectors.toSet());
        requireNoEarlyDifference(tenant, toLegacy);
        // 要补差异单的结汇单：未结账月份、还没有差异单
        List<FxSettlementDO> missing = settlements.stream().filter(s -> !closed.contains(InventoryPeriods.month(s.getSettleDate()))
                && !allocs.getOrDefault(s.getId(), List.of()).isEmpty() && !hasDifference(tenant, s.getId())).toList();
        List<FxDifferenceDO> pending = pendingOf(tenant, touched.stream().map(PaymentReceiptDO::getId)
                .filter(id -> !toLegacy.contains(id)).collect(Collectors.toSet()), closed);
        // 可能变化的订单：改了汇率的收款，和手续费转到差异单的收款
        Map<Long, PaymentReceiptDO> affected = touched.stream().filter(r -> !toLegacy.contains(r.getId()))
                .collect(Collectors.toMap(PaymentReceiptDO::getId, Function.identity()));
        List<Long> others = missing.stream().flatMap(s -> allocs.get(s.getId()).stream()).map(FxSettlementAllocationDO::getReceiptId)
                .filter(id -> !affected.containsKey(id)).distinct().toList();
        if (!others.isEmpty()) {
            receiptMapper.selectBatchIds(others).forEach(r -> affected.put(r.getId(), r));
        }
        List<SalesOrderDO> orders = ordersOf(tenant, affected.values());
        Map<Long, Money> before = money(orders);

        FxCutoverVO vo = new FxCutoverVO();
        vo.setTenantId(tenant);
        vo.setPreview(preview);
        vo.setClosedMonths(closed.stream().sorted().toList());
        vo.setLegacy(new ArrayList<>());
        vo.setRestored(new ArrayList<>());
        for (PaymentReceiptDO r : touched) {
            FxCutoverVO.Receipt x = receipt(r, closed);
            record(tenant, toLegacy.contains(r.getId()) ? LEGACY : RESTORED, r.getId(), r);
            if (toLegacy.contains(r.getId())) {
                r.setFxLegacy(1);
                vo.getLegacy().add(x);
            } else {
                ReceiptMoney.book(r, target.get(r.getId()));
                r.setRateSource(SalesConstants.RATE_BOOK);
                vo.getRestored().add(x);
            }
            receiptMapper.updateById(r);
            x.setNewRate(r.getExchangeRate());
            x.setNewNetCny(r.getNetAmountCny());
        }

        vo.setDifferences(new ArrayList<>());
        for (FxSettlementDO s : missing) {
            FxDifferenceCalc.Result r = calc(s, allocs.get(s.getId()));
            if (r.none()) {
                continue;
            }
            // 取号在独立事务里，预览不取，免得浪费流水号
            FxDifferenceDO d = differences.create(s, r, preview ? "PREVIEW" + s.getId() : numbers.next(DocumentType.HD));
            record(tenant, DIFFERENCE, d.getId(), null);
            FxCutoverVO.Difference x = difference(d);
            x.setDifferenceNo(preview ? null : d.getDifferenceNo());
            vo.getDifferences().add(x);
        }
        vo.setRecalculated(new ArrayList<>());
        Map<Long, FxSettlementDO> byId = settlements.stream().collect(Collectors.toMap(FxSettlementDO::getId, Function.identity()));
        for (FxDifferenceDO d : pending) {
            BigDecimal oldGain = d.getGainCny();
            BigDecimal oldDeviation = d.getDeviation();
            differences.recalc(d, calc(byId.get(d.getSettlementId()), allocs.get(d.getSettlementId())), "收款单改用下单汇率");
            record(tenant, RECALCULATED, d.getId(), null);
            FxCutoverVO.Difference x = difference(d);
            x.setOldGainCny(oldGain);
            x.setOldDeviation(oldDeviation);
            vo.getRecalculated().add(x);
        }

        Map<Long, Money> after = money(orders);
        vo.setOrders(orders.stream().filter(o -> before.get(o.getId()).differs(after.get(o.getId()))).map(o -> {
            FxCutoverVO.Order x = new FxCutoverVO.Order();
            x.setId(o.getId());
            x.setSoNo(o.getSoNo());
            x.setOldRevenue(before.get(o.getId()).revenue());
            x.setNewRevenue(after.get(o.getId()).revenue());
            x.setChange(x.getNewRevenue().subtract(x.getOldRevenue()));
            x.setOldProfit(before.get(o.getId()).profit());
            x.setNewProfit(after.get(o.getId()).profit());
            return x;
        }).toList());
        vo.setRevenueChange(vo.getOrders().stream().map(FxCutoverVO.Order::getChange).reduce(BigDecimal.ZERO.setScale(2), BigDecimal::add));
        vo.setProfitChange(vo.getOrders().stream().map(x -> x.getNewProfit().subtract(x.getOldProfit()))
                .reduce(BigDecimal.ZERO.setScale(2), BigDecimal::add));
        vo.setGainTotal(vo.getDifferences().stream().map(FxCutoverVO.Difference::getGainCny)
                .reduce(BigDecimal.ZERO.setScale(2), BigDecimal::add));
        vo.setGainChange(vo.getRecalculated().stream().map(x -> x.getGainCny().subtract(x.getOldGainCny()))
                .reduce(vo.getGainTotal(), BigDecimal::add));
        if (!preview) {
            logService.recordOperateLog("汇兑差异", "改用下单汇率", null, Map.of("tenantId", tenant, "restored", vo.getRestored().size(),
                    "legacy", vo.getLegacy().size(), "differences", vo.getDifferences().size(),
                    "recalculated", vo.getRecalculated().size()));
        }
        return vo;
    }

    /**
     * 恢复到切换前：收款单写回原值、取消旧口径标记，补生成的差异单（连同已生成的汇兑损益）作废。
     * 差异单所在月份已结账的不能恢复；切换后又登记了结汇单的收款也不能恢复，否则收入按旧汇率、差异按记账汇率，
     * 同一差额算两次，须先作废那些结汇单。返回恢复的条数。
     */
    public int revert(int tenantId) {
        int[] out = new int[1];
        TenantContext.runAs(tenantId, () -> out[0] = Objects.requireNonNull(tx.execute(status -> {
            List<FxCutoverItemDO> items = itemMapper.selectList(new LambdaQueryWrapper<FxCutoverItemDO>()
                    .eq(FxCutoverItemDO::getTenantId, tenantId)
                    .eq(FxCutoverItemDO::getBatch, BATCH)
                    .isNull(FxCutoverItemDO::getRevertedAt)
                    .isNull(FxCutoverItemDO::getDeletedAt)
                    // 倒序恢复：同一笔收款切换过两次时，最后写回的是最早的原值
                    .orderByDesc(FxCutoverItemDO::getId)
                    .last("FOR UPDATE"));
            if (items.isEmpty() && itemMapper.selectCount(new LambdaQueryWrapper<FxCutoverItemDO>()
                    .eq(FxCutoverItemDO::getTenantId, tenantId)
                    .lt(FxCutoverItemDO::getBatch, BATCH)
                    .isNull(FxCutoverItemDO::getRevertedAt)
                    .isNull(FxCutoverItemDO::getDeletedAt)) > 0) {
                throw new BizException("上一次启用切换已不能恢复：之后的收款都按下单汇率记账，恢复会混用两种口径");
            }
            requireNoLaterDifference(tenantId, items);
            List<FxDifferenceDO> recalculated = lockPending(tenantId, items);
            List<Long> receiptIds = items.stream().filter(i -> !isDifference(i)).map(FxCutoverItemDO::getRefId).toList();
            Map<Long, PaymentReceiptDO> receipts = receiptIds.isEmpty() ? Map.of()
                    : receiptMapper.selectList(new LambdaQueryWrapper<PaymentReceiptDO>()
                            .eq(PaymentReceiptDO::getTenantId, tenantId)
                            .in(PaymentReceiptDO::getId, receiptIds)
                            .orderByAsc(PaymentReceiptDO::getId)
                            .last("FOR UPDATE"))
                    .stream().collect(Collectors.toMap(PaymentReceiptDO::getId, Function.identity()));
            for (FxCutoverItemDO i : items) {
                if (i.getKind() == DIFFERENCE) {
                    FxDifferenceDO d = differenceMapper.selectById(i.getRefId());
                    if (d.getStatus() != FinanceConstants.DIFF_VOID) {
                        periods.requireMoneyOpen(d.getDifferenceDate(), "作废");
                        differences.voidBySettlement(d.getSettlementId(), "恢复下单汇率切换");
                    }
                } else if (i.getKind() != RECALCULATED) {
                    PaymentReceiptDO r = receipts.get(i.getRefId());
                    r.setFxLegacy(0);
                    r.setExchangeRate(i.getOldExchangeRate());
                    r.setBookRate(i.getOldBookRate());
                    r.setAmountCny(i.getOldAmountCny());
                    r.setNetAmountCny(i.getOldNetAmountCny());
                    r.setRateSource(i.getOldRateSource());
                    receiptMapper.updateById(r);
                }
                i.setRevertedAt(LocalDateTime.now());
                itemMapper.updateById(i);
            }
            // 收款单写回原汇率后重算，就是切换前的数值
            for (FxDifferenceDO d : recalculated) {
                differences.recalc(d, calc(settlementMapper.selectById(d.getSettlementId()),
                        allocationMapper.selectList(new LambdaQueryWrapper<FxSettlementAllocationDO>()
                                .eq(FxSettlementAllocationDO::getTenantId, tenantId)
                                .eq(FxSettlementAllocationDO::getSettlementId, d.getSettlementId())
                                .isNull(FxSettlementAllocationDO::getDeletedAt)
                                .orderByAsc(FxSettlementAllocationDO::getSortOrder))), "恢复切换");
            }
            logService.recordOperateLog("汇兑差异", "恢复下单汇率切换", Map.of("tenantId", tenantId, "items", items.size()), null);
            return items.size();
        })));
        return out[0];
    }

    private void record(int tenant, int kind, Long refId, PaymentReceiptDO r) {
        FxCutoverItemDO i = new FxCutoverItemDO();
        i.setTenantId(tenant);
        i.setBatch(BATCH);
        i.setKind(kind);
        i.setRefId(refId);
        if (r != null) {
            i.setOldExchangeRate(r.getExchangeRate());
            i.setOldBookRate(r.getBookRate());
            i.setOldAmountCny(r.getAmountCny());
            i.setOldNetAmountCny(r.getNetAmountCny());
            i.setOldRateSource(r.getRateSource());
        }
        itemMapper.insert(i);
    }

    /** 收款单 → 下单汇率：PI 或手动订单的汇率快照；未认领的没有，用原来的记账汇率 */
    private Map<Long, BigDecimal> orderRates(int tenant, List<PaymentReceiptDO> receipts) {
        List<Long> piIds = receipts.stream().map(PaymentReceiptDO::getPiId).filter(Objects::nonNull).distinct().toList();
        List<Long> soIds = receipts.stream().map(PaymentReceiptDO::getSoId).filter(Objects::nonNull).distinct().toList();
        Map<Long, BigDecimal> pis = piIds.isEmpty() ? Map.of() : piMapper.selectList(new LambdaQueryWrapper<ProformaInvoiceDO>()
                        .select(ProformaInvoiceDO::getId, ProformaInvoiceDO::getExchangeRate)
                        .eq(ProformaInvoiceDO::getTenantId, tenant)
                        .in(ProformaInvoiceDO::getId, piIds))
                .stream().collect(Collectors.toMap(ProformaInvoiceDO::getId, ProformaInvoiceDO::getExchangeRate));
        Map<Long, BigDecimal> orders = soIds.isEmpty() ? Map.of() : orderMapper.selectList(new LambdaQueryWrapper<SalesOrderDO>()
                        .select(SalesOrderDO::getId, SalesOrderDO::getExchangeRate)
                        .eq(SalesOrderDO::getTenantId, tenant)
                        .in(SalesOrderDO::getId, soIds))
                .stream().collect(Collectors.toMap(SalesOrderDO::getId, SalesOrderDO::getExchangeRate));
        return receipts.stream().collect(Collectors.toMap(PaymentReceiptDO::getId, r -> r.getPiId() != null ? pis.get(r.getPiId())
                : r.getSoId() != null ? orders.get(r.getSoId()) : r.getBookRate()));
    }

    private FxDifferenceCalc.Result calc(FxSettlementDO s, List<FxSettlementAllocationDO> allocs) {
        return FxDifferenceService.calc(s.getExchangeRate(), allocs,
                receiptMapper.selectBatchIds(allocs.stream().map(FxSettlementAllocationDO::getReceiptId).distinct().toList())
                        .stream().collect(Collectors.toMap(PaymentReceiptDO::getId, Function.identity())));
    }

    private static FxCutoverVO.Difference difference(FxDifferenceDO d) {
        FxCutoverVO.Difference x = new FxCutoverVO.Difference();
        x.setDifferenceNo(d.getDifferenceNo());
        x.setSettleNo(d.getSettleNo());
        x.setSettleDate(d.getDifferenceDate());
        x.setBookCny(d.getBookCny());
        x.setActualCny(d.getActualCny());
        x.setGainCny(d.getGainCny());
        x.setFeeCny(d.getFeeCny());
        x.setDeviation(d.getDeviation());
        x.setOverLimit(Objects.equals(d.getOverLimit(), 1));
        return x;
    }

    /** 要在原单上重算的差异单；已确认或差异日期在已结账月份的不能改，列出单号并拒绝 */
    private List<FxDifferenceDO> pendingOf(int tenant, Set<Long> receipts, Set<String> closed) {
        List<Long> ids = differencesOf(tenant, receipts, Set.of()).stream().map(FxDifferenceDO::getId).toList();
        List<FxDifferenceDO> list = lockDifferences(tenant, ids);
        String confirmed = differenceNos(list, d -> d.getStatus() != FinanceConstants.DIFF_PENDING);
        if (!confirmed.isEmpty()) {
            throw new BizException("汇兑差异单 " + confirmed + " 已确认，请先作废对应的结汇单，切换后再登记");
        }
        String locked = differenceNos(list, d -> closed.contains(InventoryPeriods.month(d.getDifferenceDate())));
        if (!locked.isEmpty()) {
            throw new BizException("汇兑差异单 " + locked + " 在已结账月份，不能重算");
        }
        return list;
    }

    /** 恢复时要重算的差异单：还有效的必须仍是待确认；切换时补生成的会作废，不重算 */
    private List<FxDifferenceDO> lockPending(int tenant, List<FxCutoverItemDO> items) {
        Set<Long> created = items.stream().filter(i -> i.getKind() == DIFFERENCE).map(FxCutoverItemDO::getRefId).collect(Collectors.toSet());
        List<FxDifferenceDO> list = lockDifferences(tenant, items.stream().filter(i -> i.getKind() == RECALCULATED)
                .map(FxCutoverItemDO::getRefId).filter(id -> !created.contains(id)).toList()).stream().filter(d -> d.getStatus() != FinanceConstants.DIFF_VOID).toList();
        String confirmed = differenceNos(list, d -> d.getStatus() == FinanceConstants.DIFF_CONFIRMED);
        if (!confirmed.isEmpty()) {
            throw new BizException("汇兑差异单 " + confirmed + " 已确认，请先作废对应的结汇单再恢复");
        }
        return list;
    }

    private List<FxDifferenceDO> lockDifferences(int tenant, List<Long> ids) {
        return ids.isEmpty() ? List.of() : differenceMapper.selectList(new LambdaQueryWrapper<FxDifferenceDO>()
                .eq(FxDifferenceDO::getTenantId, tenant)
                .in(FxDifferenceDO::getId, ids)
                .isNull(FxDifferenceDO::getDeletedAt)
                .orderByAsc(FxDifferenceDO::getId)
                .last("FOR UPDATE"));
    }

    private static String differenceNos(List<FxDifferenceDO> list, Predicate<FxDifferenceDO> when) {
        return list.stream().filter(when).map(FxDifferenceDO::getDifferenceNo).collect(Collectors.joining("、"));
    }

    private static boolean isDifference(FxCutoverItemDO i) {
        return i.getKind() == DIFFERENCE || i.getKind() == RECALCULATED;
    }

    private static FxCutoverVO.Receipt receipt(PaymentReceiptDO r, Set<String> closed) {
        FxCutoverVO.Receipt x = new FxCutoverVO.Receipt();
        x.setId(r.getId());
        x.setReceiptNo(r.getReceiptNo());
        x.setReceiptDate(r.getReceiptDate());
        x.setCurrencyCode(r.getCurrencyCode());
        x.setNetAmount(r.getNetAmount());
        x.setOldRate(r.getExchangeRate());
        x.setOldNetCny(r.getNetAmountCny());
        x.setInClosedMonth(closed.contains(InventoryPeriods.month(r.getReceiptDate())));
        x.setUnsettled(r.getNetAmount().subtract(r.getSettledAmount()));
        return x;
    }

    /** 部署后、切换前登记的结汇单，分到的收款要标为旧口径：它的差异按记账汇率算过，与订单收入重复，须作废后在切换之后重登 */
    private void requireNoEarlyDifference(int tenant, Set<Long> legacyReceipts) {
        List<FxDifferenceDO> early = differencesOf(tenant, legacyReceipts, Set.of());
        if (!early.isEmpty()) {
            throw new BizException("结汇单 " + settleNos(early) + " 含已结账月份结过汇的收款，请先作废，切换后再登记");
        }
    }

    private void requireNoLaterDifference(int tenant, List<FxCutoverItemDO> items) {
        Set<Long> receipts = items.stream().filter(i -> !isDifference(i)).map(FxCutoverItemDO::getRefId).collect(Collectors.toSet());
        Set<Long> own = items.stream().filter(FxCutoverService::isDifference).map(FxCutoverItemDO::getRefId).collect(Collectors.toSet());
        List<FxDifferenceDO> later = differencesOf(tenant, receipts, own);
        if (!later.isEmpty()) {
            throw new BizException("结汇单 " + settleNos(later) + " 是切换后登记的，请先作废再恢复");
        }
        // 正好按下单汇率结汇的没有差异单，按登记时间判断
        List<Long> settlementIds = receipts.isEmpty() ? List.of() : allocationMapper.selectList(new LambdaQueryWrapper<FxSettlementAllocationDO>()
                        .eq(FxSettlementAllocationDO::getTenantId, tenant)
                        .in(FxSettlementAllocationDO::getReceiptId, receipts)
                        .isNull(FxSettlementAllocationDO::getDeletedAt))
                .stream().map(FxSettlementAllocationDO::getSettlementId).distinct().toList();
        if (settlementIds.isEmpty()) {
            return;
        }
        LocalDateTime cutoverAt = items.stream().map(FxCutoverItemDO::getCreateTime).min(LocalDateTime::compareTo).orElseThrow();
        String even = settlementMapper.selectList(new LambdaQueryWrapper<FxSettlementDO>()
                        .eq(FxSettlementDO::getTenantId, tenant)
                        .in(FxSettlementDO::getId, settlementIds)
                        .eq(FxSettlementDO::getStatus, FinanceConstants.FX_VALID)
                        .gt(FxSettlementDO::getCreateTime, cutoverAt)
                        .isNull(FxSettlementDO::getDeletedAt))
                .stream().filter(s -> !hasDifference(tenant, s.getId())).map(FxSettlementDO::getSettleNo).collect(Collectors.joining("、"));
        if (!even.isEmpty()) {
            throw new BizException("结汇单 " + even + " 是切换后登记的，请先作废再恢复");
        }
    }

    private static String settleNos(List<FxDifferenceDO> list) {
        return list.stream().map(FxDifferenceDO::getSettleNo).collect(Collectors.joining("、"));
    }

    /** 分到这些收款、有效的差异单，不含 exclude */
    private List<FxDifferenceDO> differencesOf(int tenant, Set<Long> receipts, Set<Long> exclude) {
        List<Long> ids = receipts.isEmpty() ? List.of() : differenceItemMapper.selectList(new LambdaQueryWrapper<FxDifferenceItemDO>()
                        .select(FxDifferenceItemDO::getDifferenceId)
                        .eq(FxDifferenceItemDO::getTenantId, tenant)
                        .in(FxDifferenceItemDO::getReceiptId, receipts)
                        .isNull(FxDifferenceItemDO::getDeletedAt))
                .stream().map(FxDifferenceItemDO::getDifferenceId).filter(id -> !exclude.contains(id)).distinct().toList();
        return ids.isEmpty() ? List.of() : differenceMapper.selectList(new LambdaQueryWrapper<FxDifferenceDO>()
                .eq(FxDifferenceDO::getTenantId, tenant)
                .in(FxDifferenceDO::getId, ids)
                .ne(FxDifferenceDO::getStatus, FinanceConstants.DIFF_VOID)
                .isNull(FxDifferenceDO::getDeletedAt)
                .orderByAsc(FxDifferenceDO::getId));
    }

    private boolean hasDifference(int tenant, Long settlementId) {
        return differenceMapper.selectCount(new LambdaQueryWrapper<FxDifferenceDO>()
                .eq(FxDifferenceDO::getTenantId, tenant)
                .eq(FxDifferenceDO::getSettlementId, settlementId)
                .ne(FxDifferenceDO::getStatus, FinanceConstants.DIFF_VOID)
                .isNull(FxDifferenceDO::getDeletedAt)) > 0;
    }

    private List<SalesOrderDO> ordersOf(int tenant, Collection<PaymentReceiptDO> receipts) {
        List<Long> soIds = receipts.stream().map(PaymentReceiptDO::getSoId).filter(Objects::nonNull).distinct().toList();
        List<Long> piIds = receipts.stream().map(PaymentReceiptDO::getPiId).filter(Objects::nonNull).distinct().toList();
        if (soIds.isEmpty() && piIds.isEmpty()) {
            return List.of();
        }
        return orderMapper.selectList(new LambdaQueryWrapper<SalesOrderDO>()
                .eq(SalesOrderDO::getTenantId, tenant)
                .ne(SalesOrderDO::getStatus, SalesConstants.SO_CANCELLED)
                .isNull(SalesOrderDO::getDeletedAt)
                .and(w -> w.in(!soIds.isEmpty(), SalesOrderDO::getId, soIds)
                        .or(!soIds.isEmpty() && !piIds.isEmpty())
                        .in(!piIds.isEmpty(), SalesOrderDO::getPiId, piIds))
                .orderByAsc(SalesOrderDO::getId));
    }

    private record Money(BigDecimal revenue, BigDecimal profit) {
        boolean differs(Money o) {
            return revenue.compareTo(o.revenue) != 0 || profit.compareTo(o.profit) != 0;
        }
    }

    /** 订单 → 收入与毛利（售后补发订单没有收入，按 0） */
    private Map<Long, Money> money(List<SalesOrderDO> orders) {
        Map<Long, OrderCostVO> costs = orders.isEmpty() ? Map.of() : orderCost.of(orders);
        return orders.stream().collect(Collectors.toMap(SalesOrderDO::getId, o -> {
            OrderCostVO c = costs.get(o.getId());
            BigDecimal zero = BigDecimal.ZERO.setScale(2);
            return c == null ? new Money(zero, zero)
                    : new Money(Objects.requireNonNullElse(c.getRevenue(), zero), Objects.requireNonNullElse(c.getProfit(), zero));
        }));
    }
}
