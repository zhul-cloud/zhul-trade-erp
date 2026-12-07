package com.zhul.erp.modules.finance.support;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.finance.constants.FundConstants;
import com.zhul.erp.modules.finance.entity.FundTxnDO;
import com.zhul.erp.modules.finance.repository.FundTxnMapper;
import com.zhul.erp.modules.system.entity.SysConfigDO;
import com.zhul.erp.modules.system.repository.SysConfigMapper;
import com.zhul.erp.modules.system.service.BankAccountService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 资金流水（openspec fund-accounts D4）：单据保存时 {@link #post}、作废时 {@link #reverse}，与单据在同一事务里写入。
 * 只记起算日当天及以后的单据；余额 = 期初 + 流水合计，查询时计算。金额两位小数 HALF_UP。
 */
@Component
@RequiredArgsConstructor
public class FundLedger {

    private static final String CNY = "CNY";

    private final FundTxnMapper txnMapper;
    private final SysConfigMapper configMapper;
    private final BankAccountService accounts;

    /** 一笔流水 */
    public record Entry(Integer accountId, LocalDate date, String currency, BigDecimal amount, int type,
                        String sourceType, Long sourceId, String sourceNo, Integer businessUnitId, String counterparty, String note) {
    }

    /** 记到账户上的币种与金额 */
    public record Money(String currency, BigDecimal amount) {
    }

    // ---------------------------------------------------------------- 起算日

    /** 当前租户的资金起算日；未设置返回 null */
    public LocalDate startDate() {
        SysConfigDO row = configMapper.selectOne(new LambdaQueryWrapper<SysConfigDO>()
                .eq(SysConfigDO::getConfigKey, FundConstants.CONFIG_START_DATE)
                .eq(SysConfigDO::getTenantId, tenantId())
                .isNull(SysConfigDO::getDeletedAt)
                .last("LIMIT 1"));
        if (row == null || !StringUtils.hasText(row.getConfigValue())) {
            return null;
        }
        try {
            return LocalDate.parse(row.getConfigValue().trim());
        } catch (DateTimeParseException e) {
            return null;
        }
    }

    /** 该日期的单据是否记流水 */
    public boolean active(LocalDate date) {
        LocalDate start = startDate();
        return start != null && date != null && !date.isBefore(start);
    }

    /** 起算日后的单据必须有我方账户（D9） */
    public void requireAccount(Number accountId, LocalDate date, String what) {
        if (accountId == null && active(date)) {
            throw new BizException("资金起算日（" + startDate() + "）之后的" + what + "须选择我方账户");
        }
    }

    // ---------------------------------------------------------------- 金额选择

    /**
     * 按账户币种选金额（D4）：账户有单据币种记原币，否则记人民币；两者都没有时报错。
     */
    public Money pick(Integer accountId, String docCurrency, BigDecimal amount, BigDecimal amountCny) {
        Set<String> cur = accounts.currencies(accountId);
        if (docCurrency != null && cur.contains(docCurrency)) {
            return new Money(docCurrency, scale(amount));
        }
        if (cur.contains(CNY)) {
            return new Money(CNY, scale(amountCny));
        }
        throw new BizException("所选账户没有 " + docCurrency + "，也没有人民币，请换一个账户或先在资金账户里加上这个币种");
    }

    // ---------------------------------------------------------------- 记账

    /** 写一笔流水；账户为空、金额为零或日期早于起算日时不记 */
    public void post(Entry e) {
        // 先按两位小数四舍五入（HALF_UP）再判零：0.004 这类舍入后为零的不记
        if (e.accountId() == null || e.amount() == null || scale(e.amount()).signum() == 0 || !active(e.date())) {
            return;
        }
        FundTxnDO t = new FundTxnDO();
        t.setTenantId(tenantId());
        t.setAccountId(e.accountId());
        t.setCurrencyCode(e.currency());
        t.setTxnDate(e.date());
        t.setAmount(scale(e.amount()));
        t.setTxnType(e.type());
        t.setSourceType(e.sourceType());
        t.setSourceId(e.sourceId());
        t.setSourceNo(e.sourceNo() == null ? "" : e.sourceNo());
        t.setBusinessUnitId(e.businessUnitId());
        t.setCounterparty(cut(e.counterparty(), 128));
        t.setNote(cut(e.note(), 200));
        t.setReversed(0);
        txnMapper.insert(t);
    }

    /** 单据作废：把它还没冲销的流水各冲一笔，日期为作废当天（D4） */
    public void reverse(String sourceType, Long sourceId, String note) {
        reverse(sourceType, sourceId, note, LocalDate.now());
    }

    /** 按指定日期冲销（对账作废冲在对账日当天） */
    public void reverse(String sourceType, Long sourceId, String note, LocalDate date) {
        List<FundTxnDO> open = txnMapper.selectList(new LambdaQueryWrapper<FundTxnDO>()
                .eq(FundTxnDO::getTenantId, tenantId())
                .eq(FundTxnDO::getSourceType, sourceType).eq(FundTxnDO::getSourceId, sourceId)
                .isNull(FundTxnDO::getReversalOf).eq(FundTxnDO::getReversed, 0).isNull(FundTxnDO::getDeletedAt)
                .orderByAsc(FundTxnDO::getId));
        for (FundTxnDO o : open) {
            // 先把原流水标为已冲销（带 reversed=0 条件）：同一单据并发作废时只有一个事务改得到，另一个跳过，不会冲两次
            int marked = txnMapper.update(null, new LambdaUpdateWrapper<FundTxnDO>()
                    .set(FundTxnDO::getReversed, 1).set(FundTxnDO::getUpdateTime, java.time.LocalDateTime.now())
                    .eq(FundTxnDO::getId, o.getId()).eq(FundTxnDO::getReversed, 0));
            if (marked == 0) {
                continue;
            }
            FundTxnDO r = new FundTxnDO();
            r.setTenantId(o.getTenantId());
            r.setAccountId(o.getAccountId());
            r.setCurrencyCode(o.getCurrencyCode());
            r.setTxnDate(date);
            r.setAmount(o.getAmount().negate());
            r.setTxnType(o.getTxnType());
            r.setSourceType(o.getSourceType());
            r.setSourceId(o.getSourceId());
            r.setSourceNo(o.getSourceNo());
            r.setBusinessUnitId(o.getBusinessUnitId());
            r.setCounterparty(o.getCounterparty());
            r.setNote(cut("作废冲销" + (StringUtils.hasText(note) ? "：" + note : ""), 200));
            r.setReversalOf(o.getId());
            r.setReversed(0);
            txnMapper.insert(r);
        }
    }

    /** 单据换了事业部（到账认领、取消认领）：它的流水（含冲销）跟着改，账户流水按事业部筛选才准 */
    public void retag(String sourceType, Long sourceId, Integer businessUnitId) {
        txnMapper.update(null, new LambdaUpdateWrapper<FundTxnDO>()
                .set(FundTxnDO::getBusinessUnitId, businessUnitId).set(FundTxnDO::getUpdateTime, java.time.LocalDateTime.now())
                .eq(FundTxnDO::getTenantId, tenantId()).eq(FundTxnDO::getSourceType, sourceType)
                .eq(FundTxnDO::getSourceId, sourceId).isNull(FundTxnDO::getDeletedAt));
    }

    // ---------------------------------------------------------------- 余额

    /** 截至某日结束时的流水合计（不含期初），null 表示不限日期 */
    public BigDecimal movement(Integer accountId, String currency, LocalDate asOf) {
        QueryWrapper<FundTxnDO> w = new QueryWrapper<FundTxnDO>().select("COALESCE(SUM(amount), 0) AS total")
                .eq("tenant_id", tenantId()).eq("account_id", accountId).eq("currency_code", currency).isNull("deleted_at");
        if (asOf != null) {
            w.le("txn_date", asOf);
        }
        List<Map<String, Object>> rows = txnMapper.selectMaps(w);
        Object v = rows.isEmpty() || rows.get(0) == null ? null : rows.get(0).get("total");
        return v == null ? BigDecimal.ZERO.setScale(2) : new BigDecimal(v.toString()).setScale(2, RoundingMode.HALF_UP);
    }

    public static BigDecimal scale(BigDecimal v) {
        return v == null ? BigDecimal.ZERO.setScale(2) : v.setScale(2, RoundingMode.HALF_UP);
    }

    private static String cut(String s, int max) {
        if (s == null) {
            return "";
        }
        return s.length() > max ? s.substring(0, max) : s;
    }

    private static int tenantId() {
        Integer t = TenantContext.getTenantId();
        return t == null ? 0 : t;
    }
}
