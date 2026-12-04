package com.zhul.erp.modules.finance.support;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;

/**
 * 一张业务凭证的草稿：分录按「业务项 + 往来单位 + 方向 + 币种」合并，人民币与原币分别累加。
 * 金额都是人民币（amount），外币只出现在公司账户一侧（orig 为原币）；借贷平衡只按人民币校验。
 */
public final class VoucherDraft {

    public static final String CNY = "CNY";

    /** 合并键：业务项、往来单位（类型 + ID + 名称）、方向、原币币种 */
    public record LineKey(String item, int partnerType, Long partnerId, String partnerName, int side, String currency) {
    }

    /** 合并后的金额：人民币与原币 */
    public static final class Line {
        private BigDecimal amount = BigDecimal.ZERO;
        private BigDecimal orig = BigDecimal.ZERO;

        public BigDecimal amount() {
            return amount;
        }

        public BigDecimal orig() {
            return orig;
        }
    }

    public final int category;
    public final String docType;
    public final Long docId;
    public final String docNo;
    public final String bizType;
    public final LocalDate date;
    public String action;
    /** 摘要里单号后面的部分（往来单位、结汇金额等） */
    public String partnerText = "";
    /** 库存类凭证里出现的供应商（摘要取第一个） */
    public final Set<Long> suppliers = new LinkedHashSet<>();
    /** 分析维度（spec「分录的分析维度」）：写到这张凭证的每条分录 */
    public Integer businessUnitId;
    public Long salespersonId;
    public Long soId;
    private final Map<LineKey, Line> lines = new LinkedHashMap<>();

    public VoucherDraft(int category, String docType, Long docId, String docNo, String bizType, LocalDate date, String action) {
        this.category = category;
        this.docType = docType;
        this.docId = docId;
        this.docNo = docNo;
        this.bizType = bizType;
        this.date = date;
        this.action = action;
    }

    /** 人民币分录，不带往来单位 */
    public void add(String item, int side, BigDecimal amount) {
        add(item, VoucherRules.PARTNER_NONE, null, "", side, CNY, amount, amount);
    }

    /** 人民币分录，往来单位为供应商（为空时不带往来单位） */
    public void addSupplier(String item, Long supplierId, int side, BigDecimal amount) {
        if (supplierId == null) {
            add(item, side, amount);
            return;
        }
        add(item, VoucherRules.PARTNER_SUPPLIER, supplierId, "", side, CNY, amount, amount);
        suppliers.add(supplierId);
    }

    public void add(String item, int partnerType, Long partnerId, String partnerName, int side, String currency,
                    BigDecimal orig, BigDecimal amount) {
        Line l = lines.computeIfAbsent(new LineKey(item, partnerType, partnerId, partnerName == null ? "" : partnerName, side,
                currency == null || currency.isEmpty() ? CNY : currency), k -> new Line());
        l.amount = l.amount.add(amount);
        l.orig = l.orig.add(orig);
    }

    /** 借方在前；合并后人民币与原币都为 0 的行不列 */
    public Map<LineKey, Line> lines() {
        Map<LineKey, Line> out = new LinkedHashMap<>();
        lines.entrySet().stream()
                .filter(e -> e.getValue().amount.signum() != 0 || e.getValue().orig.signum() != 0)
                .sorted(Comparator.comparingInt(e -> e.getKey().side()))
                .forEach(e -> out.put(e.getKey(), e.getValue()));
        return out;
    }

    public BigDecimal total(int side) {
        return lines.entrySet().stream().filter(e -> e.getKey().side() == side).map(e -> e.getValue().amount)
                .reduce(BigDecimal.ZERO.setScale(2), BigDecimal::add);
    }

    public String summary() {
        return (action + " " + docNo + (partnerText.isEmpty() ? "" : " " + partnerText)).trim();
    }

    /** 分录汇率：人民币为 1，外币 = 人民币 ÷ 原币（6 位，HALF_UP）；原币为 0 时为 1 */
    public static BigDecimal rate(LineKey k, Line l) {
        if (CNY.equals(k.currency()) || l.orig.signum() == 0) {
            return BigDecimal.ONE.setScale(6);
        }
        return l.amount.divide(l.orig, 6, RoundingMode.HALF_UP);
    }

    /** 作废的红字凭证：日期取作废日期，摘要动作加「作废」，每条分录人民币与原币取负 */
    public VoucherDraft reversed(LocalDate voidDate, String bizTypeVoid) {
        VoucherDraft r = new VoucherDraft(category, docType, docId, docNo, bizTypeVoid, voidDate, "作废" + action);
        r.partnerText = partnerText;
        r.businessUnitId = businessUnitId;
        r.salespersonId = salespersonId;
        r.soId = soId;
        lines.forEach((k, v) -> {
            Line n = new Line();
            n.amount = v.amount.negate();
            n.orig = v.orig.negate();
            r.lines.put(k, n);
        });
        return r;
    }

    @Override
    public String toString() {
        return summary() + " " + date;
    }
}
