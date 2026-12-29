package com.zhul.erp.modules.finance.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.utils.AesUtils;
import com.zhul.erp.modules.finance.dto.PayCommissionRuleDTO;
import com.zhul.erp.modules.finance.dto.PayEmployeeVO;
import com.zhul.erp.modules.finance.dto.PayGradeDTO;
import com.zhul.erp.modules.finance.dto.PaySettingDTO;
import com.zhul.erp.modules.finance.dto.SavePayEmployeeRequest;
import com.zhul.erp.modules.finance.entity.PayCommissionRuleDO;
import com.zhul.erp.modules.finance.entity.PayCommissionTierDO;
import com.zhul.erp.modules.finance.entity.PayEmployeeDO;
import com.zhul.erp.modules.finance.entity.PayGradeDO;
import com.zhul.erp.modules.finance.entity.PayPositionDO;
import com.zhul.erp.modules.finance.entity.PaySettingDO;
import com.zhul.erp.modules.finance.repository.PayCommissionRuleMapper;
import com.zhul.erp.modules.finance.repository.PayCommissionTierMapper;
import com.zhul.erp.modules.finance.repository.PayEmployeeMapper;
import com.zhul.erp.modules.finance.repository.PayGradeMapper;
import com.zhul.erp.modules.finance.repository.PayPositionMapper;
import com.zhul.erp.modules.finance.repository.PaySettingMapper;
import com.zhul.erp.modules.finance.support.CommissionCalc;
import com.zhul.erp.modules.finance.support.PayrollCalc;
import com.zhul.erp.modules.inquiry.support.InquiryLookups;
import com.zhul.erp.modules.sales.support.PiStore;
import com.zhul.erp.modules.system.entity.UserBasicDO;
import com.zhul.erp.modules.system.repository.UserBasicMapper;
import com.zhul.erp.modules.system.service.BusinessUnitService;
import com.zhul.erp.modules.system.service.LogService;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * 薪资档案、职级标准、季度提成规则（spec finance/payroll、finance/sales-commission）。
 * 改这里只影响之后新建的工资表，工资表保存的是快照。日志不写金额与收款账号。
 */
@Service
@RequiredArgsConstructor
public class PayrollSetupService {

    private static final String MENU = "工资管理";
    static final int BY_GRADE = 1;
    static final int FIXED = 2;

    /** 绩效达标线的初始值（2026-12-29 用户确认） */
    private static final BigDecimal DEFAULT_PERFORMANCE_LINE = new BigDecimal("0.75");

    private final PayGradeMapper gradeMapper;
    private final PayCommissionRuleMapper ruleMapper;
    private final PayCommissionTierMapper tierMapper;
    private final PaySettingMapper settingMapper;
    private final PayEmployeeMapper employeeMapper;
    private final PayPositionMapper positionMapper;
    private final UserBasicMapper userMapper;
    private final BusinessUnitService units;
    private final PayrollScope scope;
    private final AesUtils aes;
    private final LogService logService;
    private final InquiryLookups lookups;

    // ---------------------------------------------------------------- 设置

    public PaySettingDTO setting() {
        PaySettingDTO d = new PaySettingDTO();
        d.setPerformanceLine(performanceLine());
        return d;
    }

    /** 绩效达标线；没有设置过为 75% */
    BigDecimal performanceLine() {
        PaySettingDO s = settingRow();
        return s == null ? DEFAULT_PERFORMANCE_LINE : s.getPerformanceLine();
    }

    private PaySettingDO settingRow() {
        return settingMapper.selectOne(new LambdaQueryWrapper<PaySettingDO>().last("LIMIT 1"));
    }

    @Transactional(rollbackFor = Exception.class)
    public PaySettingDTO saveSetting(PaySettingDTO req) {
        PaySettingDO s = settingRow();
        BigDecimal before = performanceLine();
        if (s == null) {
            s = new PaySettingDO();
            s.setTenantId(PiStore.tenantId());
            s.setPerformanceLine(req.getPerformanceLine());
            try {
                settingMapper.insert(s);
            } catch (DuplicateKeyException e) {
                throw new BizException("绩效达标线刚被别人改过，请刷新后重试", e);
            }
        } else {
            s.setPerformanceLine(req.getPerformanceLine());
            settingMapper.updateById(s);
        }
        logService.recordOperateLog(MENU, "修改绩效达标线", Map.of("performanceLine", before), Map.of("performanceLine", s.getPerformanceLine()));
        return setting();
    }

