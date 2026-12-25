package com.zhul.erp.modules.finance.support;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.YearMonth;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** 业务凭证里外币到账的人民币（spec finance/business-voucher）：金额 HALF_UP 2 位、汇率 6 位 */
class VoucherFxBookTest {

    private static final YearMonth NOV = YearMonth.of(2026, 11);
    private static final YearMonth DEC = YearMonth.of(2026, 12);
    private static final BigDecimal RATE = d("6.55");

    private static BigDecimal d(String s) {
        return new BigDecimal(s);
    }

    private static VoucherFxBook.Part part(long id, YearMonth m, String amount, String cny) {
        return new VoucherFxBook.Part(id, m, d(amount), d(cny));
    }

    private static VoucherFxBook.Book book(String net, boolean rule, VoucherFxBook.Part... parts) {
        return VoucherFxBook.of(d(net), RATE, NOV, rule, List.of(parts));
    }

    @Test
    void 没有结汇_按下单汇率() {
        VoucherFxBook.Book b = book("9980.00", true);
        assertEquals(d("65369.00"), b.bankCny());
        assertEquals(RATE, b.rate());
    }

    @Test
    void 当月全部结汇_按结汇汇率() {
        VoucherFxBook.Book b = book("9980.00", true, part(1, NOV, "9980.00", "66866.00"));
        assertEquals(d("66866.00"), b.bankCny());
        assertEquals(d("6.700000"), b.rate());
        assertEquals(d("66866.00"), b.values().get(1L));
    }

    @Test
    void 部分当月_其余跨月_转出合计等于入账() {
        VoucherFxBook.Book b = book("1000.00", true, part(1, NOV, "400.00", "2680.00"), part(2, DEC, "333.33", "2240.00"),
                part(3, DEC, "266.67", "1790.00"));
        assertEquals(d("6610.00"), b.bankCny());
        assertEquals(d("6.610000"), b.rate());
        assertEquals(b.bankCny(), b.values().values().stream().reduce(BigDecimal.ZERO, BigDecimal::add));
    }

    @Test
    void 最后一笔取剩余账面_不留尾差() {
        VoucherFxBook.Book b = book("0.03", true, part(1, DEC, "0.01", "0.07"), part(2, DEC, "0.01", "0.07"), part(3, DEC, "0.01", "0.07"));
        assertEquals(d("0.20"), b.bankCny());
        assertEquals(d("0.07"), b.values().get(1L));
        assertEquals(d("0.06"), b.values().get(3L));
    }

    @Test
    void 旧口径整笔按记账汇率() {
        VoucherFxBook.Book b = book("1000.00", false, part(1, NOV, "400.00", "2680.00"));
        assertEquals(d("6550.00"), b.bankCny());
        assertEquals(d("2620.00"), b.values().get(1L));
    }

    @Test
    void 零与超大金额() {
        assertEquals(d("0.00"), book("0.00", true).bankCny());
        assertEquals(d("65499999999999.93"), book("9999999999999.99", true).bankCny());
    }
}
