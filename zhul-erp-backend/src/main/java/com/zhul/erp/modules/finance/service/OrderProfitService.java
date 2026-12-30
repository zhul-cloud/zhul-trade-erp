package com.zhul.erp.modules.finance.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.utils.MoneyText;
import com.zhul.erp.modules.finance.constants.FinanceConstants;
import com.zhul.erp.modules.finance.dto.OrderCostVO;
import com.zhul.erp.modules.finance.dto.OrderProfitVO;
import com.zhul.erp.modules.finance.entity.FxDifferenceDO;
import com.zhul.erp.modules.finance.entity.FxDifferenceItemDO;
import com.zhul.erp.modules.finance.entity.FxSettlementAllocationDO;
import com.zhul.erp.modules.finance.entity.FxSettlementDO;
import com.zhul.erp.modules.finance.repository.FxSettlementAllocationMapper;
import com.zhul.erp.modules.finance.repository.FxSettlementMapper;
import com.zhul.erp.modules.finance.support.OrderCostCalc;
import com.zhul.erp.modules.inquiry.support.InquiryLookups;
import com.zhul.erp.modules.sales.constants.SalesConstants;
import com.zhul.erp.modules.sales.entity.PaymentReceiptDO;
import com.zhul.erp.modules.sales.entity.SalesOrderDO;
import com.zhul.erp.modules.sales.repository.SalesOrderMapper;
import com.zhul.erp.modules.sales.support.PiStore;
import com.zhul.erp.modules.sales.support.ReceiptPosition;
import com.zhul.erp.modules.system.service.BusinessUnitService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * 一张订单的利润与计算过程（spec finance/order-profit）。只读；金额沿用 {@link OrderCostService} 与差异单，
 * 这里只把它们拆成可核对的明细，各部分明细合计等于顶部数字。
 */
@Service
@RequiredArgsConstructor
public class OrderProfitService {

    private static final String NOT_FOUND = "没有找到这张订单，或你没有权限查看";

    private final SalesOrderMapper orderMapper;
    private final OrderCostService costService;
    private final OrderFxService fxService;
    private final FxSettlementAllocationMapper allocationMapper;
    private final FxSettlementMapper settlementMapper;
    private final InquiryLookups lookups;
    private final BusinessUnitService businessUnitService;

    public OrderProfitVO byNo(String soNo) {
        if (!StringUtils.hasText(soNo)) {
            throw new BizException("请输入销售单号");
        }
        return build(orderMapper.selectOne(new LambdaQueryWrapper<SalesOrderDO>()
                .eq(SalesOrderDO::getTenantId, PiStore.tenantId())
                .eq(SalesOrderDO::getSoNo, soNo.trim())
                .isNull(SalesOrderDO::getDeletedAt)
                .last("LIMIT 1")));
    }

    public OrderProfitVO byId(Long id) {
        SalesOrderDO o = orderMapper.selectById(id);
        return build(o != null && o.getDeletedAt() == null && Objects.equals(o.getTenantId(), PiStore.tenantId()) ? o : null);
    }