    // ---------------------------------------------------------------- 职级

    /** 停用的排最后；其余按代码字母分组（管理线 M、专业线 P、其他），组内数字从大到小 */
    static final Comparator<PayGradeDO> GRADE_ORDER = Comparator
            .comparing((PayGradeDO g) -> Objects.equals(g.getStatus(), 0))
            .thenComparing(g -> switch (letters(g)) {
                case "M" -> 0;
                case "P" -> 1;
                default -> 2;
            })
            .thenComparing(PayrollSetupService::letters)
            .thenComparing(PayrollSetupService::level, Comparator.reverseOrder())
            .thenComparing(PayGradeDO::getCode);

    private static String letters(PayGradeDO g) {
        return g.getCode().replaceAll("\\d.*", "").toUpperCase(Locale.ROOT);
    }

    private static BigDecimal level(PayGradeDO g) {
        String n = g.getCode().replaceAll("\\D+", "");
        return n.isEmpty() ? BigDecimal.ZERO : new BigDecimal(n);
    }

    public List<PayGradeDTO> grades() {
        Set<Long> used = positionMapper.selectList(new LambdaQueryWrapper<PayPositionDO>()
                        .select(PayPositionDO::getGradeId).isNull(PayPositionDO::getDeletedAt))
                .stream().map(PayPositionDO::getGradeId).collect(Collectors.toSet());
        return gradeMapper.selectList(new LambdaQueryWrapper<PayGradeDO>()
                        .isNull(PayGradeDO::getDeletedAt))
                .stream().sorted(GRADE_ORDER).map(g -> toDto(g, used.contains(g.getId()))).toList();
    }

    @Transactional(rollbackFor = Exception.class)
    public PayGradeDTO saveGrade(PayGradeDTO req) {
        PayGradeDO g = req.getId() == null ? new PayGradeDO() : requireGrade(req.getId());
        String code = req.getCode().trim();
        if (gradeMapper.selectCount(new LambdaQueryWrapper<PayGradeDO>()
                .eq(PayGradeDO::getCode, code).isNull(PayGradeDO::getDeletedAt)
                .ne(g.getId() != null, PayGradeDO::getId, g.getId())) > 0) {
            throw new BizException("职级 " + code + " 已存在");
        }
        g.setCode(code);
        g.setName(req.getName().trim());
        g.setTrack(req.getTrack());
        g.setBaseWage(PayrollCalc.money(req.getBaseWage()));
        g.setManageAllowance(PayrollCalc.money(req.getManageAllowance()));
        g.setOvertimeAllowance(PayrollCalc.money(req.getOvertimeAllowance()));
        g.setSeniorityAllowance(PayrollCalc.money(req.getSeniorityAllowance()));
        g.setSecrecyWage(PayrollCalc.money(req.getSecrecyWage()));
        g.setFullAttendance(PayrollCalc.money(req.getFullAttendance()));
        g.setPerformanceCap(PayrollCalc.money(req.getPerformanceCap()));
        g.setMonthlyTarget(req.getMonthlyTarget());
        g.setPromoteNote(text(req.getPromoteNote()));
        g.setDemoteNote(text(req.getDemoteNote()));
        g.setStatus(Objects.equals(req.getStatus(), 0) ? 0 : 1);
        boolean created = g.getId() == null;
        if (created) {
            g.setTenantId(PiStore.tenantId());
            gradeMapper.insert(g);
        } else {
            gradeMapper.updateById(g);
        }
        logService.recordOperateLog(MENU, created ? "新增职级" : "修改职级", null, Map.of("grade", code));
        return toDto(g, false);
    }

