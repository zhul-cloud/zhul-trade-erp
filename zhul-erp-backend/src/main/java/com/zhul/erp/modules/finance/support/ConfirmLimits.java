package com.zhul.erp.modules.finance.support;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.modules.sales.support.PiStore;
import com.zhul.erp.modules.system.entity.SysConfigDO;
import com.zhul.erp.modules.system.repository.SysConfigMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.Map;

/**
 * 三项确认上限（spec finance/fx-difference「汇率偏离过大」、finance/inventory-cost「是否要确认」），按公司在系统设置里调整，都须大于 0。
 * 没有设置或值不合法时用默认值。
 */
@Component
@RequiredArgsConstructor
public class ConfirmLimits {

    public static final String FX_DEVIATION = "finance.fx.deviation-limit";
    public static final String COST_AMOUNT = "inventory.cost-adjust.amount-limit";
    public static final String COST_PERCENT = "inventory.cost-adjust.percent-limit";
    /** 按比例判断时合计的下限：几块钱的调整比例再大也不用确认 */
    public static final BigDecimal COST_PERCENT_FLOOR = new BigDecimal("100.00");

    private record Rule(String label, BigDecimal fallback) {
    }

    private static final Map<String, Rule> RULES = Map.of(
            FX_DEVIATION, new Rule("结汇汇率偏离上限", new BigDecimal("2")),
            COST_AMOUNT, new Rule("成本调整确认金额上限", new BigDecimal("500")),
            COST_PERCENT, new Rule("成本调整确认比例上限", new BigDecimal("5")));

    private final SysConfigMapper configMapper;

    /** 保存系统设置前的校验：返回提示，合法或不是这三项时为 null */
    public static String check(String key, String value) {
        Rule rule = RULES.get(key);
        return rule == null || parse(value) != null ? null : rule.label() + "要填大于 0 的数，最多两位小数";
    }

    private static BigDecimal parse(String value) {
        if (value == null || !value.trim().matches("\\d{1,9}(\\.\\d{1,2})?")) {
            return null;
        }
        BigDecimal v = new BigDecimal(value.trim());
        return v.signum() > 0 ? v : null;
    }

    public BigDecimal fxDeviation() {
        return get(FX_DEVIATION);
    }

    public BigDecimal costAmount() {
        return get(COST_AMOUNT);
    }

    public BigDecimal costPercent() {
        return get(COST_PERCENT);
    }

    /** 公司自己的设置优先，其次平台模板（tenant 0） */
    private BigDecimal get(String key) {
        SysConfigDO c = configMapper.selectOne(new LambdaQueryWrapper<SysConfigDO>()
                .in(SysConfigDO::getTenantId, PiStore.tenantId(), 0)
                .eq(SysConfigDO::getConfigKey, key)
                .isNull(SysConfigDO::getDeletedAt)
                .orderByDesc(SysConfigDO::getTenantId)
                .last("LIMIT 1"));
        BigDecimal v = c == null ? null : parse(c.getConfigValue());
        return v == null ? RULES.get(key).fallback() : v;
    }
}
