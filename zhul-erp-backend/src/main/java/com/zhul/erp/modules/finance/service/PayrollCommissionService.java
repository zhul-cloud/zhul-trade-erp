package com.zhul.erp.modules.finance.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.modules.finance.dto.OperatingReportVO;
import com.zhul.erp.modules.finance.dto.OrderCostVO;
import com.zhul.erp.modules.finance.dto.PayCommissionOrderVO;
import com.zhul.erp.modules.finance.entity.PaySheetDO;
import com.zhul.erp.modules.finance.repository.PaySheetMapper;
import com.zhul.erp.modules.finance.support.CommissionCalc;
import com.zhul.erp.modules.finance.support.PayrollCalc;
import com.zhul.erp.modules.sales.constants.SalesConstants;
import com.zhul.erp.modules.sales.entity.SalesOrderDO;
import com.zhul.erp.modules.sales.repository.SalesOrderMapper;
import com.zhul.erp.modules.sales.support.PiStore;
import com.zhul.erp.modules.sales.support.PurchaseHold;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.YearMonth;
import java.util.List;
import java.util.Map;

/** 提成与绩效的依据：公司利润点、业务员季度销售额和当月业绩（spec finance/sales-commission「季度提成计算」）。只读 */
@Service
@RequiredArgsConstructor
public class PayrollCommissionService {

    /** 利润点入库的小数位，远多于门槛的精度，不影响比较 */
    private static final int MARGIN_SCALE = 10;

    private final OperatingReportService report;
    private final OrderCostService orderCosts;
    private final SalesOrderMapper orderMapper;
    private final PaySheetMapper sheetMapper;

    static boolean quarterEnd(YearMonth month) {
        return month.getMonthValue() % 3 == 0;
    }

    /** 如 2026Q4 */
    static String quarter(YearMonth month) {
        return month.getYear() + "Q" + ((month.getMonthValue() + 2) / 3);
    }

    /**
     * 本季度全公司净利率，口径同经营统计；还没确认的工资表按「应发 − 提成」计入成本（不含提成，避免循环）。
     */
    BigDecimal companyMargin(YearMonth end) {
        BigDecimal net = BigDecimal.ZERO;
        BigDecimal revenue = BigDecimal.ZERO;
        int first = end.getMonthValue() - 2;
        for (OperatingReportVO.Row r : report.companyYear(end.getYear()).getRows()) {
            if (r.getMonth() >= first && r.getMonth() <= end.getMonthValue()) {
                net = net.add(r.getNet());
                revenue = revenue.add(r.getRevenue());
            }
        }
        for (PaySheetDO s : sheetMapper.selectList(new LambdaQueryWrapper<PaySheetDO>()
                .eq(PaySheetDO::getStatus, PayrollLinks.DRAFT).isNull(PaySheetDO::getDeletedAt)
                .ge(PaySheetDO::getPayMonth, end.minusMonths(2).toString()).le(PaySheetDO::getPayMonth, end.toString()))) {
            net = net.subtract(s.getGrossTotal().subtract(s.getCommissionTotal()));
        }
        return CommissionCalc.margin(net, revenue).setScale(MARGIN_SCALE, RoundingMode.HALF_UP);
    }

    /** 季度计提成的订单 */
    List<PayCommissionOrderVO> quarterOrders(Long userId, Integer unitId, YearMonth end) {
        return orders(userId, unitId, end.minusMonths(2), end);
    }

    /** 当月业绩，口径同季度销售额；没有系统账号为 null */
    BigDecimal monthSales(Long userId, Integer unitId, YearMonth month) {
        return userId == null ? null : sum(orders(userId, unitId, month, month));
    }

    static BigDecimal sum(List<PayCommissionOrderVO> orders) {
        return PayrollCalc.money(orders.stream().map(PayCommissionOrderVO::getAmount).reduce(BigDecimal.ZERO, BigDecimal::add));
    }

    /** 这几个月计入业绩、仍没收款且暂不采购的订单（spec finance/payroll「确认工资前核对业绩与订单」） */
    List<HeldOrder> heldOrders(Long userId, Integer unitId, YearMonth from, YearMonth to) {
        List<SalesOrderDO> held = salesOrders(userId, unitId, from, to).stream()
                .filter(PurchaseHold::held).toList();
        Map<Long, OrderCostVO> costs = held.isEmpty() ? Map.of() : orderCosts.of(held);
        return held.stream().filter(o -> costs.get(o.getId()) != null)
                .map(o -> new HeldOrder(o, amount(costs.get(o.getId())))).toList();
    }

    record HeldOrder(SalesOrderDO order, BigDecimal amount) {
    }

    /** 计入金额 = 收入 − 退款 */
    private static BigDecimal amount(OrderCostVO c) {
        return c.getRevenue().subtract(c.getRefund() == null ? BigDecimal.ZERO : c.getRefund());
    }

    /** 业务员的订单：有效、非补发、销售日期在这几个月、归属该事业部（公共为不属于任何事业部的） */
    private List<SalesOrderDO> salesOrders(Long userId, Integer unitId, YearMonth from, YearMonth to) {
        return orderMapper.selectList(new LambdaQueryWrapper<SalesOrderDO>()
                .eq(SalesOrderDO::getTenantId, PiStore.tenantId())
                .eq(SalesOrderDO::getStatus, SalesConstants.SO_ACTIVE)
                .ne(SalesOrderDO::getSource, SalesConstants.SO_REPLACEMENT)
                .isNull(SalesOrderDO::getDeletedAt)
                .eq(SalesOrderDO::getOwnerId, userId)
                .eq(unitId != null, SalesOrderDO::getBusinessUnitId, unitId)
                .isNull(unitId == null, SalesOrderDO::getBusinessUnitId)
                .ge(SalesOrderDO::getSalesDate, from.atDay(1))
                .le(SalesOrderDO::getSalesDate, to.atEndOfMonth())
                .orderByAsc(SalesOrderDO::getSalesDate).orderByAsc(SalesOrderDO::getId));
    }

    private List<PayCommissionOrderVO> orders(Long userId, Integer unitId, YearMonth from, YearMonth to) {
        List<SalesOrderDO> list = salesOrders(userId, unitId, from, to);
        Map<Long, OrderCostVO> costs = orderCosts.of(list);
        return list.stream().filter(o -> costs.get(o.getId()) != null).map(o -> {
            OrderCostVO c = costs.get(o.getId());
            PayCommissionOrderVO v = new PayCommissionOrderVO();
            v.setSoId(o.getId());
            v.setSoNo(o.getSoNo());
            v.setSalesDate(o.getSalesDate());
            v.setRevenue(c.getRevenue());
            v.setRefund(c.getRefund() == null ? BigDecimal.ZERO : c.getRefund());
            v.setAmount(amount(c));
            v.setSettled(Boolean.TRUE.equals(c.getSettled()));
            return v;
        }).toList();
    }
}