    @Transactional(rollbackFor = Exception.class)
    public void deleteGrade(Long id) {
        PayGradeDO g = requireGrade(id);
        if (positionMapper.selectCount(new LambdaQueryWrapper<PayPositionDO>()
                .eq(PayPositionDO::getGradeId, id).isNull(PayPositionDO::getDeletedAt)) > 0) {
            throw new BizException("职级 " + g.getCode() + " 有员工在用，不能删除，可以停用");
        }
        g.setDeletedAt(LocalDateTime.now());
        gradeMapper.updateById(g);
        logService.recordOperateLog(MENU, "删除职级", Map.of("grade", g.getCode()), null);
    }

    private PayGradeDO requireGrade(Long id) {
        PayGradeDO g = id == null ? null : gradeMapper.selectById(id);
        if (g == null || g.getDeletedAt() != null) {
            throw new BizException("职级不存在");
        }
        return g;
    }

    private static PayGradeDTO toDto(PayGradeDO g, boolean used) {
        PayGradeDTO d = new PayGradeDTO();
        d.setId(g.getId());
        d.setCode(g.getCode());
        d.setName(g.getName());
        d.setTrack(g.getTrack());
        d.setBaseWage(g.getBaseWage());
        d.setManageAllowance(g.getManageAllowance());
        d.setOvertimeAllowance(g.getOvertimeAllowance());
        d.setSeniorityAllowance(g.getSeniorityAllowance());
        d.setSecrecyWage(g.getSecrecyWage());
        d.setFullAttendance(g.getFullAttendance());
        d.setPerformanceCap(g.getPerformanceCap());
        d.setMonthlyTarget(g.getMonthlyTarget());
        d.setPromoteNote(g.getPromoteNote());
        d.setDemoteNote(g.getDemoteNote());
        d.setStatus(g.getStatus());
        BigDecimal fixed = Stream.of(g.getBaseWage(), g.getManageAllowance(), g.getOvertimeAllowance(),
                g.getSeniorityAllowance(), g.getSecrecyWage()).reduce(BigDecimal.ZERO, BigDecimal::add);
        d.setFixedWage(fixed);
        d.setMaxWage(fixed.add(g.getFullAttendance()).add(g.getPerformanceCap()));
        d.setUsed(used);
        return d;
    }

    // ---------------------------------------------------------------- 提成规则

    /** 全部版本，生效季度从近到远 */
    public List<PayCommissionRuleDTO> rules() {
        List<PayCommissionRuleDO> rules = ruleMapper.selectList(new LambdaQueryWrapper<PayCommissionRuleDO>()
                .isNull(PayCommissionRuleDO::getDeletedAt).orderByDesc(PayCommissionRuleDO::getStartQuarter));
        return rules.stream().map(this::toDto).toList();
    }

    /** 适用某季度（如 2026Q4）的规则；没有时提示先维护 */
    PayCommissionRuleDO ruleOf(String quarter) {
        PayCommissionRuleDO r = ruleMapper.selectOne(new LambdaQueryWrapper<PayCommissionRuleDO>()
                .isNull(PayCommissionRuleDO::getDeletedAt).le(PayCommissionRuleDO::getStartQuarter, quarter)
                .orderByDesc(PayCommissionRuleDO::getStartQuarter).last("LIMIT 1"));
        if (r == null) {
            throw new BizException("没有适用 " + quarter + " 的提成规则，请先在「职级与提成」维护");
        }
        return r;
    }

    CommissionCalc.Rule calcRule(PayCommissionRuleDO r) {
        return new CommissionCalc.Rule(r.getMarginThreshold(), r.getFullCut(), r.getPartCut(), tiersOf(r.getId()).stream()
                .map(t -> new CommissionCalc.Tier(t.getSalesFrom(), t.getSalesTo(), t.getFullRate(), t.getPartRate())).toList());
    }

