package com.zhul.erp.modules.finance.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.common.utils.MigratedGuard;
import com.zhul.erp.modules.finance.constants.FinanceConstants;
import com.zhul.erp.modules.finance.dto.OrderCostVO;
import com.zhul.erp.modules.finance.entity.CustomerRefundDO;
import com.zhul.erp.modules.finance.entity.FxDifferenceDO;
import com.zhul.erp.modules.finance.entity.FxDifferenceItemDO;
import com.zhul.erp.modules.finance.repository.CustomerRefundMapper;
import com.zhul.erp.modules.finance.repository.FxDifferenceItemMapper;
import com.zhul.erp.modules.finance.repository.FxDifferenceMapper;
import com.zhul.erp.modules.finance.support.OrderCostCalc;
import com.zhul.erp.modules.finance.support.OrderFxCalc;
import com.zhul.erp.modules.sales.constants.SalesConstants;
import com.zhul.erp.modules.sales.entity.PaymentReceiptDO;
import com.zhul.erp.modules.sales.entity.SalesOrderDO;
import com.zhul.erp.modules.sales.repository.PaymentReceiptMapper;
import com.zhul.erp.modules.sales.repository.SalesOrderMapper;
import com.zhul.erp.modules.sales.support.ReceiptPosition;
import com.zhul.erp.modules.system.service.BankAccountService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * 按订单汇总汇兑差异，得出结汇后利润与最终 / 暂估（spec finance/order-profit）。只读；不改变订单毛利、提成与经营统计。
 */
@Service
@RequiredArgsConstructor
public class OrderFxService {

    private final PaymentReceiptMapper receiptMapper;
    private final FxDifferenceMapper differenceMapper;
    private final FxDifferenceItemMapper itemMapper;
    private final CustomerRefundMapper refundMapper;
    private final SalesOrderMapper orderMapper;
    private final BankAccountService accounts;

    /** 一笔收款在一张差异单里的明细 */
    public record Item(FxDifferenceItemDO item, FxDifferenceDO difference) {
    }

    /** 一张订单：结汇后利润 = 毛利 + 汇兑差异；利润率分母为收入 − 退款 + 汇兑差异 */
    public record OrderFx(List<PaymentReceiptDO> receipts, List<Item> items, OrderFxCalc.Result result, BigDecimal profit,
                          BigDecimal profitRate) {
    }

    /** 批量计算；costs 里没有的订单（已取消）和没有毛利的订单（售后补发）不在结果里 */
    public Map<Long, OrderFx> of(Collection<SalesOrderDO> orders, Map<Long, OrderCostVO> costs) {
        List<SalesOrderDO> list = orders.stream()
                .filter(o -> costs.containsKey(o.getId()) && costs.get(o.getId()).getProfit() != null).toList();
        if (list.isEmpty()) {
            return Map.of();
        }
        List<Long> soIds = list.stream().map(SalesOrderDO::getId).toList();
        List<Long> piIds = list.stream().map(SalesOrderDO::getPiId).filter(OrderFxService::real).distinct().toList();
        // 收款归到订单的规则与 OrderCostService 相同：PI 转成的按 PI，手动订单按订单
        Map<String, List<PaymentReceiptDO>> receipts = receiptMapper.selectList(new LambdaQueryWrapper<PaymentReceiptDO>()
                        .eq(PaymentReceiptDO::getKind, SalesConstants.KIND_RECEIPT)
                        .eq(PaymentReceiptDO::getStatus, SalesConstants.RECORD_VALID)
                        .isNull(PaymentReceiptDO::getDeletedAt)
                        .and(x -> {
                            x.in(PaymentReceiptDO::getSoId, soIds);
                            if (!piIds.isEmpty()) {
                                x.or().in(PaymentReceiptDO::getPiId, piIds);
                            }
                        })
                        .orderByAsc(PaymentReceiptDO::getReceiptDate).orderByAsc(PaymentReceiptDO::getId))
                .stream().collect(Collectors.groupingBy(r -> key(r.getSoId(), r.getPiId())));
        Map<Long, List<Item>> items = items(receipts.values().stream().flatMap(List::stream).map(PaymentReceiptDO::getId).toList());
        Map<String, List<OrderFxCalc.Refund>> refunds = foreignRefunds(soIds, piIds);

        Map<Long, OrderFx> out = new LinkedHashMap<>();
        for (SalesOrderDO o : list) {
            OrderCostVO cost = costs.get(o.getId());
            String key = key(o.getId(), o.getPiId());
            List<PaymentReceiptDO> mine = receipts.getOrDefault(key, List.of());
            List<Item> myItems = mine.stream().flatMap(r -> items.getOrDefault(r.getId(), List.of()).stream()).toList();
            OrderFxCalc.Result res = OrderFxCalc.compute(MigratedGuard.isMigrated(o.getMigrated()),
                    Boolean.TRUE.equals(cost.getSettled()) ? List.of() : cost.getPending(),
                    mine.stream().filter(OrderFxService::needsSettle)
                            .map(r -> new OrderFxCalc.Receipt(r.getCurrencyCode(), nz(r.getNetAmount()), nz(r.getSettledAmount()))).toList(),
                    refunds.getOrDefault(key, List.of()),
                    myItems.stream().map(i -> new OrderFxCalc.Difference(i.difference().getDifferenceNo(), i.difference().getStatus(),
                            i.item().getDiffCny())).toList());
            BigDecimal profit = cost.getProfit().add(res.diffCny());
            out.put(o.getId(), new OrderFx(mine, myItems, res, profit,
                    OrderCostCalc.rate(profit, nz(cost.getRevenue()).subtract(nz(cost.getRefund())).add(res.diffCny()))));
        }
        return out;
    }

