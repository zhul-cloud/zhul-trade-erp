package com.zhul.erp.modules.finance.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.common.result.StatusCounts;
import com.zhul.erp.modules.attachment.service.AttachmentService;
import com.zhul.erp.modules.finance.constants.FinanceConstants;
import com.zhul.erp.modules.finance.dto.ExpenseVO;
import com.zhul.erp.modules.finance.dto.PayCommissionDetailVO;
import com.zhul.erp.modules.finance.dto.PayCommissionOrderVO;
import com.zhul.erp.modules.finance.dto.PayPayrollRequest;
import com.zhul.erp.modules.finance.dto.PaySheetCheckVO;
import com.zhul.erp.modules.finance.dto.PaySheetVO;
import com.zhul.erp.modules.finance.dto.PayableVO;
import com.zhul.erp.modules.finance.dto.PaymentVO;
import com.zhul.erp.modules.finance.dto.RegisterPaymentRequest;
import com.zhul.erp.modules.finance.dto.SaveExpenseRequest;
import com.zhul.erp.modules.finance.dto.SavePaySheetLineRequest;
import com.zhul.erp.modules.finance.entity.ExpenseDO;
import com.zhul.erp.modules.finance.entity.PartTimeSettlementDO;
import com.zhul.erp.modules.finance.entity.PayCommissionRuleDO;
import com.zhul.erp.modules.finance.entity.PayEmployeeDO;
import com.zhul.erp.modules.finance.entity.PayGradeDO;
import com.zhul.erp.modules.finance.entity.PayPositionDO;
import com.zhul.erp.modules.finance.entity.PaySheetDO;
import com.zhul.erp.modules.finance.entity.PaySheetLineDO;
import com.zhul.erp.modules.finance.entity.PaySheetOrderDO;
import com.zhul.erp.modules.finance.entity.PaymentDO;
import com.zhul.erp.modules.finance.repository.ExpenseMapper;
import com.zhul.erp.modules.finance.repository.PartTimeSettlementMapper;
import com.zhul.erp.modules.finance.repository.PayCommissionRuleMapper;
import com.zhul.erp.modules.finance.repository.PayEmployeeMapper;
import com.zhul.erp.modules.finance.repository.PayPositionMapper;
import com.zhul.erp.modules.finance.repository.PaySheetLineMapper;
import com.zhul.erp.modules.finance.repository.PaySheetMapper;
import com.zhul.erp.modules.finance.repository.PaySheetOrderMapper;
import com.zhul.erp.modules.finance.repository.PaymentMapper;
import com.zhul.erp.modules.finance.support.CommissionCalc;
import com.zhul.erp.modules.finance.support.PayrollCalc;
import com.zhul.erp.modules.finance.dto.SettlePaySheetRequest;
import com.zhul.erp.modules.masterdata.entity.CustomerDO;
import com.zhul.erp.modules.inquiry.support.CurrentUserResolver;
import com.zhul.erp.modules.inquiry.support.InquiryLookups;
import com.zhul.erp.modules.sales.support.PiStore;
import com.zhul.erp.modules.system.constants.DocumentType;
import com.zhul.erp.modules.system.doclog.DocLogs;
import com.zhul.erp.modules.system.doclog.DocRefVO;
import com.zhul.erp.modules.system.entity.BankAccountDO;
import com.zhul.erp.modules.system.repository.BankAccountMapper;
import com.zhul.erp.modules.system.service.BankAccountService;
import com.zhul.erp.modules.system.service.BusinessUnitService;
import com.zhul.erp.modules.system.service.DocumentNumberService;
import com.zhul.erp.modules.system.service.LogService;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.BeanUtils;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * 工资表（spec finance/payroll）：新建带出、逐行计算、确认工资时生成费用单与应付单、撤销确认、逐人发放。
 * 每个写操作先锁工资表行；确认、撤销、发放与费用单、付款单在同一事务。
 * 单据日志、操作日志都不写个人金额。
 */
@Service
@RequiredArgsConstructor
public class PaySheetService {

    private static final String MENU = "工资管理";
    private static final String CATEGORY_SALARY = "SALARY";
    static final String PAYEE = "员工工资";
    private static final int MAX_PAGE_SIZE = 200;
    private static final int PART_TIME = 2;
    private static final Map<Integer, String> CHANNELS = Map.of(1, "支付宝", 2, "微信", 3, "银行卡");

    private final PaySheetMapper sheetMapper;
    private final PaySheetLineMapper lineMapper;
    private final PaySheetOrderMapper orderMapper;
    private final PayEmployeeMapper employeeMapper;
    private final PayPositionMapper positionMapper;
    private final PayCommissionRuleMapper ruleMapper;
    private final ExpenseMapper expenseMapper;
    private final PartTimeSettlementMapper partTimeMapper;
    private final PaymentMapper paymentMapper;
    private final BankAccountMapper bankAccountMapper;
    private final PayrollSetupService setup;
    private final PayrollCommissionService commissions;
    private final PayrollLinks links;
    private final PayrollScope scope;
    private final BusinessUnitService units;
    private final ExpenseService expenses;
    private final PaymentService payments;
    private final PayableQueryService payables;
    private final PayableSyncService payableSync;
    private final AttachmentService attachments;
    private final DocumentNumberService numbers;
    private final DocLogs docLogs;
    private final LogService logService;
    private final InquiryLookups lookups;
    private final CurrentUserResolver currentUser;

    // ---------------------------------------------------------------- 查询

    /** unit：事业部；-1 为公共，null 为全部可看的 */
    public PageResult<PaySheetVO> page(String monthFrom, String monthTo, Integer unit, Integer status, Integer page, Integer pageSize) {
        PayrollScope.Range range = scope.current();
        Map<Integer, Long> counts = StatusCounts.of(sheetMapper, filtered(range, monthFrom, monthTo, unit), PaySheetDO::getStatus);
        int size = pageSize == null ? 20 : Math.min(Math.max(pageSize, 1), MAX_PAGE_SIZE);
        Page<PaySheetDO> p = sheetMapper.selectPage(new Page<>(page == null ? 1 : Math.max(page, 1), size),
                filtered(range, monthFrom, monthTo, unit).eq(status != null, PaySheetDO::getStatus, status)
                        .orderByDesc(PaySheetDO::getUpdateTime).orderByDesc(PaySheetDO::getId));
        Map<Integer, String> names = units.names();
        return PageResult.of(p.getTotal(), p.getRecords().stream().map(s -> head(s, names)).toList()).withStatusCounts(counts);
    }

    private static LambdaQueryWrapper<PaySheetDO> filtered(PayrollScope.Range range, String from, String to, Integer unit) {
        LambdaQueryWrapper<PaySheetDO> w = new LambdaQueryWrapper<PaySheetDO>().isNull(PaySheetDO::getDeletedAt)
                .ge(StringUtils.hasText(from), PaySheetDO::getPayMonth, from)
                .le(StringUtils.hasText(to), PaySheetDO::getPayMonth, to);
        if (!range.all()) {
            w.in(PaySheetDO::getBusinessUnitId, range.ids().isEmpty() ? List.of(0) : range.ids());
        }
        if (unit != null && unit == -1) {
            w.isNull(PaySheetDO::getBusinessUnitId);
        } else if (unit != null) {
            w.eq(PaySheetDO::getBusinessUnitId, unit);
        }
        return w;
    }