    /** 保存一个版本；同一生效季度已有版本时替换（旧版本软删除，已建工资表仍指向它） */
    @Transactional(rollbackFor = Exception.class)
    public PayCommissionRuleDTO saveRule(PayCommissionRuleDTO req) {
        List<CommissionCalc.Tier> tiers = CommissionCalc.checkTiers(req.getTiers().stream()
                .map(t -> new CommissionCalc.Tier(t.getSalesFrom(), t.getSalesTo(), t.getFullRate(), t.getPartRate())).toList());
        for (PayCommissionRuleDO old : ruleMapper.selectList(new LambdaQueryWrapper<PayCommissionRuleDO>()
                .eq(PayCommissionRuleDO::getStartQuarter, req.getStartQuarter()).isNull(PayCommissionRuleDO::getDeletedAt))) {
            old.setDeletedAt(LocalDateTime.now());
            ruleMapper.updateById(old);
        }
        PayCommissionRuleDO r = new PayCommissionRuleDO();
        r.setTenantId(PiStore.tenantId());
        r.setStartQuarter(req.getStartQuarter());
        r.setMarginThreshold(req.getMarginThreshold());
        r.setFullCut(req.getFullCut());
        r.setPartCut(req.getPartCut());
        ruleMapper.insert(r);
        for (CommissionCalc.Tier t : tiers) {
            PayCommissionTierDO d = new PayCommissionTierDO();
            d.setTenantId(r.getTenantId());
            d.setRuleId(r.getId());
            d.setSalesFrom(t.from());
            d.setSalesTo(t.to());
            d.setFullRate(t.fullRate());
            d.setPartRate(t.partRate());
            tierMapper.insert(d);
        }
        logService.recordOperateLog(MENU, "修改提成规则", null, Map.of("startQuarter", r.getStartQuarter(), "tiers", tiers.size()));
        return toDto(r);
    }

    private List<PayCommissionTierDO> tiersOf(Long ruleId) {
        return tierMapper.selectList(new LambdaQueryWrapper<PayCommissionTierDO>()
                .eq(PayCommissionTierDO::getRuleId, ruleId).orderByAsc(PayCommissionTierDO::getSalesFrom));
    }

    PayCommissionRuleDTO toDto(PayCommissionRuleDO r) {
        PayCommissionRuleDTO d = new PayCommissionRuleDTO();
        d.setId(r.getId());
        d.setStartQuarter(r.getStartQuarter());
        d.setMarginThreshold(r.getMarginThreshold());
        d.setFullCut(r.getFullCut());
        d.setPartCut(r.getPartCut());
        d.setUpdateBy(r.getUpdateBy());
        d.setUpdateTime(r.getUpdateTime());
        d.setTiers(tiersOf(r.getId()).stream().map(t -> {
            PayCommissionRuleDTO.Tier x = new PayCommissionRuleDTO.Tier();
            x.setSalesFrom(t.getSalesFrom());
            x.setSalesTo(t.getSalesTo());
            x.setFullRate(t.getFullRate());
            x.setPartRate(t.getPartRate());
            return x;
        }).toList());
        return d;
    }

    // ---------------------------------------------------------------- 薪资档案

    /**
     * 档案列表：只列当前用户能看的事业部里有岗位的人。人数有限（一个公司的员工），不分页。
     *
     * @param unit   事业部；-1 为公共，null 为全部
     * @param active true 在职、false 离职、null 全部
     */
    public List<PayEmployeeVO> employees(String keyword, Integer unit, Boolean active) {
        List<PayEmployeeDO> all = employeeMapper.selectList(new LambdaQueryWrapper<PayEmployeeDO>()
                .isNull(PayEmployeeDO::getDeletedAt)
                .like(StringUtils.hasText(keyword), PayEmployeeDO::getName, keyword == null ? "" : keyword.trim())
                .orderByDesc(PayEmployeeDO::getUpdateTime).orderByDesc(PayEmployeeDO::getId));
        return toVos(all).stream()
                .filter(v -> active == null || active.equals(v.getActive()))
                .filter(v -> unit == null || v.getPositions().stream()
                        .anyMatch(p -> unit == -1 ? p.getBusinessUnitId() == null : unit.equals(p.getBusinessUnitId())))
                .toList();
    }

    public PayEmployeeVO employee(Long id) {
        return toVos(List.of(requireEmployee(id))).stream().findFirst()
                .orElseThrow(() -> new BizException("薪资档案不存在或无权查看"));
    }

