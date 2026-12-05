package com.zhul.erp.modules.workbench.widget;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.framework.security.DataScopeResolver;
import com.zhul.erp.modules.finance.dto.OrderCostVO;
import com.zhul.erp.modules.finance.service.OrderCostService;
import com.zhul.erp.modules.sales.constants.SalesConstants;
import com.zhul.erp.modules.sales.entity.SalesOrderDO;
import com.zhul.erp.modules.sales.repository.SalesOrderMapper;
import com.zhul.erp.modules.sales.support.PiStore;
import com.zhul.erp.modules.workbench.dto.WidgetData;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * 每日下单（openspec feedback-1202-insights）：今天有没有下单、下了多少、大概赚多少，及每天的下单金额。
 * 柱图覆盖近 30 天与本月（月底 31 号时多一天），前端默认显示本月、可切到近 30 天（12-04 反馈第 12 条）。
 * 老板看板与业务负责人看板共用，数据按销售订单的数据范围（老板看板另按所选事业部）。
 */
@Configuration
public class DailyOrdersWidgets {

    static final int DAYS = 30;

    @Bean
    public WorkbenchWidget dailyOrdersWidget(SalesOrderMapper orders, DataScopeResolver scope, OrderCostService orderCost) {
        return W.unitWidget("daily-orders", List.of(SalesWidgets.ORDERS), unit -> {
            LocalDate today = LocalDate.now();
            int n = Math.max(DAYS, today.getDayOfMonth());
            LocalDate from = today.minusDays(n - 1L);
            // 口径同销售统计的成交订单：有效订单按销售日期计入，不含售后补发、已取消
            LambdaQueryWrapper<SalesOrderDO> w = new LambdaQueryWrapper<SalesOrderDO>()
                    .eq(SalesOrderDO::getTenantId, PiStore.tenantId())
                    .eq(SalesOrderDO::getStatus, SalesConstants.SO_ACTIVE)
                    .ne(SalesOrderDO::getSource, SalesConstants.SO_REPLACEMENT)
                    .ge(SalesOrderDO::getSalesDate, from)
                    .le(SalesOrderDO::getSalesDate, today)
                    .eq(unit != null, SalesOrderDO::getBusinessUnitId, unit)
                    .isNull(SalesOrderDO::getDeletedAt);
            scope.current().apply(w, SalesOrderDO::getOwnerId);
            List<SalesOrderDO> list = orders.selectList(w);
            // 预计毛利与订单详情「订单毛利」同一口径：采购、运费没结算时按估算成本
            Map<Long, OrderCostVO> costs = list.isEmpty() ? Map.of() : orderCost.of(list);

            Day[] days = new Day[n];
            for (int i = 0; i < n; i++) {
                days[i] = new Day();
            }
            for (SalesOrderDO o : list) {
                Day d = days[(int) (o.getSalesDate().toEpochDay() - from.toEpochDay())];
                d.count++;
                d.amount = d.amount.add(W.num(o.getTotalAmountCny()));
                OrderCostVO c = costs.get(o.getId());
                if (c != null && c.getProfit() != null) {
                    d.profit = d.profit.add(c.getProfit());
                }
            }

            Day t = days[n - 1];
            Day y = days[n - 2];
            WidgetData.Block metrics = W.metrics(
                    W.metric("今天下单", t.count, "count", null),
                    // 今天还没下单时写「昨天 N 单 · 金额」（原型 P1c），金额取下单金额的 previous
                    W.metric("昨天下单", y.count, "count", null),
                    W.compare("下单金额", money(t.amount), money(y.amount), "money", true),
                    W.metric("预计毛利", money(t.profit), "money", null),
                    W.metric("预计毛利率", rate(t), "percent", null));

            WidgetData.Bars bars = new WidgetData.Bars();
            bars.setFormat("money");
            bars.setTips(new ArrayList<>(n));
            for (int i = 0; i < n; i++) {
                LocalDate date = from.plusDays(i);
                Day d = days[i];
                String md = String.format("%02d-%02d", date.getMonthValue(), date.getDayOfMonth());
                bars.getLabels().add(i == n - 1 ? "今天" : md);
                bars.getValues().add(money(d.amount));
                String head = md + " " + date.getDayOfWeek().getDisplayName(TextStyle.SHORT, Locale.CHINA);
                bars.getTips().add(d.count == 0 ? head + " · 没有下单"
                        : head + " · " + d.count + " 单 · CNY " + BossWidgets.money(d.amount)
                        + " · 预计毛利 CNY " + BossWidgets.money(d.profit));
            }
            return W.of(metrics, W.bars(bars, null));
        });
    }

    /** 金额两位小数，HALF_UP */
    private static BigDecimal money(BigDecimal v) {
        return v.setScale(2, RoundingMode.HALF_UP);
    }

    /** 预计毛利率 = 预计毛利 / 下单金额，百分数两位小数（HALF_UP）；没有下单为空 */
    private static BigDecimal rate(Day d) {
        return d.amount.signum() == 0 ? null
                : d.profit.multiply(W.HUNDRED).divide(d.amount, 2, RoundingMode.HALF_UP);
    }

    private static final class Day {
        private int count;
        private BigDecimal amount = BigDecimal.ZERO;
        private BigDecimal profit = BigDecimal.ZERO;
    }
}