    private OrderProfitVO build(SalesOrderDO o) {
        // 不存在与无权查看给同一个提示，不透露其他事业部有没有这张订单
        if (o == null || !visible(o)) {
            throw new BizException(NOT_FOUND);
        }
        OrderProfitVO vo = new OrderProfitVO();
        vo.setSoId(o.getId());
        vo.setSoNo(o.getSoNo());
        vo.setCustomerName(InquiryLookups.customerName(lookups.customers(List.of(o.getCustomerId())).get(o.getCustomerId())));
        vo.setOwnerName(o.getOwnerId() == null ? null : lookups.userNames(List.of(o.getOwnerId())).get(o.getOwnerId()));
        vo.setSalesDate(o.getSalesDate());
        vo.setCurrencyCode(o.getCurrencyCode());
        vo.setTotalAmount(o.getTotalAmount());
        vo.setCancelled(!Objects.equals(o.getStatus(), SalesConstants.SO_ACTIVE));
        if (vo.getCancelled()) {
            return vo;
        }
        if (Objects.equals(o.getSource(), SalesConstants.SO_REPLACEMENT)) {
            SalesOrderDO original = orderMapper.selectById(o.getOriginalSoId());
            vo.setReplacementOfId(o.getOriginalSoId());
            vo.setReplacementOfNo(original == null ? null : original.getSoNo());
            return vo;
        }
        Map<Long, OrderCostVO> costs = costService.of(List.of(o));
        OrderCostVO cost = costs.get(o.getId());
        OrderFxService.OrderFx fx = fxService.of(List.of(o), costs).get(o.getId());
        List<PaymentReceiptDO> foreign = fx.receipts().stream().filter(OrderFxService::needsSettle).toList();

        vo.setRevenue(cost.getRevenue());
        vo.setRefund(cost.getRefund());
        vo.setCost(cost.getCost());
        vo.setProfit(cost.getProfit());
        vo.setProfitRate(cost.getProfitRate());
        vo.setFxDiff(fx.result().diffCny());
        vo.setProfitAfterFx(fx.profit());
        vo.setProfitAfterFxRate(fx.profitRate());
        vo.setFinished(fx.result().finished());
        vo.setPending(fx.result().pending());
        vo.setReceivedAmount(sum(fx.receipts().stream().map(PaymentReceiptDO::getAmount).toList()));
        vo.setPaid(!Boolean.FALSE.equals(cost.getPaid()));
        vo.setSettleTotal(sum(foreign.stream().map(PaymentReceiptDO::getNetAmount).toList()));
        vo.setSettledTotal(sum(foreign.stream().map(PaymentReceiptDO::getSettledAmount).toList()));
        vo.setLegacyRate(Boolean.TRUE.equals(cost.getHistorySnapshot())
                || foreign.stream().anyMatch(r -> Objects.equals(r.getFxLegacy(), 1)));
        vo.setRevenueRows(revenueRows(o, cost, fx.receipts()));
        vo.setRefunds(cost.getRefunds());
        vo.setCostRows(costRows(cost, fx.receipts()));
        vo.setFxRows(fxRows(foreign, fx.items()));
        vo.setCostDetail(cost);
        return vo;
    }

    /** 与利润统计相同：能看合计的都能看，否则只能看自己可见的事业部 */
    private boolean visible(SalesOrderDO o) {
        BusinessUnitService.StatsScope s = businessUnitService.statsScope();
        return s.total() || s.units().stream().anyMatch(u -> u.id().equals(o.getBusinessUnitId()));
    }

    // ---------------------------------------------------------------- 收入

    private static List<OrderProfitVO.RevenueRow> revenueRows(SalesOrderDO o, OrderCostVO cost, List<PaymentReceiptDO> receipts) {
        List<OrderProfitVO.RevenueRow> rows = new ArrayList<>();
        if (Boolean.TRUE.equals(cost.getHistorySnapshot())) {
            rows.add(row("旧系统成本核算的收入", cost.getRevenue()));
            return rows;
        }
        if (!Boolean.TRUE.equals(cost.getPaid())) {
            // 没收齐：按订单合计计，不看到账
            OrderProfitVO.RevenueRow r = row("订单合计", nz(o.getTotalAmountCny()));
            r.setCurrencyCode(o.getCurrencyCode());
            r.setAmount(o.getTotalAmount());
            r.setRate(o.getExchangeRate());
            rows.add(r);
            addRest(rows, "代收款（不是收入）", cost.getRevenue());
            return rows;
        }
        for (PaymentReceiptDO p : receipts) {
            OrderProfitVO.RevenueRow r = row(ReceiptPosition.isCredit(p) ? "余额抵扣" : "客户付款", nz(p.getAmountCny()));
            fill(r, p, p.getAmount());
            rows.add(r);
            if (nz(p.getFeeDiff()).signum() != 0) {
                OrderProfitVO.RevenueRow f = row("银行中转手续费差额",
                        OrderCostCalc.money(p.getFeeDiff().multiply(nz(p.getExchangeRate()))));
                fill(f, p, p.getFeeDiff());
                rows.add(f);
            }
        }
        addDeduction(rows, "代收款（转入客户余额）", cost.getCollectionCny());
        addDeduction(rows, "客户多付", cost.getOverpaidCny());
        addDeduction(rows, "缺货退款（已减少订单合计）", cost.getRefundOffsetCny());
        // 剩下的是代收承担的平台手续费；没有代收时只可能是分币尾差
        addRest(rows, nz(cost.getCollectionCny()).signum() > 0 ? "代收款承担的平台手续费" : "尾差", cost.getRevenue());
        return rows;
    }