    @Transactional(rollbackFor = Exception.class)
    public PayEmployeeVO saveEmployee(Long id, SavePayEmployeeRequest req) {
        PayrollScope.Range range = scope.current();
        PayEmployeeDO e = id == null ? new PayEmployeeDO() : requireEmployee(id);
        List<PayPositionDO> old = id == null ? List.of() : positionsOf(List.of(id));
        if (id != null && old.stream().noneMatch(p -> range.sees(p.getBusinessUnitId()))) {
            throw new BizException("薪资档案不存在或无权查看");
        }
        if (req.getLeaveDate() != null && req.getLeaveDate().isBefore(req.getHireDate())) {
            throw new BizException("离职日期不能早于入职日期");
        }
        checkUser(id, req.getUserId());
        if (id == null && !StringUtils.hasText(req.getPayeeAccount())) {
            throw new BizException("请填写收款账号");
        }
        checkPositions(req, old, range);
        e.setName(req.getName().trim());
        e.setUserId(req.getUserId());
        e.setEmploymentType(req.getEmploymentType());
        e.setHireDate(req.getHireDate());
        e.setLeaveDate(req.getLeaveDate());
        e.setPayeeChannel(req.getPayeeChannel());
        e.setPayeeName(req.getPayeeName().trim());
        e.setPayeeBank(text(req.getPayeeBank()));
        if (StringUtils.hasText(req.getPayeeAccount())) {
            String no = req.getPayeeAccount().replace(" ", "");
            if (no.length() < 5) {
                throw new BizException("收款账号太短，请检查");
            }
            e.setPayeeAccount(aes.encrypt(no));
            e.setPayeeAccountTail(no.substring(no.length() - 4));
        }
        if (id == null) {
            e.setTenantId(PiStore.tenantId());
            employeeMapper.insert(e);
        } else {
            employeeMapper.updateById(e);
        }
        savePositions(e.getId(), req.getPositions(), old, range);
        logService.recordOperateLog(MENU, id == null ? "新建薪资档案" : "修改薪资档案", null,
                Map.of("employee", e.getName(), "positions", req.getPositions().size()));
        return employee(e.getId());
    }

    private void checkUser(Long employeeId, Long userId) {
        if (userId == null) {
            return;
        }
        UserBasicDO u = userMapper.selectById(userId.intValue());
        if (u == null) {
            throw new BizException("关联的系统账号不存在");
        }
        if (employeeMapper.selectCount(new LambdaQueryWrapper<PayEmployeeDO>()
                .eq(PayEmployeeDO::getUserId, userId).isNull(PayEmployeeDO::getDeletedAt)
                .ne(employeeId != null, PayEmployeeDO::getId, employeeId)) > 0) {
            throw new BizException("系统账号 " + u.getName() + " 已关联其他薪资档案");
        }
    }

    private void checkPositions(SavePayEmployeeRequest req, List<PayPositionDO> old, PayrollScope.Range range) {
        Map<Long, PayPositionDO> visible = old.stream().filter(p -> range.sees(p.getBusinessUnitId()))
                .collect(Collectors.toMap(PayPositionDO::getId, Function.identity()));
        Set<Long> seen = new HashSet<>();
        for (SavePayEmployeeRequest.Position p : req.getPositions()) {
            if (p.getId() != null && (!visible.containsKey(p.getId()) || !seen.add(p.getId()))) {
                throw new BizException("岗位不存在，请刷新后重试");
            }
            if (!range.sees(p.getBusinessUnitId())) {
                throw new BizException("无权维护该事业部的岗位");
            }
            if (p.getBusinessUnitId() != null) {
                units.require(p.getBusinessUnitId());
            }
            requireGrade(p.getGradeId());
            if (p.getPayMode() == FIXED && PayrollCalc.money(p.getFixedWage()).signum() <= 0) {
                throw new BizException("固定总额的岗位请填写每月合计");
            }
            if (Boolean.TRUE.equals(p.getCommissionEnabled()) && req.getUserId() == null) {
                throw new BizException("没有关联系统账号，不能参与提成");
            }
            if (p.getEndMonth() != null && p.getEndMonth().compareTo(p.getStartMonth()) < 0) {
                throw new BizException("岗位的结束月份不能早于开始月份");
            }
        }
        for (int i = 0; i < req.getPositions().size(); i++) {
            for (int j = i + 1; j < req.getPositions().size(); j++) {
                SavePayEmployeeRequest.Position a = req.getPositions().get(i);
                SavePayEmployeeRequest.Position b = req.getPositions().get(j);
                if (Objects.equals(a.getBusinessUnitId(), b.getBusinessUnitId())
                        && (a.getEndMonth() == null || a.getEndMonth().compareTo(b.getStartMonth()) >= 0)
                        && (b.getEndMonth() == null || b.getEndMonth().compareTo(a.getStartMonth()) >= 0)) {
                    throw new BizException("同一事业部同一时间只能有一个岗位");
                }
            }
        }
    }

