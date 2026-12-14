package com.zhul.erp.modules.delivery.support;

import com.zhul.erp.modules.purchase.support.PurchaseLinks;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** spec sales/delivery-followup「到货清单」「预计到货日期与风险天数」 */
class ArrivalEstimatorTest {

    private static final LocalDate TODAY = LocalDate.of(2026, 12, 14);
    private static final LocalDate SALES = LocalDate.of(2026, 12, 1);

    /** ordered：已下采购单的数量；received：合格入库；transits：在途 */
    private static PurchaseLinks.ItemPurchase p(int ordered, int received, int shipped, List<PurchaseLinks.Transit> transits,
                                                LocalDate poShip, int removed) {
        return new PurchaseLinks.ItemPurchase(true, Set.of(), ordered, 0, received,
                List.of(new PurchaseLinks.PoRef(1L, "PO1", 2, poShip)), shipped, transits, 0, 0, removed, List.of());
    }

    private static PurchaseLinks.Transit transit(int qty, LocalDate eta) {
        return new PurchaseLinks.Transit(1L, "SD1", "顺丰", qty, eta);
    }

    // ---------------------------------------------------------------- 已到

    @Test
    void untracked_countsAsArrived() {
        assertEquals(new ArrivalEstimator.Arrival(5, 5, 5), ArrivalEstimator.arrival(null, 5), "不跟踪采购：整行算已到，也算库存");
        PurchaseLinks.ItemPurchase none = new PurchaseLinks.ItemPurchase(false, Set.of(), 0, 0, 0, List.of(), 0, List.of(), 0, 0, 0, List.of());
        assertEquals(5, ArrivalEstimator.arrival(none, 5).arrived());
    }

    @Test
    void arrived_cappedByQuantity_andRemovedCountsAsArrived() {
        assertEquals(new ArrivalEstimator.Arrival(10, 10, 0), ArrivalEstimator.arrival(p(12, 12, 12, List.of(), null, 0), 10), "多收的不算");
        // 30 件「仓库有库存」：订购仍写 100，这 30 件算已到（库存），再收到 50 件 → 已到 80
        assertEquals(new ArrivalEstimator.Arrival(100, 80, 30), ArrivalEstimator.arrival(p(70, 50, 70, List.of(), null, 30), 100),
                "不需采购的数量不从订购里扣，算已到");
        assertEquals(new ArrivalEstimator.Arrival(10, 10, 10), ArrivalEstimator.arrival(p(0, 0, 0, List.of(), null, 10), 10),
                "整行都不需采购：算全部已到");
        assertEquals(0, ArrivalEstimator.arrival(p(10, 0, 0, List.of(), null, 0), 10).arrived());
        assertEquals(new ArrivalEstimator.Arrival(0, 0, 0), ArrivalEstimator.arrival(p(0, 0, 0, List.of(), null, 0), 0), "零数量");
    }

    // ---------------------------------------------------------------- 推算

    @Test
    void fullyArrived_noEstimate() {
        ArrivalEstimator.Estimate e = ArrivalEstimator.estimate(p(10, 10, 10, List.of(), null, 0), 10, SALES, 6, "1-2周", 3, TODAY);
        assertNull(e.base());
    }

    @Test
    void inTransit_takesLatestTransit() {
        ArrivalEstimator.Estimate e = ArrivalEstimator.estimate(p(10, 4, 10,
                List.of(transit(3, LocalDate.of(2026, 12, 16)), transit(3, LocalDate.of(2026, 12, 18))), null, 0),
                10, SALES, 6, "1-2周", 3, TODAY);
        assertEquals(LocalDate.of(2026, 12, 18), e.base());
        assertEquals("在途 · 顺丰 预计 12-18 到", e.basis());
        assertFalse(e.late());
    }

    @Test
    void orderedNotShipped_poShipDatePlusTransitDays() {
        ArrivalEstimator.Estimate e = ArrivalEstimator.estimate(p(10, 4, 4, List.of(), LocalDate.of(2026, 12, 18), 0),
                10, SALES, 6, "1-2周", 3, TODAY);
        assertEquals(LocalDate.of(2026, 12, 21), e.base());
        assertEquals("已下单 · 预计 12-18 发货 + 3 天", e.basis());
    }