    public PaySheetVO detail(Long id) {
        PaySheetDO s = require(id);
        List<PaySheetLineDO> lines = links.lines(id);
        PaySheetVO vo = head(s, units.names());
        vo.setQuarterEnd(PayrollCommissionService.quarterEnd(YearMonth.parse(s.getPayMonth())));
        vo.setCompanyMargin(s.getCompanyMargin());
        lines.stream().map(PaySheetLineDO::getCommissionRuleId).filter(Objects::nonNull).findFirst()
                .ifPresent(ruleId -> vo.setCommissionRule(setup.toDto(ruleMapper.selectById(ruleId))));
        vo.setWithheldPaymentId(s.getWithheldPaymentId());
        vo.setSettledByName(s.getSettledBy() == null ? null : lookups.userNames(List.of(s.getSettledBy())).get(s.getSettledBy()));
        Set<Long> paymentIds = Stream.concat(lines.stream().map(PaySheetLineDO::getPaymentId), Stream.of(s.getWithheldPaymentId()))
                .filter(Objects::nonNull).collect(Collectors.toCollection(TreeSet::new));
        Map<Long, PaymentDO> paid = new HashMap<>();
        if (!paymentIds.isEmpty()) {
            paymentMapper.selectBatchIds(paymentIds).forEach(p -> paid.put(p.getId(), p));
        }
        Map<Long, PayEmployeeDO> people = employees(lines);
        vo.setLines(lines.stream().map(l -> line(l, paid.get(l.getPaymentId()), people.get(l.getEmployeeId()))).toList());
        vo.setAttachments(attachments.listOf(AttachmentService.PAY_SHEET, id));
        List<DocRefVO> related = new ArrayList<>();
        if (s.getExpenseId() != null) {
            ExpenseVO e = expenses.detail(s.getExpenseId());
            related.add(new DocRefVO(DocumentType.FE.name(), e.getId(), e.getExpenseNo(), null, null));
            PayableVO ap = payables.bySource(FinanceConstants.SOURCE_EXPENSE, e.getId());
            if (ap != null) {
                related.add(new DocRefVO(DocumentType.AP.name(), ap.getId(), ap.getPayableNo(), null, null));
            }
        }
        paid.values().stream().sorted(Comparator.comparing(PaymentDO::getId))
                .forEach(p -> related.add(new DocRefVO(DocumentType.PY.name(), p.getId(), p.getPaymentNo(), null, null)));
        vo.setRelated(related);
        vo.setLogs(docLogs.list(DocumentType.GZ, id));
        return vo;
    }

    private Map<Long, PayEmployeeDO> employees(List<PaySheetLineDO> lines) {
        Set<Long> ids = lines.stream().map(PaySheetLineDO::getEmployeeId).collect(Collectors.toSet());
        return ids.isEmpty() ? Map.of() : employeeMapper.selectBatchIds(ids).stream()
                .collect(Collectors.toMap(PayEmployeeDO::getId, Function.identity()));
    }

    private static PaySheetVO head(PaySheetDO s, Map<Integer, String> unitNames) {
        PaySheetVO v = new PaySheetVO();
        BeanUtils.copyProperties(s, v);
        v.setBusinessUnitName(unitName(s, unitNames));
        v.setPlannedPayDate(PayrollLinks.plannedPayDate(YearMonth.parse(s.getPayMonth())));
        return v;
    }

    private static PaySheetVO.Line line(PaySheetLineDO l, PaymentDO p, PayEmployeeDO e) {
        PaySheetVO.Line v = new PaySheetVO.Line();
        BeanUtils.copyProperties(l, v);
        if (p != null) {
            v.setPaymentNo(p.getPaymentNo());
            v.setPayAccount(p.getPayerAccount());
        }
        if (e != null) {
            v.setPayee(CHANNELS.get(e.getPayeeChannel()) + " **** " + e.getPayeeAccountTail());
        }
        return v;
    }

    static String unitName(PaySheetDO s, Map<Integer, String> names) {
        return s.getBusinessUnitId() == null ? PayrollScope.PUBLIC : names.getOrDefault(s.getBusinessUnitId(), "");
    }

    /** 当前用户能看的工资表；看不了的与不存在的提示相同 */
    PaySheetDO require(Long id) {
        return visible(id == null ? null : sheetMapper.selectById(id));
    }

    private PaySheetDO visible(PaySheetDO s) {
        if (s == null || s.getDeletedAt() != null || !scope.current().sees(s.getBusinessUnitId())) {
            throw new BizException("工资表不存在或无权查看");
        }
        return s;
    }

    private PaySheetDO lockVisible(Long id) {
        return visible(links.lock(id));
    }

    private PaySheetDO lockDraft(Long id) {
        PaySheetDO s = lockVisible(id);
        if (s.getStatus() != PayrollLinks.DRAFT) {
            throw new BizException(s.getStatus() == PayrollLinks.VOIDED ? "工资表已作废" : "工资表已确认，不能修改");
        }
        return s;
    }

    /** 某一行的提成详情：读取计算时保存的订单，不随订单变化 */
    public PayCommissionDetailVO commissionDetail(Long id, Long lineId) {
        PaySheetDO s = require(id);
        PaySheetLineDO l = lineOf(links.lines(id), lineId);
        if (l.getSysSales() == null) {
            throw new BizException("这一行没有季度提成");
        }
        YearMonth month = YearMonth.parse(s.getPayMonth());
        List<PayCommissionOrderVO> orders = savedOrders(lineId);
        // 上线前算好的没有保存明细：有订单却没有留底，按现在的订单显示
        boolean live = orders.isEmpty() && l.getOrderCount() > 0;
        if (live) {
            Long userId = employeeMapper.selectById(l.getEmployeeId()).getUserId();
            orders = userId == null ? List.of() : commissions.quarterOrders(userId, s.getBusinessUnitId(), month);
        }
        CommissionCalc.Rule rule = ruleOf(l);
        CommissionCalc.Tier tier = CommissionCalc.tierOf(l.getSales(), rule);
        CommissionCalc.Out out = CommissionCalc.of(l.getSales(), l.getMargin(), l.getEmploymentType() == PART_TIME, rule);
        PayCommissionDetailVO v = new PayCommissionDetailVO();
        BeanUtils.copyProperties(l, v);
        v.setSalesFrom(tier.from());
        v.setSalesTo(tier.to());
        v.setTierRate(out.tierRate());
        v.setCut(out.cut());
        v.setRuleRate(out.rate());
        v.setMarginThreshold(rule.threshold());
        v.setSysMargin(s.getCompanyMargin());
        v.setNote(l.getCommissionNote());
        v.setLive(live);
        List<PayCommissionDetailVO.Month> months = new ArrayList<>(3);
        for (int i = 2; i >= 0; i--) {
            YearMonth m = month.minusMonths(i);
            PayCommissionDetailVO.Month x = new PayCommissionDetailVO.Month();
            x.setMonth(m.toString());
            x.setOrders(orders.stream().filter(o -> YearMonth.from(o.getSalesDate()).equals(m)).toList());
            x.setSales(PayrollCommissionService.sum(x.getOrders()));
            months.add(x);
        }
        List<BigDecimal> split = CommissionCalc.split(months.stream().map(PayCommissionDetailVO.Month::getSales).toList(),
                l.getSales(), l.getRate(), l.getCommission());
        for (int i = 0; i < months.size(); i++) {
            months.get(i).setCommission(split.get(i));
        }
        v.setMonths(months);
        BigDecimal salesGap = l.getSales().subtract(PayrollCommissionService.sum(orders));
        if (salesGap.signum() != 0) {
            v.setAdjustSales(salesGap);
            v.setAdjustCommission(l.getCommission().subtract(split.stream().reduce(BigDecimal.ZERO, BigDecimal::add)));
        }
        return v;
    }

