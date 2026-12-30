package com.zhul.erp.modules.finance.service;

import com.zhul.erp.modules.finance.entity.ExpenseDO;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/** spec finance/expense「月度费用登记」：默认月份、发生日期、名称改月份、分摊到某月的金额 */
class MonthlyExpenseRulesTest {

    private static final YearMonth NOV = YearMonth.of(2026, 11);
    private static final YearMonth DEC = YearMonth.of(2026, 12);
    private static final YearMonth JAN = YearMonth.of(2027, 1);

    @Test
    void defaultMonth_until15thIsLastMonth() {
        assertEquals(DEC, MonthlyExpenseService.defaultMonth(LocalDate.of(2027, 1, 1)));
        assertEquals(DEC, MonthlyExpenseService.defaultMonth(LocalDate.of(2027, 1, 15)));
        assertEquals(JAN, MonthlyExpenseService.defaultMonth(LocalDate.of(2027, 1, 16)));
    }

    @Test
    void occurDate_monthEndOrToday() {
        assertEquals(LocalDate.of(2026, 12, 31), MonthlyExpenseService.occurDate(DEC, LocalDate.of(2027, 1, 2)));
        assertEquals(LocalDate.of(2026, 12, 30), MonthlyExpenseService.occurDate(DEC, LocalDate.of(2026, 12, 30)));
        assertEquals(LocalDate.of(2026, 12, 31), MonthlyExpenseService.occurDate(DEC, LocalDate.of(2026, 12, 31)));
    }

    @Test
    void rename_onlyTheSourceMonth() {
        assertEquals("12月份房租", MonthlyExpenseService.rename("11月份房租", NOV, DEC));
        assertEquals("2026-12 平台费", MonthlyExpenseService.rename("2026-11 平台费", NOV, DEC));
        assertEquals("2027年1月房租", MonthlyExpenseService.rename("2026年12月房租", DEC, JAN));
        assertEquals("27年01月水电", MonthlyExpenseService.rename("26年012月水电", DEC, JAN));
        assertEquals("1月水电", MonthlyExpenseService.rename("12月水电", DEC, JAN));
        assertEquals("02月水电", MonthlyExpenseService.rename("01月水电", JAN, JAN.plusMonths(1)));
        // 别的月份、别的年份不动
        assertEquals("11月补 10月水电", MonthlyExpenseService.rename("11月补 10月水电", DEC, JAN));
        assertEquals("2025年11月年费", MonthlyExpenseService.rename("2025年11月年费", NOV, DEC));
        assertEquals("CRM 使用费", MonthlyExpenseService.rename("CRM 使用费", NOV, DEC));
    }

    @Test
    void shareOf_lastMonthTakesTheRemainder() {
        ExpenseDO e = new ExpenseDO();
        e.setAmountCny(new BigDecimal("100.00"));
        e.setAmortizeMonths(3);
        e.setOccurDate(LocalDate.of(2026, 11, 20));
        assertNull(MonthlyExpenseService.shareOf(e, YearMonth.of(2026, 10)));
        assertEquals(new BigDecimal("33.33"), MonthlyExpenseService.shareOf(e, NOV));
        assertEquals(new BigDecimal("33.34"), MonthlyExpenseService.shareOf(e, JAN));
        assertNull(MonthlyExpenseService.shareOf(e, YearMonth.of(2027, 2)));
    }
}