    /** 可见范围内没再提交的岗位软删除；范围外的岗位原样保留 */
    private void savePositions(Long employeeId, List<SavePayEmployeeRequest.Position> rows, List<PayPositionDO> old,
                               PayrollScope.Range range) {
        Map<Long, PayPositionDO> byId = old.stream().collect(Collectors.toMap(PayPositionDO::getId, Function.identity()));
        Set<Long> kept = rows.stream().map(SavePayEmployeeRequest.Position::getId).filter(Objects::nonNull).collect(Collectors.toSet());
        for (PayPositionDO p : old) {
            if (range.sees(p.getBusinessUnitId()) && !kept.contains(p.getId())) {
                p.setDeletedAt(LocalDateTime.now());
                positionMapper.updateById(p);
            }
        }
        for (SavePayEmployeeRequest.Position r : rows) {
            PayPositionDO p = r.getId() == null ? new PayPositionDO() : byId.get(r.getId());
            boolean fixed = r.getPayMode() == FIXED;
            p.setEmployeeId(employeeId);
            p.setBusinessUnitId(r.getBusinessUnitId());
            p.setGradeId(r.getGradeId());
            p.setPayMode(r.getPayMode());
            p.setFixedWage(fixed ? PayrollCalc.money(r.getFixedWage()) : PayrollCalc.money(null));
            p.setBaseWage(fixed ? null : r.getBaseWage());
            p.setManageAllowance(fixed ? null : r.getManageAllowance());
            p.setOvertimeAllowance(fixed ? null : r.getOvertimeAllowance());
            p.setSeniorityAllowance(fixed ? null : r.getSeniorityAllowance());
            p.setSecrecyWage(fixed ? null : r.getSecrecyWage());
            p.setFullAttendance(fixed ? null : r.getFullAttendance());
            p.setMonthlyTarget(fixed ? null : r.getMonthlyTarget());
            p.setCommissionEnabled(Boolean.TRUE.equals(r.getCommissionEnabled()) ? 1 : 0);
            p.setStartMonth(r.getStartMonth());
            p.setEndMonth(r.getEndMonth());
            if (p.getId() == null) {
                p.setTenantId(PiStore.tenantId());
                positionMapper.insert(p);
            } else {
                positionMapper.updateById(p);
            }
        }
    }

    private PayEmployeeDO requireEmployee(Long id) {
        PayEmployeeDO e = id == null ? null : employeeMapper.selectById(id);
        if (e == null || e.getDeletedAt() != null) {
            throw new BizException("薪资档案不存在或无权查看");
        }
        return e;
    }

    private List<PayPositionDO> positionsOf(List<Long> employeeIds) {
        return employeeIds.isEmpty() ? List.of() : positionMapper.selectList(new LambdaQueryWrapper<PayPositionDO>()
                .in(PayPositionDO::getEmployeeId, employeeIds).isNull(PayPositionDO::getDeletedAt)
                .orderByAsc(PayPositionDO::getId));
    }