    private List<PayCommissionOrderVO> savedOrders(Long lineId) {
        return orderMapper.selectList(new LambdaQueryWrapper<PaySheetOrderDO>().eq(PaySheetOrderDO::getLineId, lineId)
                .isNull(PaySheetOrderDO::getDeletedAt).orderByAsc(PaySheetOrderDO::getSalesDate).orderByAsc(PaySheetOrderDO::getSoId))
                .stream().map(o -> {
                    PayCommissionOrderVO v = new PayCommissionOrderVO();
                    BeanUtils.copyProperties(o, v, "settled");
                    v.setSettled(o.getSettled() == 1);
                    return v;
                }).toList();
    }

    /** 保存计入提成的订单，替换上一次的 */
    private void saveOrders(PaySheetLineDO l, List<PayCommissionOrderVO> orders) {
        orderMapper.update(null, new LambdaUpdateWrapper<PaySheetOrderDO>().eq(PaySheetOrderDO::getLineId, l.getId())
                .isNull(PaySheetOrderDO::getDeletedAt).set(PaySheetOrderDO::getDeletedAt, LocalDateTime.now())
                .set(PaySheetOrderDO::getUpdateTime, LocalDateTime.now()));
        for (PayCommissionOrderVO o : orders) {
            PaySheetOrderDO d = new PaySheetOrderDO();
            BeanUtils.copyProperties(o, d, "settled");
            d.setTenantId(l.getTenantId());
            d.setLineId(l.getId());
            d.setSettled(Boolean.TRUE.equals(o.getSettled()) ? 1 : 0);
            orderMapper.insert(d);
        }
    }

    // ---------------------------------------------------------------- 新建与修改

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public PaySheetVO create(Integer unitId, String payMonth) {
        YearMonth month = YearMonth.parse(payMonth);
        if (month.isAfter(YearMonth.now())) {
            throw new BizException("不能新建以后月份的工资表");
        }
        if (!scope.current().sees(unitId)) {
            throw new BizException("无权维护该事业部的工资表");
        }
        if (unitId != null) {
            units.require(unitId);
        }
        if (sheetMapper.selectCount(ofMonth(unitId, payMonth)) > 0) {
            throw exists();
        }
        List<PayPositionDO> positions = onDuty(unitId, month);
        if (positions.isEmpty()) {
            throw new BizException("这个月没有在岗的员工，请先在「薪资档案」建立岗位");
        }
        PaySheetDO last = sheetMapper.selectOne(ofMonth(unitId, month.minusMonths(1).toString()).last("LIMIT 1"));
        PaySheetDO s = new PaySheetDO();
        s.setTenantId(PiStore.tenantId());
        s.setSheetNo(numbers.next(DocumentType.GZ));
        s.setBusinessUnitId(unitId);
        s.setPayMonth(payMonth);
        s.setDueDays(last == null ? workdays(month) : last.getDueDays());
        s.setCurrencyCode("CNY");
        s.setStatus(PayrollLinks.DRAFT);
        try {
            sheetMapper.insert(s);
        } catch (DuplicateKeyException e) {
            throw new BizException(exists().getMessage(), e);
        }
        Map<Long, PayGradeDO> grades = setup.gradeMap();
        Map<Long, PayEmployeeDO> people = employeeMapper.selectBatchIds(positions.stream().map(PayPositionDO::getEmployeeId).distinct().toList())
                .stream().collect(Collectors.toMap(PayEmployeeDO::getId, Function.identity()));
        for (PayPositionDO p : positions) {
            PaySheetLineDO l = newLine(s, p, people.get(p.getEmployeeId()), grades.get(p.getGradeId()));
            calc(l);
            lineMapper.insert(l);
        }
        recalculate(s);
        docLogs.add(DocumentType.GZ, s.getId(), "新建", "带出 " + positions.size() + " 人");
        log("新建工资表", s, Map.of("people", positions.size()));
        return detail(s.getId());
    }

    private static BizException exists() {
        return new BizException("这个月的工资表已存在");
    }

    private static LambdaQueryWrapper<PaySheetDO> ofMonth(Integer unitId, String month) {
        return new LambdaQueryWrapper<PaySheetDO>().eq(PaySheetDO::getPayMonth, month)
                .eq(unitId != null, PaySheetDO::getBusinessUnitId, unitId)
                .isNull(unitId == null, PaySheetDO::getBusinessUnitId)
                .ne(PaySheetDO::getStatus, PayrollLinks.VOIDED).isNull(PaySheetDO::getDeletedAt);
    }

    /** 该月在岗的岗位：岗位月份包含该月，员工已入职、没有在更早的月份离职 */
    private List<PayPositionDO> onDuty(Integer unitId, YearMonth month) {
        String m = month.toString();
        List<PayPositionDO> list = positionMapper.selectList(new LambdaQueryWrapper<PayPositionDO>()
                .eq(unitId != null, PayPositionDO::getBusinessUnitId, unitId)
                .isNull(unitId == null, PayPositionDO::getBusinessUnitId)
                .isNull(PayPositionDO::getDeletedAt)
                .le(PayPositionDO::getStartMonth, m)
                .and(w -> w.isNull(PayPositionDO::getEndMonth).or().ge(PayPositionDO::getEndMonth, m))
                .orderByAsc(PayPositionDO::getId));
        if (list.isEmpty()) {
            return list;
        }
        Set<Long> active = employeeMapper.selectBatchIds(list.stream().map(PayPositionDO::getEmployeeId).distinct().toList()).stream()
                .filter(e -> e.getDeletedAt() == null && !e.getHireDate().isAfter(month.atEndOfMonth())
                        && (e.getLeaveDate() == null || !e.getLeaveDate().isBefore(month.atDay(1))))
                .map(PayEmployeeDO::getId).collect(Collectors.toSet());
        return list.stream().filter(p -> active.contains(p.getEmployeeId())).toList();
    }

