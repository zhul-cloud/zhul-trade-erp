package com.zhul.erp.modules.crm.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.common.constants.DictTypes;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.security.DataScopeResolver;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.crm.constants.OpportunityConstants;
import com.zhul.erp.modules.crm.dto.ChannelRoiVO;
import com.zhul.erp.modules.crm.dto.ChannelRoiVO.Cell;
import com.zhul.erp.modules.crm.entity.OpportunityDO;
import com.zhul.erp.modules.crm.entity.OpportunityStageDO;
import com.zhul.erp.modules.crm.repository.OpportunityMapper;
import com.zhul.erp.modules.crm.support.OpportunityStageRules;
import com.zhul.erp.modules.finance.constants.FinanceConstants;
import com.zhul.erp.modules.finance.dto.OrderCostVO;
import com.zhul.erp.modules.finance.entity.ExpenseDO;
import com.zhul.erp.modules.finance.repository.ExpenseMapper;
import com.zhul.erp.modules.finance.service.OrderCostService;
import com.zhul.erp.modules.sales.constants.SalesConstants;
import com.zhul.erp.modules.sales.entity.SalesOrderDO;
import com.zhul.erp.modules.sales.repository.SalesOrderMapper;
import com.zhul.erp.modules.system.service.DictItemService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 渠道投入产出（12-04 反馈第 7 条，openspec feedback-1204-batch3 design D5–D8）。
 * <ul>
 *   <li>投入：指定了获客渠道的有效费用单，按分摊月数平摊到每月（与经营统计同一规则：两位小数 HALF_UP，尾差在最后一个月）；
 *       平台费、营销费没指定渠道的列为「未分渠道」，只计入合计投入。投入是全公司的，不按数据权限过滤。</li>
 *   <li>商机：首次接触在这一年的商机（按数据权限），按首次接触月份归属。</li>
 *   <li>订单：这些商机的客户在首次接触起 12 个月内的销售订单（含复购，不含已取消）；客户有多条商机时，订单算下单日之前最近的一条。</li>
 *   <li>毛利与收入取订单成本明细（OrderCostService），收入扣退款。ROI = 毛利 ÷ 投入。</li>
 * </ul>
 * 只读查询，不开事务。
 */
@Service
@RequiredArgsConstructor
public class ChannelRoiService {

    public static final String UNASSIGNED = "unassigned";
    private static final int MAX_AMORTIZE = 36;
    private static final int ATTRIBUTION_MONTHS = 12;
    private static final int IN_CHUNK = 500;
    private static final List<String> MARKETING_CATEGORIES = List.of("PLATFORM", "MARKETING");

    private final OpportunityMapper opportunityMapper;
    private final ExpenseMapper expenseMapper;
    private final SalesOrderMapper orderMapper;
    private final OrderCostService orderCostService;
    private final OpportunityStageRules stageRules;
    private final DataScopeResolver dataScopeResolver;
    private final DictItemService dictItemService;

    public ChannelRoiVO of(int year) {
        if (year < 2000 || year > LocalDate.now().getYear() + 1) {
            throw new BizException("请选择正确的年份");
        }
        Integer tenantId = TenantContext.getTenantId();
        Map<Integer, String> labels = dictItemService.intLabels(DictTypes.SOURCE_CHANNEL);
        Map<String, Cell[]> byChannel = new LinkedHashMap<>();
        labels.keySet().stream().sorted().forEach(k -> byChannel.put(String.valueOf(k), months()));

        addCosts(tenantId, year, byChannel);
        List<OpportunityDO> opps = opportunities(tenantId, year);
        Map<String, String> wonCodes = wonStages();
        for (OpportunityDO o : opps) {
            Cell c = byChannel.computeIfAbsent(channelKey(o.getSourceChannel()), k -> months())[o.getFirstContactDate().getMonthValue()];
            c.setOpportunities(c.getOpportunities() + 1);
            if (Objects.equals(o.getReachedValid(), 1)) {
                c.setValid(c.getValid() + 1);
            }
            if (wonCodes.containsKey(o.getStageCode())) {
                c.setWon(c.getWon() + 1);
            }
        }
        addOrders(tenantId, year, opps, byChannel);

        ChannelRoiVO vo = new ChannelRoiVO();
        vo.setYear(year);
        Cell sum = new Cell();
        sum.setKey("total");
        sum.setLabel("合计");
        for (Map.Entry<String, Cell[]> e : byChannel.entrySet()) {
            Cell row = new Cell();
            row.setKey(e.getKey());
            row.setLabel(UNASSIGNED.equals(e.getKey()) ? "未分渠道"
                    : "0".equals(e.getKey()) ? "未设置渠道" : labels.getOrDefault(Integer.valueOf(e.getKey()), "未设置渠道"));
            List<Cell> months = new ArrayList<>(12);
            for (int m = 1; m <= 12; m++) {
                Cell c = e.getValue()[m];
                c.setMonth(m);
                finish(c);
                months.add(c);
                add(row, c);
            }
            finish(row);
            row.setMonths(months);
            add(sum, row);
            vo.getRows().add(row);
        }
        finish(sum);
        // 未分渠道放最后，其余按投入、再按商机数从多到少
        vo.getRows().sort(Comparator.comparing((Cell c) -> UNASSIGNED.equals(c.getKey()))
                .thenComparing(Cell::getCost, Comparator.reverseOrder())
                .thenComparing(Cell::getOpportunities, Comparator.reverseOrder()));
        vo.setSummary(sum);
        return vo;
    }

