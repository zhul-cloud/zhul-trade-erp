package com.zhul.erp.modules.finance.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.finance.constants.FinanceConstants;
import com.zhul.erp.modules.finance.dto.FxCutoverVO;
import com.zhul.erp.modules.finance.dto.OrderCostVO;
import com.zhul.erp.modules.finance.entity.FxCutoverItemDO;
import com.zhul.erp.modules.finance.entity.FxDifferenceDO;
import com.zhul.erp.modules.finance.entity.FxSettlementAllocationDO;
import com.zhul.erp.modules.finance.entity.FxSettlementDO;
import com.zhul.erp.modules.finance.repository.FxCutoverItemMapper;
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
import com.zhul.erp.modules.sales.entity.SalesOrderDO;
import com.zhul.erp.modules.sales.repository.PaymentReceiptMapper;
import com.zhul.erp.modules.sales.repository.SalesOrderMapper;
import com.zhul.erp.modules.system.constants.DocumentType;
import com.zhul.erp.modules.system.service.DocumentNumberService;
import com.zhul.erp.modules.system.service.LogService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * 汇兑差异启用切换（spec finance/fx-difference「启用时的切换」，openspec fx-difference-confirm Migration Plan）：
 * 平台账号按公司执行，先预览影响清单，再执行；可以重复执行，也可以恢复。只影响还没结账的月份。
 * <ul>
 *   <li>被已结账月份的结汇单改过汇率的收款单：标为旧口径，金额不变；</li>
 *   <li>其余被结汇或估算改过汇率的外币收款单：汇率恢复为记账汇率，人民币按它重算（HALF_UP 2 位）；</li>
 *   <li>结汇日期在未结账月份、还没有差异单的有效结汇单：补生成待确认的差异单。</li>
 * </ul>
 * 事务边界：一家公司一个事务。预览与执行走同一段代码，预览在事务末尾回滚，两边的数字一定相同。
 */
@Service
public class FxCutoverService {

    private static final int RESTORED = 1;
    private static final int LEGACY = 2;
    private static final int DIFFERENCE = 3;

    private final PaymentReceiptMapper receiptMapper;
    private final FxSettlementMapper settlementMapper;
    private final FxSettlementAllocationMapper allocationMapper;
    private final FxDifferenceMapper differenceMapper;
    private final FxCutoverItemMapper itemMapper;
    private final InvPeriodMapper periodMapper;
    private final SalesOrderMapper orderMapper;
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
                            FxCutoverItemMapper itemMapper,
                            InvPeriodMapper periodMapper,
                            SalesOrderMapper orderMapper,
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
        this.itemMapper = itemMapper;
        this.periodMapper = periodMapper;
        this.orderMapper = orderMapper;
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
        // 改过汇率的有效外币收款单（人民币收款、余额抵扣不参与结汇，结汇状态为不适用）
        List<PaymentReceiptDO> touched = receiptMapper.selectList(new LambdaQueryWrapper<PaymentReceiptDO>()
                .eq(PaymentReceiptDO::getTenantId, tenant)
                .eq(PaymentReceiptDO::getKind, SalesConstants.KIND_RECEIPT)
                .eq(PaymentReceiptDO::getStatus, SalesConstants.RECORD_VALID)
                .ne(PaymentReceiptDO::getCurrencyCode, "CNY")
                .ne(PaymentReceiptDO::getSettleStatus, SalesConstants.SETTLE_NA)
                .eq(PaymentReceiptDO::getFxLegacy, 0)
                .eq(PaymentReceiptDO::getMigrated, 0)
                .isNotNull(PaymentReceiptDO::getBookRate)
                .apply("exchange_rate <> book_rate")
                .isNull(PaymentReceiptDO::getDeletedAt)
                .orderByAsc(PaymentReceiptDO::getId)
                .last("FOR UPDATE"));
        List<FxSettlementDO> settlements = settlementMapper.selectList(new LambdaQueryWrapper<FxSettlementDO>()
                .eq(FxSettlementDO::getTenantId, tenant)
                .eq(FxSettlementDO::getStatus, FinanceConstants.FX_VALID)
                .eq(FxSettlementDO::getMigrated, 0)
                .isNull(FxSettlementDO::getDeletedAt)
                .orderByAsc(FxSettlementDO::getId));
        Map<Long, List<FxSettlementAllocationDO>> allocs = settlements.isEmpty() ? Map.of()
                : allocationMapper.selectList(new LambdaQueryWrapper<FxSettlementAllocationDO>()
                        .eq(FxSettlementAllocationDO::getTenantId, tenant)
                        .in(FxSettlementAllocationDO::getSettlementId, settlements.stream().map(FxSettlementDO::getId).toList())
                        .isNull(FxSettlementAllocationDO::getDeletedAt)
                        .orderByAsc(FxSettlementAllocationDO::getSortOrder))
                .stream().collect(Collectors.groupingBy(FxSettlementAllocationDO::getSettlementId));
        Set<Long> closedReceipts = new HashSet<>();
        settlements.stream().filter(s -> closed.contains(InventoryPeriods.month(s.getSettleDate())))
                .forEach(s -> allocs.getOrDefault(s.getId(), List.of()).forEach(a -> closedReceipts.add(a.getReceiptId())));