    /** 当月周一至周五的天数（不含法定节假日调整，可在工资表里改） */
    static BigDecimal workdays(YearMonth month) {
        long n = month.atDay(1).datesUntil(month.atEndOfMonth().plusDays(1))
                .filter(d -> d.getDayOfWeek() != DayOfWeek.SATURDAY && d.getDayOfWeek() != DayOfWeek.SUNDAY).count();
        return BigDecimal.valueOf(n);
    }

    private static PaySheetLineDO newLine(PaySheetDO s, PayPositionDO p, PayEmployeeDO e, PayGradeDO g) {
        boolean fixed = p.getPayMode() == PayrollSetupService.FIXED;
        PaySheetLineDO l = new PaySheetLineDO();
        l.setTenantId(s.getTenantId());
        l.setSheetId(s.getId());
        l.setEmployeeId(e.getId());
        l.setPositionId(p.getId());
        l.setEmployeeName(e.getName());
        l.setEmploymentType(e.getEmploymentType());
        l.setGradeCode(g.getCode());
        l.setGradeName(g.getName());
        l.setPayMode(p.getPayMode());
        l.setFixedWage(p.getFixedWage());
        l.setBaseWage(fixed ? BigDecimal.ZERO : PayrollSetupService.or(p.getBaseWage(), g.getBaseWage()));
        l.setManageAllowance(fixed ? BigDecimal.ZERO : PayrollSetupService.or(p.getManageAllowance(), g.getManageAllowance()));
        l.setOvertimeAllowance(fixed ? BigDecimal.ZERO : PayrollSetupService.or(p.getOvertimeAllowance(), g.getOvertimeAllowance()));
        l.setSeniorityAllowance(fixed ? BigDecimal.ZERO : PayrollSetupService.or(p.getSeniorityAllowance(), g.getSeniorityAllowance()));
        l.setSecrecyWage(fixed ? BigDecimal.ZERO : PayrollSetupService.or(p.getSecrecyWage(), g.getSecrecyWage()));
        l.setFullAttendance(fixed ? BigDecimal.ZERO : PayrollSetupService.or(p.getFullAttendance(), g.getFullAttendance()));
        l.setPerformance(BigDecimal.ZERO);
        l.setPerformanceManual(0);
        l.setPerformanceCap(fixed ? BigDecimal.ZERO : g.getPerformanceCap());
        l.setCommissionEnabled(p.getCommissionEnabled());
        l.setOrderCount(0);
        l.setUnsettledCount(0);
        l.setUnsettledAmount(BigDecimal.ZERO);
        l.setCommissionNote("");
        l.setCommission(BigDecimal.ZERO);
        l.setOtherPay(BigDecimal.ZERO);
        l.setOtherPayNote("");
        l.setDueDays(s.getDueDays());
        l.setActualDays(s.getDueDays());
        l.setAbsenceManual(0);
        l.setAbsenceNote("");
        l.setAbsence(BigDecimal.ZERO);
        l.setOtherDeduct(BigDecimal.ZERO);
        l.setOtherDeductNote("");
        l.setSocial(BigDecimal.ZERO);
        l.setHousingFund(BigDecimal.ZERO);
        l.setTax(BigDecimal.ZERO);
        return l;
    }

    /** 按各项输入重算一行（不重新取提成依据） */
    private static void calc(PaySheetLineDO l) {
        BigDecimal wage = l.getPayMode() == PayrollSetupService.FIXED ? l.getFixedWage()
                : Stream.of(l.getBaseWage(), l.getManageAllowance(), l.getOvertimeAllowance(), l.getSeniorityAllowance(),
                l.getSecrecyWage(), l.getFullAttendance(), l.getPerformance()).reduce(BigDecimal.ZERO, BigDecimal::add);
        PayrollCalc.checkDays(l.getDueDays(), l.getActualDays());
        PayrollCalc.Out o = PayrollCalc.line(new PayrollCalc.In(wage, l.getCommission(), l.getOtherPay(), l.getDueDays(), l.getActualDays(),
                l.getAbsenceManual() == 1 ? l.getAbsence() : null, l.getOtherDeduct(), l.getSocial(), l.getHousingFund(), l.getTax()));
        l.setWage(o.wage());
        l.setGross(o.gross());
        l.setAbsence(o.absence());
        l.setDeduct(o.deduct());
        l.setNet(o.net());
    }

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public PaySheetVO saveLine(Long id, Long lineId, SavePaySheetLineRequest req) {
        PaySheetDO s = lockDraft(id);
        List<PaySheetLineDO> lines = links.lines(id);
        PaySheetLineDO l = lineOf(lines, lineId);
        if (l.getPayMode() == PayrollSetupService.FIXED) {
            l.setFixedWage(PayrollCalc.money(req.getFixedWage()));
        } else {
            l.setBaseWage(PayrollCalc.money(req.getBaseWage()));
            l.setManageAllowance(PayrollCalc.money(req.getManageAllowance()));
            l.setOvertimeAllowance(PayrollCalc.money(req.getOvertimeAllowance()));
            l.setSeniorityAllowance(PayrollCalc.money(req.getSeniorityAllowance()));
            l.setSecrecyWage(PayrollCalc.money(req.getSecrecyWage()));
            l.setFullAttendance(PayrollCalc.money(req.getFullAttendance()));
            BigDecimal auto = sysPerformance(l);
            BigDecimal performance = req.getPerformance() == null ? auto : PayrollCalc.money(req.getPerformance());
            // 上线前的草稿还没有系统判断：绩效没改就不动「手工改过」的标记，留给重新计算
            if (l.getPerformanceSys() != null || performance.compareTo(l.getPerformance()) != 0) {
                l.setPerformanceManual(performance.compareTo(auto) == 0 ? 0 : 1);
            }
            l.setPerformance(performance);
        }
        l.setOtherPay(PayrollCalc.money(req.getOtherPay()));
        l.setOtherPayNote(note(req.getOtherPayNote(), l.getOtherPay().signum() != 0, "请写明其他应发的原因"));
        l.setDueDays(req.getDueDays());
        l.setActualDays(req.getActualDays());
        l.setAbsenceManual(req.getAbsence() == null ? 0 : 1);
        l.setAbsence(PayrollCalc.money(req.getAbsence()));
        l.setAbsenceNote(note(req.getAbsenceNote(), req.getAbsence() != null, "请写明改缺勤扣款的原因"));
        l.setOtherDeduct(PayrollCalc.money(req.getOtherDeduct()));
        l.setOtherDeductNote(note(req.getOtherDeductNote(), l.getOtherDeduct().signum() != 0, "请写明扣款原因"));
        l.setSocial(PayrollCalc.money(req.getSocial()));
        l.setHousingFund(PayrollCalc.money(req.getHousingFund()));
        l.setTax(PayrollCalc.money(req.getTax()));
        if (l.getSysSales() != null) {
            applyCommission(l, s.getCompanyMargin(), req.getSales(), req.getMargin(), req.getRate(), ruleOf(l));
            l.setCommissionNote(note(req.getCommissionNote(), overridden(req), "请写明修改原因"));
        }
        calc(l);
        lineMapper.updateById(l);
        refreshTotals(s, lines);
        docLogs.add(DocumentType.GZ, id, "修改", l.getEmployeeName());
        return detail(id);
    }