    /** 外币现金到账才要结汇；人民币收款与余额抵扣不用 */
    public static boolean needsSettle(PaymentReceiptDO r) {
        return !ReceiptPosition.isCredit(r) && r.getSettleStatus() != null && r.getSettleStatus() != SalesConstants.SETTLE_NA;
    }

    private Map<Long, List<Item>> items(List<Long> receiptIds) {
        if (receiptIds.isEmpty()) {
            return Map.of();
        }
        List<FxDifferenceItemDO> rows = itemMapper.selectList(new LambdaQueryWrapper<FxDifferenceItemDO>()
                .in(FxDifferenceItemDO::getReceiptId, receiptIds)
                .isNull(FxDifferenceItemDO::getDeletedAt)
                .orderByAsc(FxDifferenceItemDO::getId));
        if (rows.isEmpty()) {
            return Map.of();
        }
        Map<Long, FxDifferenceDO> heads = differenceMapper.selectList(new LambdaQueryWrapper<FxDifferenceDO>()
                        .in(FxDifferenceDO::getId, rows.stream().map(FxDifferenceItemDO::getDifferenceId).distinct().toList())
                        .ne(FxDifferenceDO::getStatus, FinanceConstants.DIFF_VOID)
                        .isNull(FxDifferenceDO::getDeletedAt))
                .stream().collect(Collectors.toMap(FxDifferenceDO::getId, Function.identity()));
        return rows.stream().filter(i -> heads.containsKey(i.getDifferenceId()))
                .map(i -> new Item(i, heads.get(i.getDifferenceId())))
                .collect(Collectors.groupingBy(i -> i.item().getReceiptId()));
    }

    /**
     * 直接从外币账户退给客户的售后退款。转客户余额的钱还在账上；退款账户没有该币种时付的是人民币，外币仍要结汇，都不算。
     * 取消重转前旧订单上的退款也按 PI 归到当前订单（与 OrderCostService 一致）
     */
    private Map<String, List<OrderFxCalc.Refund>> foreignRefunds(List<Long> soIds, List<Long> piIds) {
        Map<Long, Long> piOfSo = new HashMap<>();
        soIds.forEach(id -> piOfSo.put(id, null));
        if (!piIds.isEmpty()) {
            orderMapper.selectList(new LambdaQueryWrapper<SalesOrderDO>().select(SalesOrderDO::getId, SalesOrderDO::getPiId)
                    .in(SalesOrderDO::getPiId, piIds)).forEach(o -> piOfSo.put(o.getId(), o.getPiId()));
        }
        List<CustomerRefundDO> rows = refundMapper.selectList(new LambdaQueryWrapper<CustomerRefundDO>()
                .in(CustomerRefundDO::getSoId, piOfSo.keySet())
                .eq(CustomerRefundDO::getRefundType, FinanceConstants.REFUND_AFTER_SALES)
                .eq(CustomerRefundDO::getStatus, FinanceConstants.RECORD_VALID)
                .isNotNull(CustomerRefundDO::getBankAccountId)
                .isNull(CustomerRefundDO::getDeletedAt));
        Map<Integer, Set<String>> currencies = new HashMap<>();
        return rows.stream()
                .filter(r -> currencies.computeIfAbsent(r.getBankAccountId(), accounts::currencies).contains(r.getCurrencyCode()))
                .collect(Collectors.groupingBy(r -> key(r.getSoId(), piOfSo.get(r.getSoId())),
                        Collectors.mapping(r -> new OrderFxCalc.Refund(r.getCurrencyCode(), r.getAmount()), Collectors.toList())));
    }

    private static boolean real(Long piId) {
        return piId != null && piId > 0;
    }

    /** 手动订单的 pi_id 为空或 0 */
    private static String key(Long soId, Long piId) {
        return real(piId) ? "PI" + piId : "SO" + soId;
    }

    private static BigDecimal nz(BigDecimal v) {
        return Objects.requireNonNullElse(v, BigDecimal.ZERO);
    }
}