        List<PaymentReceiptDO> restore = touched.stream().filter(r -> !closedReceipts.contains(r.getId())).toList();
        List<SalesOrderDO> orders = ordersOf(tenant, restore);
        Map<Long, BigDecimal> before = revenue(orders);

        FxCutoverVO vo = new FxCutoverVO();
        vo.setTenantId(tenant);
        vo.setPreview(preview);
        vo.setClosedMonths(closed.stream().sorted().toList());
        vo.setLegacy(new ArrayList<>());
        vo.setRestored(new ArrayList<>());
        for (PaymentReceiptDO r : touched) {
            FxCutoverVO.Receipt x = receipt(r, closed);
            record(tenant, closedReceipts.contains(r.getId()) ? LEGACY : RESTORED, r.getId(), r);
            if (closedReceipts.contains(r.getId())) {
                r.setFxLegacy(1);
                vo.getLegacy().add(x);
            } else {
                r.setExchangeRate(r.getBookRate());
                r.setAmountCny(r.getAmount().multiply(r.getBookRate()).setScale(2, RoundingMode.HALF_UP));
                r.setNetAmountCny(r.getNetAmount().multiply(r.getBookRate()).setScale(2, RoundingMode.HALF_UP));
                r.setRateSource(SalesConstants.RATE_BOOK);
                vo.getRestored().add(x);
            }
            receiptMapper.updateById(r);
            x.setNewRate(r.getExchangeRate());
            x.setNewNetCny(r.getNetAmountCny());
        }

        vo.setDifferences(new ArrayList<>());
        for (FxSettlementDO s : settlements) {
            if (closed.contains(InventoryPeriods.month(s.getSettleDate())) || hasDifference(tenant, s.getId())) {
                continue;
            }
            List<FxSettlementAllocationDO> mine = allocs.getOrDefault(s.getId(), List.of());
            if (mine.isEmpty()) {
                continue;
            }
            FxDifferenceCalc.Result r = FxDifferenceService.calc(s.getExchangeRate(), mine,
                    receiptMapper.selectBatchIds(mine.stream().map(FxSettlementAllocationDO::getReceiptId).distinct().toList())
                            .stream().collect(Collectors.toMap(PaymentReceiptDO::getId, Function.identity())));
            if (r.none()) {
                continue;
            }
            // 取号在独立事务里，预览不取，免得浪费流水号
            FxDifferenceDO d = differences.create(s, r, preview ? "PREVIEW" + s.getId() : numbers.next(DocumentType.HD));
            record(tenant, DIFFERENCE, d.getId(), null);
            FxCutoverVO.Difference x = new FxCutoverVO.Difference();
            x.setDifferenceNo(preview ? null : d.getDifferenceNo());
            x.setSettleNo(s.getSettleNo());
            x.setSettleDate(s.getSettleDate());
            x.setBookCny(d.getBookCny());
            x.setActualCny(d.getActualCny());
            x.setGainCny(d.getGainCny());
            x.setFeeCny(d.getFeeCny());
            x.setDeviation(d.getDeviation());
            x.setOverLimit(Objects.equals(d.getOverLimit(), 1));
            vo.getDifferences().add(x);
        }