    /** 按系统判断应发的绩效奖金：达标发满上限，不达标为 0；还没判断过按达标 */
    private static BigDecimal sysPerformance(PaySheetLineDO l) {
        return Objects.equals(l.getPerformanceSys(), 0) ? PayrollCalc.money(null) : l.getPerformanceCap();
    }

    private static boolean overridden(SavePaySheetLineRequest r) {
        return r.getSales() != null || r.getMargin() != null || r.getRate() != null;
    }

    /** 说明：需要时必填；不需要时清空 */
    private static String note(String text, boolean needed, String message) {
        if (!needed) {
            return "";
        }
        if (!StringUtils.hasText(text)) {
            throw new BizException(message);
        }
        return text.trim();
    }

    /** 改整张表的应到天数：跟随整表天数的人一起改，已缺勤的天数不变 */
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public PaySheetVO setDueDays(Long id, BigDecimal dueDays) {
        PaySheetDO s = lockDraft(id);
        PayrollCalc.checkDays(dueDays, BigDecimal.ZERO);
        if (dueDays.compareTo(BigDecimal.valueOf(31)) > 0) {
            throw new BizException("应到天数不能超过 31 天");
        }
        List<PaySheetLineDO> lines = links.lines(id);
        for (PaySheetLineDO l : lines) {
            if (l.getDueDays().compareTo(s.getDueDays()) == 0) {
                BigDecimal absent = l.getDueDays().subtract(l.getActualDays());
                l.setDueDays(dueDays);
                l.setActualDays(dueDays.subtract(absent).max(BigDecimal.ZERO));
                calc(l);
                lineMapper.updateById(l);
            }
        }
        docLogs.add(DocumentType.GZ, id, "改应到天数", plain(s.getDueDays()) + " → " + plain(dueDays) + " 天");
        s.setDueDays(dueDays);
        refreshTotals(s, lines);
        return detail(id);
    }

    private static String plain(BigDecimal v) {
        return v.stripTrailingZeros().toPlainString();
    }

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public PaySheetVO recalculate(Long id) {
        PaySheetDO s = lockDraft(id);
        recalculate(s);
        docLogs.add(DocumentType.GZ, id, "重新计算", "按最新的订单和成本重算");
        return detail(id);
    }

    /** 重新判断绩效、取提成依据并重算；手工改过的绩效、销售额、利润点、比例保留，只更新系统值 */
    private void recalculate(PaySheetDO s) {
        List<PaySheetLineDO> lines = links.lines(s.getId());
        YearMonth month = YearMonth.parse(s.getPayMonth());
        judgePerformance(s, lines, month);
        // 先写合计：本表的应发（含绩效）要计入公司利润点
        refreshTotals(s, lines);
        if (PayrollCommissionService.quarterEnd(month) && lines.stream().anyMatch(l -> l.getCommissionEnabled() == 1)) {
            PayCommissionRuleDO ruleRow = setup.ruleOf(PayrollCommissionService.quarter(month));
            CommissionCalc.Rule rule = setup.calcRule(ruleRow);
            BigDecimal oldMargin = s.getCompanyMargin();
            BigDecimal margin = commissions.companyMargin(month);
            Map<Long, PayEmployeeDO> people = employees(lines);
            for (PaySheetLineDO l : lines) {
                Long userId = people.get(l.getEmployeeId()).getUserId();
                if (l.getCommissionEnabled() != 1 || userId == null) {
                    continue;
                }
                boolean first = l.getSysSales() == null;
                BigDecimal sales = first || l.getSales().compareTo(l.getSysSales()) == 0 ? null : l.getSales();
                BigDecimal ownMargin = first || oldMargin == null || l.getMargin().compareTo(oldMargin) == 0 ? null : l.getMargin();
                BigDecimal rate = first || l.getRate().compareTo(rate(l.getSales(), l.getMargin(), l, ruleOf(l))) == 0 ? null : l.getRate();
                List<PayCommissionOrderVO> orders = commissions.quarterOrders(userId, s.getBusinessUnitId(), month);
                List<PayCommissionOrderVO> open = orders.stream().filter(o -> !o.getSettled()).toList();
                l.setCommissionRuleId(ruleRow.getId());
                l.setSysSales(PayrollCommissionService.sum(orders));
                l.setOrderCount(orders.size());
                l.setUnsettledCount(open.size());
                l.setUnsettledAmount(PayrollCommissionService.sum(open));
                saveOrders(l, orders);
                applyCommission(l, margin, sales, ownMargin, rate, rule);
                calc(l);
                lineMapper.updateById(l);
            }
            s.setCompanyMargin(margin);
        }
        refreshTotals(s, lines);
    }

    /** 绩效达标：当月业绩 ÷ 月业绩目标 ≥ 达标线（spec finance/payroll「绩效达标」）；固定总额和没有绩效上限的不判断 */
    private void judgePerformance(PaySheetDO s, List<PaySheetLineDO> lines, YearMonth month) {
        List<PaySheetLineDO> rows = lines.stream().filter(PaySheetService::hasPerformance).toList();
        if (rows.isEmpty()) {
            return;
        }
        BigDecimal standard = setup.performanceLine();
        Map<Long, PayEmployeeDO> people = employees(rows);
        Map<Long, PayGradeDO> grades = setup.gradeMap();
        Map<Long, PayPositionDO> positions = positionMapper.selectBatchIds(rows.stream().map(PaySheetLineDO::getPositionId).toList())
                .stream().collect(Collectors.toMap(PayPositionDO::getId, Function.identity()));
        for (PaySheetLineDO l : rows) {
            PayPositionDO p = positions.get(l.getPositionId());
            l.setMonthSales(commissions.monthSales(people.get(l.getEmployeeId()).getUserId(), s.getBusinessUnitId(), month));
            l.setMonthTarget(PayrollSetupService.or(p.getMonthlyTarget(), grades.get(p.getGradeId()).getMonthlyTarget()));
            l.setPerformanceLine(standard);
            l.setPerformanceSys(PayrollCalc.performanceMet(l.getMonthSales(), l.getMonthTarget(), standard) ? 1 : 0);
            if (l.getPerformanceManual() != 1) {
                l.setPerformance(sysPerformance(l));
            }
            calc(l);
            lineMapper.updateById(l);
        }
    }

    private static boolean hasPerformance(PaySheetLineDO l) {
        return l.getPayMode() == PayrollSetupService.BY_GRADE && l.getPerformanceCap().signum() > 0;
    }