    @Test
    void orderedWithoutShipDate_cannotEstimate() {
        ArrivalEstimator.Estimate e = ArrivalEstimator.estimate(p(10, 4, 4, List.of(), null, 0), 10, SALES, 6, "1-2周", 3, TODAY);
        assertNull(e.base());
        assertTrue(e.basis().contains("没有预计发货日期"));
    }

    @Test
    void notPurchased_salesDatePlusLeadUpperBoundPlusTransit() {
        // 待采购 10：销售日期 12-01 + 2-4 周（28 天）+ 3 天 = 2027-01-01
        ArrivalEstimator.Estimate e = ArrivalEstimator.estimate(p(0, 0, 0, List.of(), null, 0), 10, SALES, 7, "2-4周", 3, TODAY);
        assertEquals(LocalDate.of(2027, 1, 1), e.base());
        assertEquals("待采购 · 货期 2-4周", e.basis());
    }

    @Test
    void leadTimeOver8WeeksOrMissing_cannotEstimate() {
        assertNull(ArrivalEstimator.estimate(p(0, 0, 0, List.of(), null, 0), 10, SALES, 9, "8周以上", 3, TODAY).base());
        assertNull(ArrivalEstimator.estimate(p(0, 0, 0, List.of(), null, 0), 10, SALES, null, null, 3, TODAY).base());
        assertNull(ArrivalEstimator.estimate(p(0, 0, 0, List.of(), null, 0), 10, null, 6, "1-2周", 3, TODAY).base(), "没有销售日期");
    }

    @Test
    void mixedSegments_takesLatest() {
        // 在途 3 件 12-16 到；已下单未发 3 件 12-20 发 + 3 = 12-23；取最晚
        ArrivalEstimator.Estimate e = ArrivalEstimator.estimate(p(10, 4, 7,
                List.of(transit(3, LocalDate.of(2026, 12, 16))), LocalDate.of(2026, 12, 20), 0), 10, SALES, 6, "1-2周", 3, TODAY);
        assertEquals(LocalDate.of(2026, 12, 23), e.base());
        assertTrue(e.basis().startsWith("已下单"));
    }

    @Test
    void pastDate_isLate_notUsable() {
        ArrivalEstimator.Estimate e = ArrivalEstimator.estimate(p(10, 4, 10, List.of(transit(6, LocalDate.of(2026, 12, 11))), null, 0),
                10, SALES, 6, "1-2周", 3, TODAY);
        assertTrue(e.late());
        assertNull(e.usable());
        assertEquals("在途已超时（预计 12-11）", e.basis());
        assertNull(ArrivalEstimator.customerDate(e, 5, null), "已超时又没手填：TBC");
        assertEquals(LocalDate.of(2026, 12, 30), ArrivalEstimator.customerDate(e, 5, LocalDate.of(2026, 12, 30)), "手填优先");
    }

    @Test
    void todayIsNotLate() {
        ArrivalEstimator.Estimate e = ArrivalEstimator.estimate(p(10, 4, 10, List.of(transit(6, TODAY)), null, 0),
                10, SALES, 6, "1-2周", 3, TODAY);
        assertFalse(e.late());
    }

    // ---------------------------------------------------------------- 风险天数

    @Test
    void customerDate_baseplusBuffer_clamped() {
        ArrivalEstimator.Estimate e = new ArrivalEstimator.Estimate(LocalDate.of(2026, 12, 16), "", false);
        assertEquals(LocalDate.of(2026, 12, 19), ArrivalEstimator.customerDate(e, 3, null));
        assertEquals(LocalDate.of(2026, 12, 16), ArrivalEstimator.customerDate(e, null, null), "默认 0 天");
        assertEquals(LocalDate.of(2026, 12, 16), ArrivalEstimator.customerDate(e, -5, null), "负数按 0");
        assertEquals(LocalDate.of(2027, 3, 16), ArrivalEstimator.customerDate(e, 500, null), "最多 90 天");
        assertNull(ArrivalEstimator.customerDate(new ArrivalEstimator.Estimate(null, "", false), 3, null), "推算不出：TBC");
        assertNull(ArrivalEstimator.customerDate(null, 3, null));
    }
}