        Map<Long, BigDecimal> after = revenue(orders);
        vo.setOrders(orders.stream().filter(o -> before.get(o.getId()).compareTo(after.get(o.getId())) != 0).map(o -> {
            FxCutoverVO.Order x = new FxCutoverVO.Order();
            x.setId(o.getId());
            x.setSoNo(o.getSoNo());
            x.setOldRevenue(before.get(o.getId()));
            x.setNewRevenue(after.get(o.getId()));
            x.setChange(x.getNewRevenue().subtract(x.getOldRevenue()));
            return x;
        }).toList());
        vo.setRevenueChange(vo.getOrders().stream().map(FxCutoverVO.Order::getChange).reduce(BigDecimal.ZERO.setScale(2), BigDecimal::add));
        vo.setGainTotal(vo.getDifferences().stream().map(FxCutoverVO.Difference::getGainCny)
                .reduce(BigDecimal.ZERO.setScale(2), BigDecimal::add));
        if (!preview) {
            logService.recordOperateLog("汇兑差异", "启用切换", null, Map.of("tenantId", tenant, "restored", vo.getRestored().size(),
                    "legacy", vo.getLegacy().size(), "differences", vo.getDifferences().size()));
        }
        return vo;
    }

    /**
     * 恢复到切换前：收款单写回原值、取消旧口径标记，补生成的差异单（连同已生成的汇兑损益）作废。
     * 差异单所在月份已结账的不能恢复。返回恢复的条数。
     */
    public int revert(int tenantId) {
        int[] out = new int[1];
        TenantContext.runAs(tenantId, () -> out[0] = Objects.requireNonNull(tx.execute(status -> {
            List<FxCutoverItemDO> items = itemMapper.selectList(new LambdaQueryWrapper<FxCutoverItemDO>()
                    .eq(FxCutoverItemDO::getTenantId, tenantId)
                    .isNull(FxCutoverItemDO::getRevertedAt)
                    .isNull(FxCutoverItemDO::getDeletedAt)
                    .orderByAsc(FxCutoverItemDO::getId)
                    .last("FOR UPDATE"));
            for (FxCutoverItemDO i : items) {
                if (i.getKind() == DIFFERENCE) {
                    FxDifferenceDO d = differenceMapper.selectById(i.getRefId());
                    if (d.getStatus() != FinanceConstants.DIFF_VOID) {
                        periods.requireMoneyOpen(d.getDifferenceDate(), "作废");
                        differences.voidBySettlement(d.getSettlementId(), "恢复汇兑差异启用切换");
                    }
                } else {
                    PaymentReceiptDO r = receiptMapper.selectById(i.getRefId());
                    r.setFxLegacy(0);
                    r.setExchangeRate(i.getOldExchangeRate());
                    r.setAmountCny(i.getOldAmountCny());
                    r.setNetAmountCny(i.getOldNetAmountCny());
                    r.setRateSource(i.getOldRateSource());
                    receiptMapper.updateById(r);
                }
                i.setRevertedAt(LocalDateTime.now());
                itemMapper.updateById(i);
            }
            logService.recordOperateLog("汇兑差异", "恢复启用切换", Map.of("tenantId", tenantId, "items", items.size()), null);
            return items.size();
        })));
        return out[0];
    }

    private void record(int tenant, int kind, Long refId, PaymentReceiptDO r) {
        FxCutoverItemDO i = new FxCutoverItemDO();
        i.setTenantId(tenant);
        i.setKind(kind);
        i.setRefId(refId);
        if (r != null) {
            i.setOldExchangeRate(r.getExchangeRate());
            i.setOldAmountCny(r.getAmountCny());
            i.setOldNetAmountCny(r.getNetAmountCny());
            i.setOldRateSource(r.getRateSource());
        }
        itemMapper.insert(i);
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

    private boolean hasDifference(int tenant, Long settlementId) {
        return differenceMapper.selectCount(new LambdaQueryWrapper<FxDifferenceDO>()
                .eq(FxDifferenceDO::getTenantId, tenant)
                .eq(FxDifferenceDO::getSettlementId, settlementId)
                .ne(FxDifferenceDO::getStatus, FinanceConstants.DIFF_VOID)
                .isNull(FxDifferenceDO::getDeletedAt)) > 0;
    }

    private List<SalesOrderDO> ordersOf(int tenant, List<PaymentReceiptDO> receipts) {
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

    /** 订单 → 收入（售后补发订单没有收入，按 0） */
    private Map<Long, BigDecimal> revenue(List<SalesOrderDO> orders) {
        Map<Long, OrderCostVO> costs = orders.isEmpty() ? Map.of() : orderCost.of(orders);
        return orders.stream().collect(Collectors.toMap(SalesOrderDO::getId, o -> {
            OrderCostVO c = costs.get(o.getId());
            return c == null || c.getRevenue() == null ? BigDecimal.ZERO.setScale(2) : c.getRevenue();
        }));
    }
}