    /** 采用的值：为空取系统值；比例为空按采用的销售额和利润点套规则 */
    private static void applyCommission(PaySheetLineDO l, BigDecimal companyMargin, BigDecimal sales, BigDecimal margin, BigDecimal rate,
                                        CommissionCalc.Rule rule) {
        l.setSysRate(rate(l.getSysSales(), companyMargin, l, rule));
        l.setSales(sales == null ? l.getSysSales() : PayrollCalc.money(sales));
        l.setMargin(margin == null ? companyMargin : margin);
        l.setRate(rate == null ? rate(l.getSales(), l.getMargin(), l, rule) : rate);
        l.setCommission(CommissionCalc.commission(l.getSales(), l.getRate()));
    }

    private static BigDecimal rate(BigDecimal sales, BigDecimal margin, PaySheetLineDO l, CommissionCalc.Rule rule) {
        return CommissionCalc.of(sales, margin, l.getEmploymentType() == PART_TIME, rule).rate();
    }

    /** 这一行采用的规则版本（可能已被新版本替换，仍按当时的） */
    private CommissionCalc.Rule ruleOf(PaySheetLineDO l) {
        return setup.calcRule(ruleMapper.selectById(l.getCommissionRuleId()));
    }

    private void refreshTotals(PaySheetDO s, List<PaySheetLineDO> lines) {
        s.setHeadcount(lines.size());
        s.setWageTotal(total(lines, PaySheetLineDO::getWage));
        s.setCommissionTotal(total(lines, PaySheetLineDO::getCommission));
        s.setGrossTotal(total(lines, PaySheetLineDO::getGross));
        s.setDeductTotal(total(lines, PaySheetLineDO::getDeduct));
        s.setWithheldTotal(total(lines, l -> l.getSocial().add(l.getHousingFund()).add(l.getTax())));
        s.setNetTotal(total(lines, PaySheetLineDO::getNet));
        s.setPaidTotal(BigDecimal.ZERO);
        sheetMapper.updateById(s);
    }

    private static BigDecimal total(List<PaySheetLineDO> lines, Function<PaySheetLineDO, BigDecimal> f) {
        return PayrollCalc.money(lines.stream().map(f).reduce(BigDecimal.ZERO, BigDecimal::add));
    }

    static PaySheetLineDO lineOf(List<PaySheetLineDO> lines, Long lineId) {
        return lines.stream().filter(l -> l.getId().equals(lineId)).findFirst()
                .orElseThrow(() -> new BizException("工资明细不存在，请刷新后重试"));
    }

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public PaySheetVO voidSheet(Long id, String reason) {
        PaySheetDO s = lockDraft(id);
        s.setStatus(PayrollLinks.VOIDED);
        s.setVoidReason(reason.trim());
        sheetMapper.updateById(s);
        docLogs.add(DocumentType.GZ, id, "作废", reason.trim());
        log("作废工资表", s, Map.of("reason", reason.trim()));
        return detail(id);
    }

    // ---------------------------------------------------------------- 确认工资

    /** 确认工资前的检查，确认框展示；确认时服务端再查一遍 */
    public PaySheetCheckVO check(Long id) {
        PaySheetDO s = require(id);
        return check(s, links.lines(id));
    }

    private PaySheetCheckVO check(PaySheetDO s, List<PaySheetLineDO> lines) {
        List<String> blockers = new ArrayList<>();
        YearMonth month = YearMonth.parse(s.getPayMonth());
        if (s.getStatus() != PayrollLinks.DRAFT) {
            blockers.add(s.getStatus() == PayrollLinks.VOIDED ? "工资表已作废" : "工资表已确认");
        }
        if (LocalDate.now().isBefore(month.atEndOfMonth())) {
            blockers.add(s.getPayMonth() + " 还没过完，" + month.atEndOfMonth().toString().substring(5) + " 起可以确认工资");
        }
        lines.stream().filter(l -> l.getNet().signum() < 0)
                .forEach(l -> blockers.add(l.getEmployeeName() + " 的实发小于 0，请先调整"));
        if (s.getNetTotal().add(s.getWithheldTotal()).signum() <= 0) {
            blockers.add("工资合计为 0，不能确认工资");
        }
        List<ExpenseDO> manual = manualExpenses(s, month);
        if (!manual.isEmpty()) {
            blockers.add(s.getPayMonth() + " 已有手工登记的人员工资，请先作废，避免重复计入成本");
        }
        List<String> notices = new ArrayList<>();
        Map<Long, PayEmployeeDO> people = employees(lines);
        for (PaySheetLineDO l : lines) {
            if (s.getStatus() == PayrollLinks.DRAFT && salesChanged(s, l, people.get(l.getEmployeeId()).getUserId(), month)) {
                notices.add(l.getEmployeeName() + " 的业绩有变化，建议先重新计算");
            }
            if (l.getUnsettledCount() > 0) {
                notices.add(l.getEmployeeName() + " 的提成含 " + l.getUnsettledCount() + " 张未结算订单，确认工资后不再重算");
            }
            if (l.getPayMode() == PayrollSetupService.BY_GRADE && l.getPerformance().compareTo(l.getPerformanceCap()) > 0) {
                notices.add(l.getEmployeeName() + " 的绩效奖金超过职级上限");
            }
        }
        PaySheetCheckVO vo = new PaySheetCheckVO();
        vo.setUnpaidOrders(s.getStatus() == PayrollLinks.DRAFT ? unpaidOrders(s, lines, people, month) : List.of());
        vo.setBlockers(blockers);
        vo.setNotices(notices);
        vo.setExpenses(manual.stream().map(e -> new PaySheetCheckVO.Expense(e.getId(), e.getExpenseNo(), e.getName(), e.getOccurDate(),
                e.getAmountCny())).toList());
        PaySheetDO last = sheetMapper.selectOne(ofMonth(s.getBusinessUnitId(), month.minusMonths(1).toString()).last("LIMIT 1"));
        vo.setComparable(last != null);
        vo.setChanges(last == null ? List.of() : changes(lines, links.lines(last.getId())));
        return vo;
    }

    /** 计入这张工资表业绩（当月）或提成（本季度）、仍没收款且暂不采购的订单 */
    private List<PaySheetCheckVO.UnpaidOrder> unpaidOrders(PaySheetDO s, List<PaySheetLineDO> lines, Map<Long, PayEmployeeDO> people,
                                                           YearMonth month) {
        Map<Long, String> names = new LinkedHashMap<>();
        Map<Long, PayrollCommissionService.HeldOrder> held = new LinkedHashMap<>();
        for (PaySheetLineDO l : lines) {
            Long userId = people.get(l.getEmployeeId()).getUserId();
            if (userId == null || (l.getMonthSales() == null && l.getSysSales() == null)) {
                continue;
            }
            YearMonth from = l.getSysSales() == null ? month : month.minusMonths(2);
            commissions.heldOrders(userId, s.getBusinessUnitId(), from, month).forEach(h -> {
                names.putIfAbsent(h.order().getId(), l.getEmployeeName());
                held.putIfAbsent(h.order().getId(), h);
            });
        }
        Map<Long, CustomerDO> customers = held.isEmpty() ? Map.of()
                : lookups.customers(held.values().stream().map(h -> h.order().getCustomerId()).toList());
        return held.values().stream().map(h -> new PaySheetCheckVO.UnpaidOrder(h.order().getId(), h.order().getSoNo(),
                names.get(h.order().getId()), h.order().getSalesDate(),
                InquiryLookups.customerName(customers.get(h.order().getCustomerId())), h.amount())).toList();
    }