    private static void fill(OrderProfitVO.RevenueRow r, PaymentReceiptDO p, BigDecimal amount) {
        r.setReceiptId(p.getId());
        r.setReceiptNo(p.getReceiptNo());
        r.setDate(p.getReceiptDate());
        r.setMethodName(p.getPaymentMethodName());
        r.setCurrencyCode(p.getCurrencyCode());
        r.setAmount(amount);
        r.setRate(p.getExchangeRate());
    }

    private static OrderProfitVO.RevenueRow row(String label, BigDecimal cny) {
        OrderProfitVO.RevenueRow r = new OrderProfitVO.RevenueRow();
        r.setLabel(label);
        r.setAmountCny(cny);
        return r;
    }

    private static void addDeduction(List<OrderProfitVO.RevenueRow> rows, String label, BigDecimal cny) {
        if (nz(cny).signum() != 0) {
            rows.add(row(label, cny.negate()));
        }
    }

    private static void addRest(List<OrderProfitVO.RevenueRow> rows, String label, BigDecimal total) {
        BigDecimal rest = nz(total).subtract(sum(rows.stream().map(OrderProfitVO.RevenueRow::getAmountCny).toList()));
        if (rest.signum() != 0) {
            rows.add(row(label, rest));
        }
    }

    // ---------------------------------------------------------------- 成本

    private static List<OrderProfitVO.CostRow> costRows(OrderCostVO cost, List<PaymentReceiptDO> receipts) {
        List<OrderProfitVO.CostRow> rows = new ArrayList<>();
        if (Boolean.TRUE.equals(cost.getHistorySnapshot())) {
            OrderCostVO.Snapshot s = cost.getSnapshot() == null ? new OrderCostVO.Snapshot() : cost.getSnapshot();
            add(rows, "采购货款", s.getPurchaseAmount(), List.of());
            add(rows, "运费", s.getFreight(), List.of());
            add(rows, "附加费", s.getSurcharge(), List.of());
            add(rows, "交易服务费", s.getServiceFee(), List.of());
        } else {
            add(rows, cost, "采购货款", OrderCostVO.Line::getPurchase, "purchase");
            // 开票成本与采购费用记在采购订单上，来源就是这些采购订单（金额已按行分摊，不逐单列）
            List<OrderCostVO.Source> pos = rows.isEmpty() ? List.of() : rows.get(0).getSources().stream()
                    .filter(s -> "PO".equals(s.getType())).map(s -> {
                        OrderCostVO.Source x = copy(s);
                        x.setAmount(null);
                        x.setNote(null);
                        return x;
                    }).toList();
            addAmount(rows, "开票成本", lineSum(cost, OrderCostVO.Line::getInvoice), pos);
            addAmount(rows, "采购费用", lineSum(cost, OrderCostVO.Line::getPoFee), pos);
            add(rows, cost, "质量索赔", l -> nz(l.getClaim()).negate(), null);
            add(rows, cost, "退货运费", OrderCostVO.Line::getReturnFreight, null);
            add(rows, cost, "售后退货冲减", l -> nz(l.getSalesReturnCredit()).negate(), "salesReturn");
            add(rows, cost, "国内运费", OrderCostVO.Line::getDomestic, "domestic");
            add(rows, cost, "国际运费", l -> nz(l.getInternational()).add(nz(l.getEstimatedInternational())), "international");
            add(rows, cost, "费用单", OrderCostVO.Line::getExpense, "expense");
            addAmount(rows, "收款手续费", lineSum(cost, OrderCostVO.Line::getReceiptFee), feeSources(receipts));
            if (cost.getReplacements() != null) {
                add(rows, "售后补发", cost.getReplacementCost(), cost.getReplacements().stream().map(r -> {
                    OrderCostVO.Source x = new OrderCostVO.Source();
                    x.setType("SO");
                    x.setId(r.getSoId());
                    x.setNo(r.getSoNo());
                    x.setAmount(r.getCost());
                    return x;
                }).toList());
            }
        }
        BigDecimal rest = nz(cost.getCost()).subtract(sum(rows.stream().map(OrderProfitVO.CostRow::getAmountCny).toList()));
        add(rows, "其他", rest, List.of());
        return rows;
    }