    private List<PayEmployeeVO> toVos(List<PayEmployeeDO> list) {
        PayrollScope.Range range = scope.current();
        Map<Long, List<PayPositionDO>> positions = positionsOf(list.stream().map(PayEmployeeDO::getId).toList()).stream()
                .filter(p -> range.sees(p.getBusinessUnitId())).collect(Collectors.groupingBy(PayPositionDO::getEmployeeId));
        Map<Integer, String> unitNames = units.names();
        Map<Long, PayGradeDO> grades = gradeMap();
        Map<Long, String> userNames = lookups.userNames(list.stream().map(PayEmployeeDO::getUserId).filter(Objects::nonNull).toList());
        LocalDate today = LocalDate.now();
        List<PayEmployeeVO> out = new ArrayList<>(list.size());
        for (PayEmployeeDO e : list) {
            List<PayPositionDO> mine = positions.getOrDefault(e.getId(), List.of());
            if (mine.isEmpty()) {
                continue;
            }
            PayEmployeeVO v = new PayEmployeeVO();
            v.setId(e.getId());
            v.setName(e.getName());
            v.setUserId(e.getUserId());
            v.setUserName(e.getUserId() == null ? null : userNames.get(e.getUserId()));
            v.setEmploymentType(e.getEmploymentType());
            v.setHireDate(e.getHireDate());
            v.setLeaveDate(e.getLeaveDate());
            v.setActive(e.getLeaveDate() == null || !e.getLeaveDate().isBefore(today));
            v.setPayeeChannel(e.getPayeeChannel());
            v.setPayeeName(e.getPayeeName());
            v.setPayeeAccountMasked("**** " + e.getPayeeAccountTail());
            v.setPayeeBank(e.getPayeeBank());
            v.setPositions(mine.stream().map(p -> toVo(p, unitNames, grades.get(p.getGradeId()))).toList());
            v.setCreateTime(e.getCreateTime());
            v.setCreateBy(e.getCreateBy());
            v.setUpdateTime(e.getUpdateTime());
            v.setUpdateBy(e.getUpdateBy());
            out.add(v);
        }
        return out;
    }

    Map<Long, PayGradeDO> gradeMap() {
        return gradeMapper.selectList(new LambdaQueryWrapper<PayGradeDO>()).stream()
                .collect(Collectors.toMap(PayGradeDO::getId, Function.identity()));
    }

    private static PayEmployeeVO.Position toVo(PayPositionDO p, Map<Integer, String> unitNames, PayGradeDO g) {
        PayEmployeeVO.Position v = new PayEmployeeVO.Position();
        v.setId(p.getId());
        v.setBusinessUnitId(p.getBusinessUnitId());
        v.setBusinessUnitName(p.getBusinessUnitId() == null ? PayrollScope.PUBLIC : unitNames.getOrDefault(p.getBusinessUnitId(), ""));
        v.setGradeId(p.getGradeId());
        v.setGradeCode(g.getCode());
        v.setGradeName(g.getName());
        v.setPayMode(p.getPayMode());
        v.setFixedWage(p.getFixedWage());
        v.setBaseWage(p.getBaseWage());
        v.setManageAllowance(p.getManageAllowance());
        v.setOvertimeAllowance(p.getOvertimeAllowance());
        v.setSeniorityAllowance(p.getSeniorityAllowance());
        v.setSecrecyWage(p.getSecrecyWage());
        v.setFullAttendance(p.getFullAttendance());
        v.setMonthlyWage(p.getPayMode() == FIXED ? p.getFixedWage()
                : Stream.of(or(p.getBaseWage(), g.getBaseWage()), or(p.getManageAllowance(), g.getManageAllowance()),
                or(p.getOvertimeAllowance(), g.getOvertimeAllowance()), or(p.getSeniorityAllowance(), g.getSeniorityAllowance()),
                or(p.getSecrecyWage(), g.getSecrecyWage()), or(p.getFullAttendance(), g.getFullAttendance()))
                .reduce(BigDecimal.ZERO, BigDecimal::add));
        v.setMonthlyTarget(p.getMonthlyTarget());
        v.setCommissionEnabled(Objects.equals(p.getCommissionEnabled(), 1));
        v.setStartMonth(p.getStartMonth());
        v.setEndMonth(p.getEndMonth());
        return v;
    }

    /** 按人调整的值，没有时取职级标准 */
    static BigDecimal or(BigDecimal own, BigDecimal standard) {
        return own != null ? own : standard;
    }

    private static String text(String s) {
        return s == null ? "" : s.trim();
    }
}