    /** 上次计算之后，当月业绩或季度销售额变了 */
    private boolean salesChanged(PaySheetDO s, PaySheetLineDO l, Long userId, YearMonth month) {
        if (userId == null) {
            return false;
        }
        return l.getMonthSales() != null && l.getMonthSales().compareTo(commissions.monthSales(userId, s.getBusinessUnitId(), month)) != 0
                || l.getSysSales() != null && l.getSysSales().compareTo(PayrollCommissionService.sum(
                commissions.quarterOrders(userId, s.getBusinessUnitId(), month))) != 0;
    }

    private static List<PaySheetCheckVO.Change> changes(List<PaySheetLineDO> now, List<PaySheetLineDO> before) {
        Map<Long, PaySheetLineDO> old = before.stream().collect(Collectors.toMap(PaySheetLineDO::getPositionId, Function.identity(), (a, b) -> a));
        List<PaySheetCheckVO.Change> out = new ArrayList<>();
        for (PaySheetLineDO l : now) {
            PaySheetLineDO o = old.remove(l.getPositionId());
            if (o == null) {
                out.add(new PaySheetCheckVO.Change(l.getEmployeeName(), "本月新增", l.getNet()));
            } else if (o.getNet().compareTo(l.getNet()) != 0) {
                List<String> why = new ArrayList<>();
                diff(why, "工资", l.getWage(), o.getWage());
                diff(why, "季度提成", l.getCommission(), o.getCommission());
                diff(why, "其他应发", l.getOtherPay(), o.getOtherPay());
                diff(why, "扣款", l.getDeduct(), o.getDeduct());
                out.add(new PaySheetCheckVO.Change(l.getEmployeeName(), String.join("、", why), l.getNet().subtract(o.getNet())));
            }
        }
        old.values().forEach(o -> out.add(new PaySheetCheckVO.Change(o.getEmployeeName(), "本月不在", o.getNet().negate())));
        return out;
    }

    private static void diff(List<String> why, String name, BigDecimal now, BigDecimal before) {
        int c = now.compareTo(before);
        if (c != 0) {
            why.add(name + (c > 0 ? "增加" : "减少"));
        }
    }

    /** 同事业部同月份不是由工资表或兼职结算生成的有效「人员工资」费用单 */
    private List<ExpenseDO> manualExpenses(PaySheetDO s, YearMonth month) {
        List<ExpenseDO> list = expenseMapper.selectList(new LambdaQueryWrapper<ExpenseDO>()
                .eq(ExpenseDO::getCategory, CATEGORY_SALARY).eq(ExpenseDO::getStatus, FinanceConstants.FE_VALID)
                .isNull(ExpenseDO::getDeletedAt)
                .eq(s.getBusinessUnitId() != null, ExpenseDO::getBusinessUnitId, s.getBusinessUnitId())
                .isNull(s.getBusinessUnitId() == null, ExpenseDO::getBusinessUnitId)
                .ge(ExpenseDO::getOccurDate, month.atDay(1)).le(ExpenseDO::getOccurDate, month.atEndOfMonth())
                .orderByAsc(ExpenseDO::getId));
        if (list.isEmpty()) {
            return list;
        }
        List<Long> ids = list.stream().map(ExpenseDO::getId).toList();
        Set<Long> generated = new HashSet<>();
        sheetMapper.selectList(new LambdaQueryWrapper<PaySheetDO>().in(PaySheetDO::getExpenseId, ids).isNull(PaySheetDO::getDeletedAt))
                .forEach(x -> generated.add(x.getExpenseId()));
        partTimeMapper.selectList(new LambdaQueryWrapper<PartTimeSettlementDO>().in(PartTimeSettlementDO::getExpenseId, ids)
                .isNull(PartTimeSettlementDO::getDeletedAt)).forEach(x -> generated.add(x.getExpenseId()));
        return list.stream().filter(e -> !generated.contains(e.getId())).toList();
    }

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public PaySheetVO settle(Long id, SettlePaySheetRequest req) {
        PaySheetDO s = lockVisible(id);
        List<PaySheetLineDO> lines = links.lines(id);
        PaySheetCheckVO c = check(s, lines);
        if (!c.getBlockers().isEmpty()) {
            throw new BizException(c.getBlockers().get(0));
        }
        if (s.getNetTotal().compareTo(req.getExpectedNet()) != 0) {
            throw new BizException("工资表有变化，请刷新后再确认");
        }
        if (!new HashSet<>(Objects.requireNonNullElse(req.getCheckedOrderIds(), List.<Long>of()))
                .equals(c.getUnpaidOrders().stream().map(PaySheetCheckVO.UnpaidOrder::getSoId).collect(Collectors.toSet()))) {
            throw new BizException("未收款的订单有变化，请刷新后重新核对");
        }
        String unit = unitName(s, units.names());
        YearMonth month = YearMonth.parse(s.getPayMonth());
        SaveExpenseRequest e = new SaveExpenseRequest();
        String name = s.getPayMonth() + " 工资 · " + unit;
        e.setName(name.length() > 64 ? name.substring(0, 64) : name);
        e.setCategory(CATEGORY_SALARY);
        e.setAmortizeMonths(1);
        e.setOccurDate(month.atEndOfMonth());
        e.setPayeeType(FinanceConstants.PAYEE_OTHER);
        e.setPayeeName(PAYEE);
        e.setCurrencyCode("CNY");
        // 代扣的社保、公积金、个税也是公司付出的钱；缺勤与其他扣款没付，不算成本
        e.setAmount(s.getNetTotal().add(s.getWithheldTotal()));
        e.setMethod(FinanceConstants.METHOD_COMPANY);
        e.setBusinessUnitId(s.getBusinessUnitId());
        e.setRemark("由工资表 " + s.getSheetNo() + " 生成：" + s.getHeadcount() + " 人");
        ExpenseVO expense = expenses.create(e);
        // 工资在次月发，应付到期日按计划发薪日，不按计入成本的月末
        payableSync.syncExpense(expense.getId(), PayrollLinks.plannedPayDate(month));
        s.setExpenseId(expense.getId());
        s.setSettledBy(currentUser.resolve());
        s.setSettledAt(LocalDateTime.now());
        PayrollLinks.refreshPaid(s, lines);
        sheetMapper.updateById(s);
        docLogs.add(DocumentType.GZ, id, "确认工资", s.getHeadcount() + " 人，生成费用单 " + expense.getExpenseNo());
        log("确认工资", s, Map.of("expenseNo", expense.getExpenseNo()));
        return detail(id);
    }

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public PaySheetVO unsettle(Long id, String reason) {
        PaySheetDO s = lockVisible(id);
        if (s.getStatus() == PayrollLinks.DRAFT || s.getStatus() == PayrollLinks.VOIDED) {
            throw new BizException("工资表还没确认");
        }
        long paid = links.lines(id).stream().filter(l -> l.getPaymentId() != null).count();
        if (paid > 0) {
            throw new BizException("已有 " + paid + " 人发放，请先作废付款单");
        }
        if (s.getWithheldPaymentId() != null) {
            throw new BizException("代扣款已缴纳，请先作废付款单");
        }
        expenses.voidForPayroll(s.getExpenseId(), "工资表 " + s.getSheetNo() + " 撤销确认：" + reason.trim());
        s.setExpenseId(null);
        s.setSettledBy(null);
        s.setSettledAt(null);
        s.setStatus(PayrollLinks.DRAFT);
        sheetMapper.updateById(s);
        docLogs.add(DocumentType.GZ, id, "撤销确认", reason.trim());
        log("撤销确认", s, Map.of("reason", reason.trim()));
        return detail(id);
    }

