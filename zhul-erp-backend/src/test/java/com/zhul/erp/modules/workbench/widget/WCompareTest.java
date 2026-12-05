package com.zhul.erp.modules.workbench.widget;

import com.zhul.erp.modules.workbench.dto.WidgetData;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;

/** 数字卡较上月：算不出变化时也下发上月的数，前端第三行改显示上月（ui-redesign D59） */
class WCompareTest {

    @Test
    void 上月有数时给出变化和上月的数() {
        WidgetData.Metric m = W.compare("毛利", new BigDecimal("112.40"), new BigDecimal("100.00"), "money", true);
        assertThat(m.getCompared()).isTrue();
        assertThat(m.getDelta()).isEqualByComparingTo("12.4");
        assertThat(m.getPrevious()).isEqualByComparingTo("100.00");
    }

    @Test
    void 上月为零时没有变化但有上月的数() {
        WidgetData.Metric m = W.compare("实收回款", BigDecimal.ZERO, BigDecimal.ZERO, "money", true);
        assertThat(m.getCompared()).isTrue();
        assertThat(m.getDelta()).isNull();
        assertThat(m.getPrevious()).isEqualByComparingTo("0");
    }

    @Test
    void 百分比指标上月没有数据时上月为空() {
        WidgetData.Metric m = W.compare("毛利率", new BigDecimal("26.65"), null, "percent", true);
        assertThat(m.getCompared()).isTrue();
        assertThat(m.getDelta()).isNull();
        assertThat(m.getPrevious()).isNull();
    }

    @Test
    void 上月同期_月初前几天不给变化只留上月同期的数() {
        WidgetData.Metric m = W.samePeriod(W.compare("成交额", BigDecimal.ZERO, new BigDecimal("500.00"), "money", true),
                LocalDate.of(2026, 12, 5));
        assertThat(m.getPeriod()).isEqualTo("上月同期");
        assertThat(m.getDelta()).isNull();
        assertThat(m.getDeltaFormat()).isNull();
        assertThat(m.getPrevious()).isEqualByComparingTo("500.00");
    }

    @Test
    void 上月同期_第六天起给出变化() {
        WidgetData.Metric m = W.samePeriod(W.compare("成交额", new BigDecimal("600.00"), new BigDecimal("500.00"), "money", true),
                LocalDate.of(2026, 12, 6));
        assertThat(m.getDelta()).isEqualByComparingTo("20.0");
        assertThat(m.getPeriod()).isEqualTo("上月同期");
    }

    @Test
    void 上月全月_费用标明基准期() {
        WidgetData.Metric m = W.wholeMonth(W.compare("费用", new BigDecimal("80.00"), new BigDecimal("100.00"), "money", false),
                LocalDate.of(2026, 12, 20));
        assertThat(m.getPeriod()).isEqualTo("上月全月");
        assertThat(m.getDelta()).isEqualByComparingTo("-20.0");
    }

    @Test
    void 不比较的指标不带上月() {
        WidgetData.Metric m = W.metric("待发货", 3, "count", null);
        assertThat(m.getCompared()).isNull();
        assertThat(m.getPrevious()).isNull();
    }
}
