package com.zhul.erp.modules.finance.support;

import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.finance.constants.FundConstants;
import com.zhul.erp.modules.finance.entity.FundTxnDO;
import com.zhul.erp.modules.finance.repository.FundTxnMapper;
import com.zhul.erp.modules.system.entity.SysConfigDO;
import com.zhul.erp.modules.system.repository.SysConfigMapper;
import com.zhul.erp.modules.system.service.BankAccountService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** 资金流水规则（openspec fund-accounts D4）：账户币种选金额、起算日边界、零值、冲销取反、两位 HALF_UP */
class FundLedgerTest {

    private final FundTxnMapper txns = mock(FundTxnMapper.class);
    private final SysConfigMapper configs = mock(SysConfigMapper.class);
    private final BankAccountService accounts = mock(BankAccountService.class);
    private final FundLedger ledger = new FundLedger(txns, configs, accounts);
    private static final LocalDate START = LocalDate.of(2027, 1, 1);

    @BeforeEach
    void setUp() {
        TenantContext.setTenantId(1000);
        SysConfigDO c = new SysConfigDO();
        c.setConfigValue("2027-01-01");
        when(configs.selectOne(any())).thenReturn(c);
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private FundLedger.Entry entry(LocalDate date, String amount) {
        return new FundLedger.Entry(1005, date, "CNY", amount == null ? null : new BigDecimal(amount), FundConstants.TXN_RECEIPT,
                FundConstants.SRC_RECEIPT, 1L, "SK1", null, "", "");
    }

    @Test
    void pick_accountCurrencyFirst_thenCny_elseError() {
        when(accounts.currencies(1000)).thenReturn(Set.of("USD"));
        when(accounts.currencies(1001)).thenReturn(Set.of("CNY"));
        when(accounts.currencies(1004)).thenReturn(Set.of("RUB"));
        FundLedger.Money usd = ledger.pick(1000, "USD", new BigDecimal("1000.005"), new BigDecimal("7150.00"));
        assertEquals("USD", usd.currency());
        assertEquals(new BigDecimal("1000.01"), usd.amount(), "HALF_UP 两位");
        FundLedger.Money cny = ledger.pick(1001, "USD", new BigDecimal("1000"), new BigDecimal("7150.456"));
        assertEquals("CNY", cny.currency(), "外币单据进人民币账户按人民币记");
        assertEquals(new BigDecimal("7150.46"), cny.amount());
        assertThrows(BizException.class, () -> ledger.pick(1004, "USD", BigDecimal.ONE, BigDecimal.ONE));
    }

    @Test
    void post_startDateBoundary_zeroAndNullSkipped() {
        ledger.post(entry(START.minusDays(1), "100"));
        ledger.post(entry(START, "0.00"));
        ledger.post(entry(START, "0.004"));
        verify(txns, never()).insert(any(FundTxnDO.class));
        ledger.post(entry(START, "-99999999999.99"));
        ArgumentCaptor<FundTxnDO> c = ArgumentCaptor.forClass(FundTxnDO.class);
        verify(txns, times(1)).insert(c.capture());
        assertEquals(new BigDecimal("-99999999999.99"), c.getValue().getAmount(), "起算日当天记，负值、超大金额原样两位");
        assertEquals(1000, c.getValue().getTenantId());
    }

    @Test
    void noStartDate_nothingPosted_accountNotRequired() {
        when(configs.selectOne(any())).thenReturn(null);
        ledger.post(entry(START, "100"));
        verify(txns, never()).insert(any(FundTxnDO.class));
        ledger.requireAccount(null, START, "付款");
    }

    @Test
    void requireAccount_onlyFromStartDate() {
        ledger.requireAccount(null, START.minusDays(1), "付款");
        BizException e = assertThrows(BizException.class, () -> ledger.requireAccount(null, START, "付款"));
        assertEquals("资金起算日（2027-01-01）之后的付款须选择我方账户", e.getMessage());
    }

    @Test
    void reverse_negatesEachOpenEntry_marksOriginal() {
        FundTxnDO out = new FundTxnDO();
        out.setId(1L);
        out.setTenantId(1000);
        out.setAccountId(1003);
        out.setCurrencyCode("USD");
        out.setAmount(new BigDecimal("-1000.00"));
        out.setTxnType(FundConstants.TXN_FX_OUT);
        out.setSourceType(FundConstants.SRC_FX);
        out.setSourceId(9L);
        FundTxnDO in = new FundTxnDO();
        in.setId(2L);
        in.setTenantId(1000);
        in.setAccountId(1002);
        in.setCurrencyCode("CNY");
        in.setAmount(new BigDecimal("7000.00"));
        in.setTxnType(FundConstants.TXN_FX_IN);
        in.setSourceType(FundConstants.SRC_FX);
        in.setSourceId(9L);
        when(txns.selectList(any())).thenReturn(List.of(out, in));
        when(txns.update(any(), any())).thenReturn(1);
        LocalDate day = LocalDate.of(2027, 2, 3);
        ledger.reverse(FundConstants.SRC_FX, 9L, "汇率录错", day);
        ArgumentCaptor<FundTxnDO> c = ArgumentCaptor.forClass(FundTxnDO.class);
        verify(txns, times(2)).insert(c.capture());
        assertEquals(new BigDecimal("1000.00"), c.getAllValues().get(0).getAmount());
        assertEquals(new BigDecimal("-7000.00"), c.getAllValues().get(1).getAmount());
        assertEquals(day, c.getAllValues().get(0).getTxnDate(), "冲销记在作废当天");
        assertEquals(1L, c.getAllValues().get(0).getReversalOf());
        verify(txns, times(2)).update(any(), any());
    }

    @Test
    void reverse_skipsEntryAlreadyMarkedByAnotherVoid() {
        FundTxnDO o = new FundTxnDO();
        o.setId(1L);
        o.setTenantId(1000);
        o.setAccountId(1003);
        o.setCurrencyCode("CNY");
        o.setAmount(new BigDecimal("-500.00"));
        o.setTxnType(FundConstants.TXN_CUSTOMER_REFUND);
        o.setSourceType(FundConstants.SRC_REFUND);
        o.setSourceId(7L);
        when(txns.selectList(any())).thenReturn(List.of(o));
        // 并发作废：另一个事务已把它标成已冲销，这里改到 0 行，不再冲第二次
        when(txns.update(any(), any())).thenReturn(0);
        ledger.reverse(FundConstants.SRC_REFUND, 7L, "重复作废");
        verify(txns, never()).insert(any(FundTxnDO.class));
    }
}
