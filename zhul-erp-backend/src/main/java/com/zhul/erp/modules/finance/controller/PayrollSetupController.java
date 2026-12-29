package com.zhul.erp.modules.finance.controller;

import com.zhul.erp.common.result.Result;
import com.zhul.erp.modules.finance.dto.PayCommissionRuleDTO;
import com.zhul.erp.modules.finance.dto.PayEmployeeVO;
import com.zhul.erp.modules.finance.dto.PayGradeDTO;
import com.zhul.erp.modules.finance.dto.PaySettingDTO;
import com.zhul.erp.modules.finance.dto.SavePayEmployeeRequest;
import com.zhul.erp.modules.finance.service.PayrollSetupService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** 财务管理 → 工资管理：薪资档案、职级与提成（spec finance/payroll、finance/sales-commission） */
@RestController
@RequestMapping("/api/v1/finance/payroll")
@RequiredArgsConstructor
public class PayrollSetupController {

    private static final String MENU = "@perm.canAccessMenu('/finance/payroll')";
    private static final String EDIT = MENU + " and @perm.has('finance:payroll:edit')";
    private static final String RULE = MENU + " and @perm.has('finance:payroll:rule')";

    private final PayrollSetupService service;

    @GetMapping("/settings")
    @PreAuthorize(MENU)
    public Result<PaySettingDTO> setting() {
        return Result.ok(service.setting());
    }

    @PutMapping("/settings")
    @PreAuthorize(RULE)
    public Result<PaySettingDTO> saveSetting(@Valid @RequestBody PaySettingDTO req) {
        return Result.ok(service.saveSetting(req));
    }

    @GetMapping("/grades")
    @PreAuthorize(MENU)
    public Result<List<PayGradeDTO>> grades() {
        return Result.ok(service.grades());
    }

    @PostMapping("/grades")
    @PreAuthorize(RULE)
    public Result<PayGradeDTO> saveGrade(@Valid @RequestBody PayGradeDTO req) {
        return Result.ok(service.saveGrade(req));
    }

    @DeleteMapping("/grades/{id}")
    @PreAuthorize(RULE)
    public Result<Void> deleteGrade(@PathVariable Long id) {
        service.deleteGrade(id);
        return Result.ok(null);
    }

    @GetMapping("/commission-rules")
    @PreAuthorize(MENU)
    public Result<List<PayCommissionRuleDTO>> rules() {
        return Result.ok(service.rules());
    }

    @PostMapping("/commission-rules")
    @PreAuthorize(RULE)
    public Result<PayCommissionRuleDTO> saveRule(@Valid @RequestBody PayCommissionRuleDTO req) {
        return Result.ok(service.saveRule(req));
    }

    @GetMapping("/employees")
    @PreAuthorize(MENU)
    public Result<List<PayEmployeeVO>> employees(@RequestParam(required = false) String keyword,
                                                 @RequestParam(required = false) Integer businessUnitId,
                                                 @RequestParam(required = false) Boolean active) {
        return Result.ok(service.employees(keyword, businessUnitId, active));
    }

    @GetMapping("/employees/{id}")
    @PreAuthorize(MENU)
    public Result<PayEmployeeVO> employee(@PathVariable Long id) {
        return Result.ok(service.employee(id));
    }

    @PostMapping("/employees")
    @PreAuthorize(EDIT)
    public Result<PayEmployeeVO> create(@Valid @RequestBody SavePayEmployeeRequest req) {
        return Result.ok(service.saveEmployee(null, req));
    }

    @PutMapping("/employees/{id}")
    @PreAuthorize(EDIT)
    public Result<PayEmployeeVO> update(@PathVariable Long id, @Valid @RequestBody SavePayEmployeeRequest req) {
        return Result.ok(service.saveEmployee(id, req));
    }
}