    /** 各型号行同一成本项相加；同一张单据在几个型号行出现时并成一条 */
    private static void add(List<OrderProfitVO.CostRow> rows, OrderCostVO cost, String label,
                            Function<OrderCostVO.Line, BigDecimal> amount, String sourceKey) {
        Map<String, OrderCostVO.Source> sources = new LinkedHashMap<>();
        if (sourceKey != null) {
            for (OrderCostVO.Line l : cost.getLines()) {
                for (OrderCostVO.Source s : l.getSources().getOrDefault(sourceKey, List.of())) {
                    sources.merge(s.getType() + s.getId(), copy(s), OrderProfitService::join);
                }
            }
        }
        add(rows, label, lineSum(cost, amount), List.copyOf(sources.values()));
    }

    /** 金额为 0 的不列，即使有来源单据 */
    private static void addAmount(List<OrderProfitVO.CostRow> rows, String label, BigDecimal cny, List<OrderCostVO.Source> sources) {
        if (cny.signum() != 0) {
            add(rows, label, cny, sources);
        }
    }

    private static BigDecimal lineSum(OrderCostVO cost, Function<OrderCostVO.Line, BigDecimal> amount) {
        return sum(cost.getLines().stream().map(amount).toList());
    }

    /** 被平台或银行扣了手续费的收款单 */
    private static List<OrderCostVO.Source> feeSources(List<PaymentReceiptDO> receipts) {
        return receipts.stream().map(p -> {
            BigDecimal fee = nz(p.getAmount()).subtract(nz(p.getNetAmount())).add(nz(p.getFeeDiff()));
            OrderCostVO.Source x = new OrderCostVO.Source();
            x.setType("RECEIPT");
            x.setId(p.getId());
            x.setNo(p.getReceiptNo());
            x.setAmount(nz(p.getAmountCny()).subtract(nz(p.getNetAmountCny()))
                    .add(OrderCostCalc.money(nz(p.getFeeDiff()).multiply(nz(p.getExchangeRate())))));
            x.setNote("扣 " + MoneyText.of(p.getCurrencyCode(), fee));
            return x;
        }).filter(x -> x.getAmount().signum() != 0).toList();
    }

    private static void add(List<OrderProfitVO.CostRow> rows, String label, BigDecimal cny, List<OrderCostVO.Source> sources) {
        if (nz(cny).signum() == 0 && sources.isEmpty()) {
            return;
        }
        OrderProfitVO.CostRow r = new OrderProfitVO.CostRow();
        r.setLabel(label);
        r.setAmountCny(nz(cny));
        r.setSources(sources);
        rows.add(r);
    }

    private static OrderCostVO.Source copy(OrderCostVO.Source s) {
        OrderCostVO.Source x = new OrderCostVO.Source();
        x.setType(s.getType());
        x.setId(s.getId());
        x.setNo(s.getNo());
        x.setAmount(s.getAmount());
        // 按行的说明里写着「分到这一行」，合成整单后不适用
        x.setNote("ESTIMATE".equals(s.getType()) ? "还没出运，按订单运费估算" : s.getNote());
        return x;
    }

    private static OrderCostVO.Source join(OrderCostVO.Source a, OrderCostVO.Source b) {
        a.setAmount(nz(a.getAmount()).add(nz(b.getAmount())));
        // 入库数量、单价这类说明各型号不同，合并后不再适用
        if (!Objects.equals(a.getNote(), b.getNote())) {
            a.setNote(null);
        }
        return a;
    }

    // ---------------------------------------------------------------- 汇兑差异

