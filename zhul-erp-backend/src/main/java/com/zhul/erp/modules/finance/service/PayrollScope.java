package com.zhul.erp.modules.finance.service;

import com.zhul.erp.modules.system.service.BusinessUnitService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * 工资的可见范围（spec finance/payroll「工资保密」）：规则同统计页。能看全公司的看所有事业部与公共；
 * 其他人只看自己范围内的事业部，看不到公共。
 */
@Component
@RequiredArgsConstructor
public class PayrollScope {

    /** 公共（不属于任何事业部）的显示名 */
    public static final String PUBLIC = "公共";

    private final BusinessUnitService units;

    /** 当前用户的范围，一次请求取一次 */
    public Range current() {
        BusinessUnitService.StatsScope s = units.statsScope();
        return new Range(s.total(), s.units().stream().map(BusinessUnitService.Unit::id).toList());
    }

    /**
     * @param all 能看全公司（含公共）
     * @param ids 能看的事业部
     */
    public record Range(boolean all, List<Integer> ids) {
        public boolean sees(Integer unitId) {
            return all || unitId != null && ids.contains(unitId);
        }
    }
}
