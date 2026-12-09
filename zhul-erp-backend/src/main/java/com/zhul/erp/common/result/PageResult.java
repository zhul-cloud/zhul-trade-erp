package com.zhul.erp.common.result;

import lombok.Data;
import java.io.Serializable;
import java.util.List;
import java.util.Map;

@Data
public class PageResult<T> implements Serializable {
    private Long total;
    private List<T> records;
    /**
     * 各状态的条数（状态值 → 条数，没有的状态不返回），给列表的状态下拉写「名称 · 数量」。
     * 按除状态外的同一组条件计（租户、数据范围、关键词和其他筛选都带上），切换状态时其他状态的数量不变；
     * 只有带状态下拉的列表返回，其余为 null、不出现在响应里（UI-139 第 7 批，见 {@link StatusCounts}）
     */
    private Map<?, Long> statusCounts;

    public static <T> PageResult<T> of(Long total, List<T> records) {
        PageResult<T> page = new PageResult<>();
        page.setTotal(total);
        page.setRecords(records);
        return page;
    }

    /** 带上各状态的条数，见 {@link #statusCounts} */
    public PageResult<T> withStatusCounts(Map<?, Long> counts) {
        this.statusCounts = counts;
        return this;
    }
}