    private List<OrderProfitVO.FxRow> fxRows(List<PaymentReceiptDO> receipts, List<OrderFxService.Item> items) {
        if (receipts.isEmpty()) {
            return List.of();
        }
        List<FxSettlementAllocationDO> allocations = allocationMapper.selectList(new LambdaQueryWrapper<FxSettlementAllocationDO>()
                .in(FxSettlementAllocationDO::getReceiptId, receipts.stream().map(PaymentReceiptDO::getId).toList())
                .isNull(FxSettlementAllocationDO::getDeletedAt)
                .orderByAsc(FxSettlementAllocationDO::getId));
        Map<Long, FxSettlementDO> settlements = allocations.isEmpty() ? Map.of() : settlementMapper.selectBatchIds(allocations.stream()
                        .map(FxSettlementAllocationDO::getSettlementId).distinct().toList()).stream()
                .filter(s -> Objects.equals(s.getStatus(), FinanceConstants.FX_VALID) && s.getDeletedAt() == null)
                .collect(Collectors.toMap(FxSettlementDO::getId, Function.identity()));
        Map<String, OrderFxService.Item> byKey = items.stream().collect(Collectors.toMap(
                i -> i.item().getReceiptId() + "|" + i.difference().getSettlementId(), Function.identity(), (a, b) -> a));
        List<OrderProfitVO.FxRow> rows = new ArrayList<>();
        for (PaymentReceiptDO p : receipts) {
            for (FxSettlementAllocationDO a : allocations) {
                FxSettlementDO s = settlements.get(a.getSettlementId());
                if (s != null && a.getReceiptId().equals(p.getId())) {
                    rows.add(settledRow(p, a, s, byKey.get(p.getId() + "|" + s.getId())));
                }
            }
            BigDecimal left = nz(p.getNetAmount()).subtract(nz(p.getSettledAmount()));
            if (left.signum() > 0) {
                OrderProfitVO.FxRow r = fxRow(p, left);
                r.setBookRate(p.getExchangeRate());
                r.setBookCny(OrderCostCalc.money(left.multiply(nz(p.getExchangeRate()))));
                rows.add(r);
            }
        }
        return rows;
    }

    private static OrderProfitVO.FxRow settledRow(PaymentReceiptDO p, FxSettlementAllocationDO a, FxSettlementDO s,
                                                  OrderFxService.Item i) {
        OrderProfitVO.FxRow r = fxRow(p, a.getAmount());
        r.setSettlementId(s.getId());
        r.setSettleNo(s.getSettleNo());
        r.setSettleDate(s.getSettleDate());
        r.setSettleRate(s.getExchangeRate());
        if (i == null) {
            // 没有差异单：旧口径，或结汇汇率正好等于记账汇率
            r.setActualCny(nz(a.getAmountCny()));
            r.setBookCny(nz(a.getAmountCny()));
            r.setBookRate(p.getExchangeRate());
            r.setDiffCny(BigDecimal.ZERO.setScale(2));
            return r;
        }
        FxDifferenceItemDO x = i.item();
        FxDifferenceDO d = i.difference();
        r.setActualCny(x.getActualCny());
        r.setBookCny(x.getBookCny());
        r.setBookRate(x.getBookRate());
        r.setDiffCny(x.getDiffCny());
        r.setDifferenceId(d.getId());
        r.setDifferenceNo(d.getDifferenceNo());
        r.setDifferenceStatus(d.getStatus());
        return r;
    }

    private static OrderProfitVO.FxRow fxRow(PaymentReceiptDO p, BigDecimal amount) {
        OrderProfitVO.FxRow r = new OrderProfitVO.FxRow();
        r.setReceiptId(p.getId());
        r.setReceiptNo(p.getReceiptNo());
        r.setCurrencyCode(p.getCurrencyCode());
        r.setAmount(amount);
        r.setLegacy(Objects.equals(p.getFxLegacy(), 1));
        return r;
    }

    private static BigDecimal sum(List<BigDecimal> list) {
        return list.stream().map(OrderProfitService::nz).reduce(BigDecimal.ZERO.setScale(2), BigDecimal::add);
    }

    private static BigDecimal nz(BigDecimal v) {
        return v == null ? BigDecimal.ZERO : v;
    }
}
