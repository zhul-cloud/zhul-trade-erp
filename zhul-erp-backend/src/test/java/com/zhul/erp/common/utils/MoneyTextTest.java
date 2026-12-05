package com.zhul.erp.common.utils;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;

/** 日志金额统一写法：币种代码 + 千分位两位小数（HALF_UP），UI-139 第 4 批 */
class MoneyTextTest {

    @Test
    void currencyCodeWithThousandsSeparator() {
        assertThat(MoneyText.of("CNY", new BigDecimal("3346.2"))).isEqualTo("CNY 3,346.20");
        assertThat(MoneyText.of("USD", new BigDecimal("468"))).isEqualTo("USD 468.00");
        assertThat(MoneyText.of("RUB", new BigDecimal("123456789012.345"))).isEqualTo("RUB 123,456,789,012.35");
    }

    @Test
    void boundaryValues() {
        assertThat(MoneyText.of("CNY", BigDecimal.ZERO)).isEqualTo("CNY 0.00");
        assertThat(MoneyText.of("CNY", null)).isEqualTo("CNY 0.00");
        assertThat(MoneyText.of("USD", new BigDecimal("-1000.005"))).isEqualTo("USD -1,000.01");
        assertThat(MoneyText.of(null, new BigDecimal("8000"))).isEqualTo("8,000.00");
        assertThat(MoneyText.of(" ", new BigDecimal("0.005"))).isEqualTo("0.01");
        assertThat(MoneyText.number(new BigDecimal("0.004"))).isEqualTo("0.00");
    }
}