    /** 费用单按分摊月数平摊到这一年的各月：有获客渠道的计入渠道，平台费、营销费没指定渠道的计入未分渠道 */
    private void addCosts(Integer tenantId, int year, Map<String, Cell[]> byChannel) {
        LocalDate from = LocalDate.of(year, 1, 1);
        List<ExpenseDO> expenses = expenseMapper.selectList(new LambdaQueryWrapper<ExpenseDO>()
                .eq(ExpenseDO::getTenantId, tenantId)
                .eq(ExpenseDO::getStatus, FinanceConstants.FE_VALID)
                .isNull(ExpenseDO::getDeletedAt)
                .ge(ExpenseDO::getOccurDate, from.minusMonths(MAX_AMORTIZE - 1L).withDayOfMonth(1))
                .le(ExpenseDO::getOccurDate, LocalDate.of(year, 12, 31))
                .and(w -> w.gt(ExpenseDO::getSourceChannel, 0)
                        .or(x -> x.eq(ExpenseDO::getSourceChannel, 0).in(ExpenseDO::getCategory, MARKETING_CATEGORIES)
                                .apply("NOT EXISTS (SELECT 1 FROM fin_expense_allocation a WHERE a.expense_id = fin_expense.id AND a.deleted_at IS NULL)"))));
        for (ExpenseDO e : expenses) {
            String key = e.getSourceChannel() != null && e.getSourceChannel() > 0 ? String.valueOf(e.getSourceChannel()) : UNASSIGNED;
            Cell[] months = byChannel.computeIfAbsent(key, k -> months());
            int n = e.getAmortizeMonths() == null || e.getAmortizeMonths() < 1 ? 1 : e.getAmortizeMonths();
            BigDecimal share = e.getAmountCny().divide(BigDecimal.valueOf(n), 2, RoundingMode.HALF_UP);
            YearMonth start = YearMonth.from(e.getOccurDate());
            for (int i = 0; i < n; i++) {
                YearMonth ym = start.plusMonths(i);
                if (ym.getYear() != year) {
                    continue;
                }
                BigDecimal v = i == n - 1 ? e.getAmountCny().subtract(share.multiply(BigDecimal.valueOf(n - 1L))) : share;
                Cell c = months[ym.getMonthValue()];
                c.setCost(c.getCost().add(v));
            }
        }
    }

    /** 首次接触在这一年的商机（按数据权限） */
    private List<OpportunityDO> opportunities(Integer tenantId, int year) {
        LambdaQueryWrapper<OpportunityDO> w = new LambdaQueryWrapper<OpportunityDO>()
                .select(OpportunityDO::getId, OpportunityDO::getCustomerId, OpportunityDO::getSourceChannel,
                        OpportunityDO::getFirstContactDate, OpportunityDO::getStageCode, OpportunityDO::getReachedValid)
                .eq(OpportunityDO::getTenantId, tenantId)
                .isNull(OpportunityDO::getDeletedAt)
                .between(OpportunityDO::getFirstContactDate, LocalDate.of(year, 1, 1), LocalDate.of(year, 12, 31));
        return opportunityMapper.selectList(dataScopeResolver.current().apply(w, OpportunityDO::getOwnerId));
    }

