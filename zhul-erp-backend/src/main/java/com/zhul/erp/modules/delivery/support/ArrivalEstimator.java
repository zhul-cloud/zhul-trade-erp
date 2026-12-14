package com.zhul.erp.modules.delivery.support;

import com.zhul.erp.modules.purchase.support.PurchaseLinks;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Map;
import java.util.Objects;

/**
 * 订单型号行的到货件数与预计到货日期（openspec sales-shipping-workbench 决策 3、4）。纯计算，不查库。
 * <p>
 * 已到 = 需采购数量与合格入库数量的较小值，没有采购需求的型号视为已到。未到的部分按最晚的一段推算基准日期：
 * 在途取在途发货单预计到货日期中最晚的；已下单未发取采购订单预计发货日期中最晚的 + 默认运输天数；
 * 待采购取销售日期 + 货期上限天数 + 默认运输天数。任何一段推算不出时整行推算不出。
 */
public final class ArrivalEstimator {

    /** 货期（字典 inquiry_lead_time）→ 上限天数；8 周以上（9）与未填推算不出 */
    static final Map<Integer, Integer> LEAD_DAYS = Map.of(1, 0, 2, 2, 3, 3, 4, 5, 5, 7, 6, 14, 7, 28, 8, 56);

    public static final int MAX_BUFFER_DAYS = 90;

    private static final DateTimeFormatter MD = DateTimeFormatter.ofPattern("MM-dd");

    private ArrivalEstimator() {
    }

    /** 需要的数量（扣掉删除的采购需求）与已到数量 */
    /**
     * 一行的到货：need 为订购数量，arrived 为已到（含不需采购的部分），stock 为不需采购的部分
     * （仓库有库存、系统外采购、不跟踪采购的整行），从没导出过的订单里这部分不算「新到」。
     */
    public record Arrival(int need, int arrived, int stock) {
        public int pending() {
            return Math.max(0, need - arrived);
        }
    }

    /**
     * 推算结果。base 为空表示推算不出；late 为推算日期早于今天（已超时）。basis 是系统内看的依据。
     */
    public record Estimate(LocalDate base, String basis, boolean late) {
        static final Estimate NONE = new Estimate(null, "", false);

        /** 能直接用来加风险天数的日期 */
        public LocalDate usable() {
            return late ? null : base;
        }
    }

    public static Arrival arrival(PurchaseLinks.ItemPurchase p, int quantity) {
        if (p == null || !p.tracked()) {
            return new Arrival(quantity, quantity, quantity);
        }
        int stock = Math.min(quantity, Math.max(0, p.removed()));
        return new Arrival(quantity, Math.min(quantity, stock + Math.max(0, p.received())), stock);
    }

    public static Estimate estimate(PurchaseLinks.ItemPurchase p, int quantity, LocalDate salesDate, Integer leadTime,
                                    String leadLabel, int defaultDays, LocalDate today) {
        Arrival a = arrival(p, quantity);
        if (a.pending() == 0 || p == null) {
            return Estimate.NONE;
        }
        PurchaseLinks.Goods g = p.goods(quantity);
        LocalDate base = null;
        String basis = null;
        if (g.inTransit() > 0) {
            PurchaseLinks.Transit last = null;
            for (PurchaseLinks.Transit t : p.transits()) {
                if (t.expectedArrival() == null) {
                    return new Estimate(null, "在途 · 发货单没有预计到货日期", false);
                }
                if (last == null || t.expectedArrival().isAfter(last.expectedArrival())) {
                    last = t;
                }
            }
            if (last != null) {
                base = last.expectedArrival();
                basis = "在途 · " + (last.carrier() == null || last.carrier().isBlank() ? "" : last.carrier().trim() + " ")
                        + "预计 " + MD.format(base) + " 到";
            }
        }
        if (g.pendingShip() > 0) {
            LocalDate ship = p.orders().stream().map(PurchaseLinks.PoRef::expectedShipDate).filter(Objects::nonNull)
                    .max(LocalDate::compareTo).orElse(null);
            if (ship == null) {
                return new Estimate(null, "已下单 · 采购订单没有预计发货日期", false);
            }
            LocalDate d = ship.plusDays(defaultDays);
            if (base == null || d.isAfter(base)) {
                base = d;
                basis = "已下单 · 预计 " + MD.format(ship) + " 发货 + " + defaultDays + " 天";
            }
        }
        if (g.pendingPurchase() > 0) {
            Integer lead = leadTime == null ? null : LEAD_DAYS.get(leadTime);
            String label = leadLabel == null || leadLabel.isBlank() ? "" : " " + leadLabel.trim();
            if (lead == null || salesDate == null) {
                return new Estimate(null, "待采购 · 货期" + (label.isEmpty() ? "未填" : label + "，推算不出"), false);
            }
            LocalDate d = salesDate.plusDays((long) lead + defaultDays);
            if (base == null || d.isAfter(base)) {
                base = d;
                basis = "待采购 · 货期" + label;
            }
        }
        if (base == null) {
            // 采购单已收货但合格数量不足（如不良待处理）：没有可以推算的一段
            return new Estimate(null, "等待补货", false);
        }
        boolean late = base.isBefore(today);
        return new Estimate(base, late ? basis.split(" · ")[0] + "已超时（预计 " + MD.format(base) + "）" : basis, late);
    }

    /** 给客户的日期：手填的优先；否则推算日期 + 风险天数；推算不出或已超时为空（清单写 TBC） */
    public static LocalDate customerDate(Estimate e, Integer bufferDays, LocalDate manualDate) {
        if (manualDate != null) {
            return manualDate;
        }
        LocalDate base = e == null ? null : e.usable();
        if (base == null) {
            return null;
        }
        return base.plusDays(clampBuffer(bufferDays));
    }

    public static int clampBuffer(Integer days) {
        if (days == null || days < 0) {
            return 0;
        }
        return Math.min(days, MAX_BUFFER_DAYS);
    }
}
