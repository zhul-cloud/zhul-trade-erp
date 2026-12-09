package com.zhul.erp.common.result;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.baomidou.mybatisplus.core.toolkit.support.SFunction;

import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * 列表状态下拉的数量（{@link PageResult#getStatusCounts()}，UI-139 第 7 批）。
 * 口径与列表一致：传入的条件是列表除状态外的全部条件（租户、数据范围、关键词、其他筛选），由列表查询和计数共用同一个方法建，
 * 不另写一套；切到某个状态时其他状态的数量不变。
 * <p>
 * 只取状态一列、在内存里分组，每次翻页都会把符合条件的行的状态取回一遍，适合小到中等数据量的列表。
 * 数据量大的表要改成数据库里 GROUP BY 计数：LambdaQueryWrapper 不能在查询列里写 COUNT(*)，
 * 需要调用方改用 QueryWrapper 建条件，或按状态逐个 selectCount（UI-139 第 7 批复审）。
 */
public final class StatusCounts {

    private StatusCounts() {
    }

    /**
     * 按状态分组计数。conditions 必须是新建的条件，不能是列表分页那一个：这里会把它的查询列改成只取状态。
     *
     * @param mapper     列表的 mapper
     * @param conditions 列表除状态外的全部条件
     * @param status     状态列
     * @return 状态值 → 条数，没有的状态不返回
     */
    public static <T, K> Map<K, Long> of(BaseMapper<T> mapper, LambdaQueryWrapper<T> conditions, SFunction<T, K> status) {
        return mapper.selectList(conditions.select(status)).stream()
                .map(status)
                .filter(Objects::nonNull)
                .collect(Collectors.groupingBy(Function.identity(), Collectors.counting()));
    }
}