    /**
     * 订单归属：客户首次接触起 12 个月内的订单；客户有多条商机时算下单日之前最近的一条（含下一年登记的商机，
     * 那样的订单不算进这一年）。
     */
    private void addOrders(Integer tenantId, int year, List<OpportunityDO> opps, Map<String, Cell[]> byChannel) {
        Set<Long> customers = opps.stream().map(OpportunityDO::getCustomerId).filter(Objects::nonNull).collect(Collectors.toSet());
        if (customers.isEmpty()) {
            return;
        }
        Set<Long> inYear = opps.stream().map(OpportunityDO::getId).collect(Collectors.toSet());
        LocalDate from = LocalDate.of(year, 1, 1);
        LocalDate to = LocalDate.of(year + 1, 12, 31);
        List<Long> ids = new ArrayList<>(customers);
        Map<Long, List<OpportunityDO>> candidates = new HashMap<>();
        List<SalesOrderDO> orders = new ArrayList<>();
        for (int i = 0; i < ids.size(); i += IN_CHUNK) {
            List<Long> part = ids.subList(i, Math.min(ids.size(), i + IN_CHUNK));
            opportunityMapper.selectList(new LambdaQueryWrapper<OpportunityDO>()
                            .select(OpportunityDO::getId, OpportunityDO::getCustomerId, OpportunityDO::getSourceChannel,
                                    OpportunityDO::getFirstContactDate)
                            .eq(OpportunityDO::getTenantId, tenantId)
                            .isNull(OpportunityDO::getDeletedAt)
                            .in(OpportunityDO::getCustomerId, part)
                            .between(OpportunityDO::getFirstContactDate, from, to))
                    .forEach(o -> candidates.computeIfAbsent(o.getCustomerId(), k -> new ArrayList<>()).add(o));
            orders.addAll(orderMapper.selectList(new LambdaQueryWrapper<SalesOrderDO>()
                    .eq(SalesOrderDO::getTenantId, tenantId)
                    .eq(SalesOrderDO::getStatus, SalesConstants.SO_ACTIVE)
                    .isNull(SalesOrderDO::getDeletedAt)
                    .in(SalesOrderDO::getCustomerId, part)
                    .between(SalesOrderDO::getSalesDate, from, to)));
        }
        Map<SalesOrderDO, OpportunityDO> owner = new LinkedHashMap<>();
        for (SalesOrderDO so : orders) {
            OpportunityDO o = candidates.getOrDefault(so.getCustomerId(), List.of()).stream()
                    .filter(x -> !x.getFirstContactDate().isAfter(so.getSalesDate())
                            && so.getSalesDate().isBefore(x.getFirstContactDate().plusMonths(ATTRIBUTION_MONTHS)))
                    .max(Comparator.comparing(OpportunityDO::getFirstContactDate).thenComparing(OpportunityDO::getId))
                    .orElse(null);
            if (o != null && inYear.contains(o.getId())) {
                owner.put(so, o);
            }
        }
        Map<Long, OrderCostVO> costs = owner.isEmpty() ? Map.of() : orderCostService.of(owner.keySet());
        owner.forEach((so, o) -> {
            Cell c = byChannel.computeIfAbsent(channelKey(o.getSourceChannel()), k -> months())[o.getFirstContactDate().getMonthValue()];
            c.setOrders(c.getOrders() + 1);
            OrderCostVO cost = costs.get(so.getId());
            if (cost != null) {
                c.setRevenue(c.getRevenue().add(nz(cost.getRevenue()).subtract(nz(cost.getRefund()))));
                c.setProfit(c.getProfit().add(nz(cost.getProfit())));
            }
        });
    }

    private Map<String, String> wonStages() {
        Map<String, String> out = new HashMap<>();
        for (OpportunityStageDO s : stageRules.load().byCode().values()) {
            if (s.getCategory() == OpportunityConstants.CATEGORY_WON) {
                out.put(s.getCode(), s.getName());
            }
        }
        return out;
    }

    private static String channelKey(Integer channel) {
        return channel == null || channel <= 0 ? "0" : String.valueOf(channel);
    }

    private static Cell[] months() {
        Cell[] out = new Cell[13];
        for (int i = 1; i <= 12; i++) {
            out[i] = new Cell();
        }
        return out;
    }

    private static void add(Cell to, Cell c) {
        to.setCost(to.getCost().add(c.getCost()));
        to.setOpportunities(to.getOpportunities() + c.getOpportunities());
        to.setValid(to.getValid() + c.getValid());
        to.setWon(to.getWon() + c.getWon());
        to.setOrders(to.getOrders() + c.getOrders());
        to.setRevenue(to.getRevenue().add(c.getRevenue()));
        to.setProfit(to.getProfit().add(c.getProfit()));
    }

    /** 算出毛利 − 投入、ROI（毛利 ÷ 投入）与每个商机的投入；后两者都是两位小数 HALF_UP，没有投入时为空 */
    private static void finish(Cell c) {
        c.setNet(c.getProfit().subtract(c.getCost()));
        boolean hasCost = c.getCost().signum() > 0;
        c.setRoi(hasCost ? c.getProfit().divide(c.getCost(), 2, RoundingMode.HALF_UP) : null);
        c.setCostPerOpportunity(hasCost && c.getOpportunities() > 0
                ? c.getCost().divide(BigDecimal.valueOf(c.getOpportunities()), 2, RoundingMode.HALF_UP) : null);
    }

    private static BigDecimal nz(BigDecimal v) {
        return v == null ? BigDecimal.ZERO : v;
    }
}
