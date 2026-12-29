package com.zhul.erp.modules.listing;

import com.zhul.erp.modules.listing.support.ListingPrice;
import com.zhul.erp.modules.listing.support.ListingPrice.*;
import com.zhul.erp.modules.quotation.support.QuotationPricing.Suggestion;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/** spec product/listing-sheet「价格」 */
class ListingPriceTest {

    private static final LocalDate D = LocalDate.of(2026, 12, 1);
    private static final Usd USD = new Usd(new BigDecimal("7.200000"), LocalDateTime.of(2026, 12, 1, 9, 0));
    private static final Suggestion M10 = new Suggestion(new BigDecimal("10"), new BigDecimal("8"), "全新原装 10%");

    private static BigDecimal n(String v) {
        return new BigDecimal(v);
    }

    private static Sale sale(String amount, String currency, String rate) {
        return new Sale(new Money(n(amount), currency, rate == null ? null : n(rate)), "销售订单", "SO1", D);
    }

    private static Cost cost(String cny) {
        return new Cost(n(cny), "询价最低价", D);
    }

    private static Reference ref(String amount, String currency, String rate) {
        return new Reference(new Money(n(amount), currency, rate == null ? null : n(rate)), "示例平台", D);
    }

    private static void is(String amount, String source, Base b) {
        assertEquals(n(amount), b.amount());
        assertEquals(source, b.source());
    }

    @Test
    void order_manual_sale_cost_reference_none() {
        is("99.99", ListingPrice.MANUAL, ListingPrice.base(n("99.985"), sale("120", "USD", null), cost("720"), M10, ref("80", "USD", null), USD));
        is("120.00", ListingPrice.SALE, ListingPrice.base(null, sale("120", "USD", null), cost("720"), M10, ref("80", "USD", null), USD));
        Base c = ListingPrice.base(null, null, cost("720.00"), M10, ref("80", "USD", null), USD);
        is("111.11", ListingPrice.COST, c);
        assertEquals(n("10"), c.marginRate());
        is("80.00", ListingPrice.REFERENCE, ListingPrice.base(null, null, null, M10, ref("80", "USD", null), USD));
        assertNull(ListingPrice.base(null, null, null, null, null, null).amount());
    }

    @Test
    void currency_goesThroughCny() {
        is("108.33", ListingPrice.SALE, ListingPrice.base(null, sale("100", "EUR", "7.8"), null, null, null, USD));
        is("100.00", ListingPrice.SALE, ListingPrice.base(null, sale("720", "CNY", "1"), null, null, null, USD));
        is("10.00", ListingPrice.REFERENCE, ListingPrice.base(null, sale("100", "EUR", null), null, null, ref("72", "CNY", "1"), USD));
        assertNull(ListingPrice.base(null, sale("720", "CNY", "1"), cost("720"), M10, ref("72", "CNY", "1"), null).amount(), "没有美元汇率");
        is("5.00", ListingPrice.SALE, ListingPrice.base(null, sale("5", "USD", null), null, null, null, new Usd(BigDecimal.ZERO, null)));
    }

    @Test
    void zero_negative_tiny_huge() {
        is("80.00", ListingPrice.REFERENCE, ListingPrice.base(n("0"), sale("0", "USD", null), cost("0"), M10, ref("80", "USD", null), USD));
        is("80.00", ListingPrice.REFERENCE, ListingPrice.base(n("-1"), sale("-5", "USD", null), cost("-1"), M10, ref("80", "USD", null), USD));
        assertNull(ListingPrice.base(null, sale("0.004", "USD", null), cost("0.001"), M10, ref("0.001", "USD", null), USD).amount(), "舍入后为 0 不算有价");
        is("154320987654320.99", ListingPrice.COST, ListingPrice.base(null, null, cost("999999999999999.99"), M10, null, USD));
    }

    @Test
    void cost_needsUsableMargin() {
        for (Suggestion s : new Suggestion[] {null, new Suggestion(null, null, ""), new Suggestion(n("100"), null, ""), new Suggestion(n("-1"), null, "")}) {
            is("80.00", ListingPrice.REFERENCE, ListingPrice.base(null, null, cost("720"), s, ref("80", "USD", null), USD));
        }
        is("100.00", ListingPrice.COST, ListingPrice.base(null, null, cost("720"), new Suggestion(n("0"), null, ""), null, USD));
    }

    @Test
    void tiers_discount_margin_floor() {
        Base b = ListingPrice.base(null, null, cost("720"), M10, null, USD);
        List<Tier> t = ListingPrice.tiers(b, List.of(new Rule(1, BigDecimal.ZERO), new Rule(5, n("2")), new Rule(10, n("4"))), 4, M10.floorRate());
        assertEquals(List.of(n("111.11"), n("108.89"), n("106.67")), t.stream().map(Tier::price).toList());
        assertEquals(n("10.00"), t.get(0).marginRate());
        assertEquals(n("8.16"), t.get(1).marginRate());
        assertFalse(t.get(1).belowFloor());
        assertTrue(t.get(2).belowFloor());
        assertEquals(1, ListingPrice.tiers(b, List.of(), 4, null).size());
        assertEquals(1, ListingPrice.tiers(b, null, 4, null).get(0).minQty());
        assertEquals(2, ListingPrice.tiers(b, List.of(new Rule(1, null), new Rule(2, n("1")), new Rule(3, n("2"))), 2, null).size());
        assertEquals(List.of(), ListingPrice.tiers(ListingPrice.base(null, null, null, null, null, USD), null, 4, null));
        Base noCost = ListingPrice.base(null, sale("0.01", "USD", null), null, null, null, USD);
        assertNull(ListingPrice.tiers(noCost, null, 4, n("8")).get(0).marginRate());
        Base noRate = ListingPrice.base(null, sale("1", "USD", null), cost("5"), M10, null, null);
        assertNull(ListingPrice.tiers(noRate, null, 4, n("8")).get(0).marginRate());
        Base cent = ListingPrice.base(null, sale("0.01", "USD", null), cost("5"), M10, null, USD);
        assertNull(ListingPrice.tiers(cent, List.of(new Rule(1, n("99"))), 4, n("8")).get(0).marginRate(), "单价舍入为 0");
    }

    @Test
    void rules_areChecked() {
        assertNull(ListingPrice.check(List.of(new Rule(1, n("0")), new Rule(5, n("2.5"))), 4));
        assertNotNull(ListingPrice.check(List.of(new Rule(1, n("0")), new Rule(5, n("1"))), 1));
        for (Rule bad : List.of(new Rule(0, n("0")), new Rule(1, null), new Rule(1, n("-1")), new Rule(1, n("100")), new Rule(1, n("1.234")))) {
            assertNotNull(ListingPrice.check(List.of(bad), 4));
        }
        assertNotNull(ListingPrice.check(List.of(new Rule(5, n("1")), new Rule(5, n("2"))), 4));
        assertNotNull(ListingPrice.check(List.of(new Rule(1, n("3")), new Rule(5, n("2"))), 4));
    }
}