    // ---------------------------------------------------------------- 发放

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public PaySheetVO pay(Long id, PayPayrollRequest req) {
        PaySheetDO s = lockVisible(id);
        String key = "GZ" + id + "-" + req.getIdempotencyKey().trim();
        if (paymentMapper.selectCount(new LambdaQueryWrapper<PaymentDO>().eq(PaymentDO::getIdempotencyKey, key)) > 0) {
            // 同一次提交的重试：已经登记过
            return detail(id);
        }
        if (s.getStatus() != PayrollLinks.SETTLED && s.getStatus() != PayrollLinks.PARTIAL) {
            throw new BizException(s.getStatus() == PayrollLinks.PAID ? "工资已全部发放" : "工资表还没确认，不能发放");
        }
        List<PaySheetLineDO> lines = links.lines(id);
        List<PaySheetLineDO> chosen = req.isWithheld() ? List.of() : chosen(lines, req.getLineIds());
        if (req.isWithheld() && (s.getWithheldTotal().signum() == 0 || s.getWithheldPaymentId() != null)) {
            throw new BizException(s.getWithheldPaymentId() != null ? "代扣款已登记缴纳" : "没有代扣款");
        }
        BigDecimal amount = req.isWithheld() ? s.getWithheldTotal() : total(chosen, PaySheetLineDO::getNet);
        if (amount.compareTo(req.getExpectedAmount()) != 0) {
            throw new BizException("发放合计有变化，请刷新后重试");
        }
        PaymentVO p = payments.registerForPayroll(paymentRequest(s, req, amount, key));
        for (PaySheetLineDO l : chosen) {
            l.setPaymentId(p.getId());
            l.setPayDate(req.getPayDate());
            lineMapper.updateById(l);
        }
        if (req.isWithheld()) {
            s.setWithheldPaymentId(p.getId());
        }
        PayrollLinks.refreshPaid(s, lines);
        sheetMapper.updateById(s);
        attachments.attach(AttachmentService.PAY_SHEET, id, req.getAttachmentIds());
        docLogs.add(DocumentType.GZ, id, req.isWithheld() ? "缴纳代扣款" : "登记发放",
                (req.isWithheld() ? "" : chosen.size() + " 人，") + "付款单 " + p.getPaymentNo());
        log("登记发放", s, Map.of("paymentNo", p.getPaymentNo(), "people", chosen.size()));
        return detail(id);
    }

    private static List<PaySheetLineDO> chosen(List<PaySheetLineDO> lines, List<Long> ids) {
        if (ids == null || ids.isEmpty()) {
            throw new BizException("请选择要发放的人");
        }
        List<PaySheetLineDO> out = ids.stream().distinct().map(x -> lineOf(lines, x)).toList();
        for (PaySheetLineDO l : out) {
            if (l.getPaymentId() != null) {
                throw new BizException(l.getEmployeeName() + " 已发放，请刷新后重试");
            }
            if (l.getNet().signum() == 0) {
                throw new BizException(l.getEmployeeName() + " 的实发为 0，无需发放");
            }
        }
        return out;
    }

    /** 付款单只写「员工工资」和合计：不写姓名、不带凭证 */
    private RegisterPaymentRequest paymentRequest(PaySheetDO s, PayPayrollRequest req, BigDecimal amount, String key) {
        BankAccountDO bank = bankAccountMapper.selectById(req.getBankAccountId());
        boolean personal = bank != null && BankAccountService.isPersonal(bank);
        RegisterPaymentRequest.Line line = new RegisterPaymentRequest.Line();
        line.setPayableId(expenses.detail(s.getExpenseId()).getPayableId());
        line.setAmount(amount);
        RegisterPaymentRequest r = new RegisterPaymentRequest();
        r.setMethod(personal ? FinanceConstants.METHOD_PRIVATE : FinanceConstants.METHOD_COMPANY);
        r.setPayChannel(personal ? bank.getPayChannel() : null);
        r.setBankAccountId(req.getBankAccountId());
        r.setPayDate(req.getPayDate());
        r.setAmount(amount);
        r.setAllocations(List.of(line));
        r.setCredits(List.of());
        r.setRemark("工资表 " + s.getSheetNo());
        r.setIdempotencyKey(key);
        return r;
    }

    // ---------------------------------------------------------------- 备注与附件

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public PaySheetVO remark(Long id, String remark) {
        PaySheetDO s = lockVisible(id);
        String r = remark == null ? "" : remark.trim();
        if (r.length() > 500) {
            throw new BizException("备注不能超过 500 字");
        }
        s.setRemark(r);
        sheetMapper.updateById(s);
        docLogs.add(DocumentType.GZ, id, "修改备注", r.isEmpty() ? "清空备注" : r);
        return detail(id);
    }

    @Transactional(rollbackFor = Exception.class)
    public PaySheetVO attach(Long id, List<Long> ids) {
        require(id);
        attachments.attach(AttachmentService.PAY_SHEET, id, ids);
        docLogs.add(DocumentType.GZ, id, "上传附件", (ids == null ? 0 : ids.size()) + " 个");
        return detail(id);
    }

    @Transactional(rollbackFor = Exception.class)
    public PaySheetVO removeAttachment(Long id, Long attachmentId) {
        require(id);
        List<Long> keep = attachments.listOf(AttachmentService.PAY_SHEET, id).stream()
                .map(com.zhul.erp.modules.attachment.dto.AttachmentVO::getId).filter(x -> !x.equals(attachmentId)).toList();
        attachments.sync(AttachmentService.PAY_SHEET, id, keep);
        docLogs.add(DocumentType.GZ, id, "删除附件", "1 个");
        return detail(id);
    }

    private void log(String action, PaySheetDO s, Map<String, Object> extra) {
        Map<String, Object> m = new java.util.LinkedHashMap<>(extra);
        m.put("sheetNo", s.getSheetNo());
        m.put("month", s.getPayMonth());
        logService.recordOperateLog(MENU, action, null, m);
    }
}
