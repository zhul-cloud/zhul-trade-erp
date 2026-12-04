package com.zhul.erp.modules.masterdata.customerprofile.support;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.modules.system.entity.SysConfigDO;
import com.zhul.erp.modules.system.repository.SysConfigMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.util.Comparator;
import java.util.List;
import java.util.Map;

/** 经营等级参数：租户覆盖值优先，其次平台模板（tenant_id=0），填错或缺失时用默认值 */
@Component
@RequiredArgsConstructor
public class CustomerGradeSettings {

    static final String RECENCY = "customer.grade.recency-days";
    static final String FREQUENCY = "customer.grade.frequency-orders";
    static final String MONETARY = "customer.grade.monetary-usd";
    static final String WEIGHTS = "customer.grade.weights";
    static final String CUTOFFS = "customer.grade.cutoffs";
    static final String FOLLOW = "customer.grade.follow-days";

    private final SysConfigMapper sysConfigMapper;

    public RfmCalculator.Params params(int tenantId) {
        RfmCalculator.Params d = RfmCalculator.Params.defaults();
        return new RfmCalculator.Params(
                ints(value(tenantId, RECENCY), 4, d.recencyDays()),
                ints(value(tenantId, FREQUENCY), 4, d.frequency()),
                decimals(value(tenantId, MONETARY), 4, d.monetaryUsd()),
                decimals(value(tenantId, WEIGHTS), 3, d.weights()),
                decimals(value(tenantId, CUTOFFS), 3, d.cutoffs()),
                ints(value(tenantId, FOLLOW), 4, d.followDays()));
    }

    static int[] ints(String csv, int size, int[] fallback) {
        if (!StringUtils.hasText(csv)) {
            return fallback;
        }
        String[] parts = csv.split(",");
        if (parts.length != size) {
            return fallback;
        }
        int[] out = new int[size];
        try {
            for (int i = 0; i < size; i++) {
                out[i] = Integer.parseInt(parts[i].trim());
            }
        } catch (NumberFormatException e) {
            return fallback;
        }
        return out;
    }

    static BigDecimal[] decimals(String csv, int size, BigDecimal[] fallback) {
        if (!StringUtils.hasText(csv)) {
            return fallback;
        }
        String[] parts = csv.split(",");
        if (parts.length != size) {
            return fallback;
        }
        BigDecimal[] out = new BigDecimal[size];
        try {
            for (int i = 0; i < size; i++) {
                out[i] = new BigDecimal(parts[i].trim());
            }
        } catch (NumberFormatException e) {
            return fallback;
        }
        return out;
    }

    /** 相邻两个数的顺序：从小到大、从小到大可相等、从大到小、不限 */
    private enum Order { ASC, ASC_OR_EQUAL, DESC, ANY }

    /** 每个参数的规则：个数、取值范围（max 为 null 不设上限）、顺序、是否只能填整数、提示里的名称 */
    private record Rule(int size, BigDecimal min, BigDecimal max, Order order, boolean integer, String label) {
    }

    private static final Map<String, Rule> RULES = Map.of(
            RECENCY, new Rule(4, BigDecimal.ONE, null, Order.ASC, true, "R 分界（天）"),
            // F、M 是下限：最后一档填 0 时没有订单、没有销售额也得 2 分，规格里「0 张 1 分」「其余 1 分」就没了
            FREQUENCY, new Rule(4, BigDecimal.ONE, null, Order.DESC, true, "F 分界（单）"),
            MONETARY, new Rule(4, new BigDecimal("0.01"), null, Order.DESC, false, "M 分界（美元）"),
            WEIGHTS, new Rule(3, BigDecimal.ZERO, BigDecimal.ONE, Order.ANY, false, "权重 R,F,M"),
            CUTOFFS, new Rule(3, BigDecimal.ONE, new BigDecimal("5"), Order.DESC, false, "等级分界 S,A,B"),
            FOLLOW, new Rule(4, BigDecimal.ONE, null, Order.ASC_OR_EQUAL, true, "建议跟进间隔（天）"));

    /**
     * 保存前校验经营等级参数（系统参数页修改时调用）。填错时 params() 会悄悄退回默认值，客户分级和设置对不上，所以在保存时拦下。
     * 规则来自 RfmCalculator：R 是天数上限、从小到大；F、M 是下限、从大到小；分界 S>A>B 在 1–5 分之间；
     * 权重 R+F+M = 1（综合分数才和 1–5 分的分界同一刻度）；跟进间隔 S≤A≤B≤C。
     *
     * @return 不合规时的提示；不是经营等级参数或合规时为 null
     */
    public static String check(String key, String csv) {
        Rule rule = RULES.get(key);
        if (rule == null) {
            return null;
        }
        String[] parts = csv == null ? new String[0] : csv.split(",", -1);
        if (parts.length != rule.size()) {
            return rule.label() + "要填 " + rule.size() + " 个数，用英文逗号分隔";
        }
        BigDecimal[] nums = new BigDecimal[parts.length];
        for (int i = 0; i < parts.length; i++) {
            try {
                nums[i] = new BigDecimal(parts[i].trim());
            } catch (NumberFormatException e) {
                return rule.label() + "第 " + (i + 1) + " 个不是数字";
            }
            // 整数与 params() 读取时同用 Integer.parseInt，否则 30.0、1e2、超出 int 范围的数能保存、读取时又悄悄退回默认值
            if (rule.integer() && !isInt(parts[i].trim())) {
                return rule.label() + "要填整数";
            }
            if (nums[i].compareTo(rule.min()) < 0 || (rule.max() != null && nums[i].compareTo(rule.max()) > 0)) {
                return rule.label() + "每个数要在 " + rule.min().toPlainString()
                        + (rule.max() == null ? " 以上" : "–" + rule.max().toPlainString() + " 之间");
            }
        }
        for (int i = 1; i < nums.length; i++) {
            int cmp = nums[i].compareTo(nums[i - 1]);
            boolean ok = switch (rule.order()) {
                case ASC -> cmp > 0;
                case ASC_OR_EQUAL -> cmp >= 0;
                case DESC -> cmp < 0;
                case ANY -> true;
            };
            if (!ok) {
                return rule.label() + (rule.order() == Order.DESC ? "要从大到小填，不能相等"
                        : rule.order() == Order.ASC ? "要从小到大填，不能相等" : "要从小到大填");
            }
        }
        if (WEIGHTS.equals(key)) {
            BigDecimal sum = nums[0].add(nums[1]).add(nums[2]);
            if (sum.compareTo(BigDecimal.ONE) != 0) {
                return "权重 R,F,M 加起来要等于 1（现在是 " + sum.stripTrailingZeros().toPlainString() + "）";
            }
        }
        return null;
    }

    private static boolean isInt(String s) {
        try {
            Integer.parseInt(s);
            return true;
        } catch (NumberFormatException e) {
            return false;
        }
    }

    private String value(int tenantId, String key) {
        List<SysConfigDO> rows = sysConfigMapper.selectList(new LambdaQueryWrapper<SysConfigDO>()
                .eq(SysConfigDO::getConfigKey, key)
                .in(SysConfigDO::getTenantId, List.of(0, tenantId))
                .isNull(SysConfigDO::getDeletedAt));
        return rows.stream().max(Comparator.comparing(SysConfigDO::getTenantId)).map(SysConfigDO::getConfigValue).orElse(null);
    }
}
