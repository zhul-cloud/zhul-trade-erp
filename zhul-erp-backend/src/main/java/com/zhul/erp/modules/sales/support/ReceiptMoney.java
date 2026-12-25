package com.zhul.erp.modules.sales.support;

import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.modules.sales.constants.SalesConstants;
import com.zhul.erp.modules.sales.entity.PaymentReceiptDO;

import java.math.BigDecimal;
import java.math.RoundingMode;

/**
 * 到账的实收与人民币：实收 = 到账金额 − 平台手续费。人民币到账汇率为 1；外币到账登记时为「未结汇」，
 * 人民币按记账汇率（所属单据的下单汇率，见 FxRates）折算并锁定，之后结汇不改变它，差额进汇兑差异单（spec finance/fx-settlement）。
 * 毛额折算 amount_cny 按同一汇率，HALF_UP 2 位。
 */
public final class ReceiptMoney {

    private ReceiptMoney() {
    }

    public static void apply(PaymentReceiptDO r, BigDecimal amount, BigDecimal platformFee, BigDecimal bookRate) {
        BigDecimal fee = platformFee == null ? BigDecimal.ZERO : platformFee.setScale(2, RoundingMode.HALF_UP);
        if (fee.signum() < 0) {
            throw new BizException("平台手续费不能为负");
        }
        if (fee.compareTo(amount) > 0) {
            throw new BizException("平台手续费不能超过付款金额");
        }
        BigDecimal net = amount.subtract(fee);
        boolean cny = "CNY".equals(r.getCurrencyCode());
        r.setRateSource(cny ? SalesConstants.RATE_SYSTEM : SalesConstants.RATE_BOOK);
        r.setSettledAmount(BigDecimal.ZERO);
        r.setSettleStatus(cny ? SalesConstants.SETTLE_NA : SalesConstants.SETTLE_NONE);
        r.setAmount(amount);
        r.setPlatformFee(fee);
        r.setNetAmount(net);
        book(r, cny ? BigDecimal.ONE.setScale(6) : bookRate);
    }

    /** 定下记账汇率，毛额与实收人民币按它折算（各自 HALF_UP 2 位） */
    public static void book(PaymentReceiptDO r, BigDecimal rate) {
        r.setExchangeRate(rate);
        r.setBookRate(rate);
        r.setAmountCny(r.getAmount().multiply(rate).setScale(2, RoundingMode.HALF_UP));
        r.setNetAmountCny(r.getNetAmount().multiply(rate).setScale(2, RoundingMode.HALF_UP));
    }

    /**
     * 人民币收款（spec sales/payment-receipt「人民币收取外币单据」）：外币单据用人民币账户收款。
     * 抵扣金额按单据币种计入已到账；人民币直接取实收人民币（不由汇率反乘，避免尾差），
     * 汇率 = 实收人民币 ÷ 抵扣金额（6 位，HALF_UP），登记即确定，结汇状态不适用。
     */
    public static void applyRmb(PaymentReceiptDO r, BigDecimal offset, BigDecimal receivedCny) {
        BigDecimal amount = offset == null ? BigDecimal.ZERO : offset.setScale(2, RoundingMode.HALF_UP);
        BigDecimal cny = receivedCny == null ? BigDecimal.ZERO : receivedCny.setScale(2, RoundingMode.HALF_UP);
        if (amount.signum() <= 0) {
            throw new BizException("抵扣金额需要大于 0");
        }
        if (cny.signum() <= 0) {
            throw new BizException("实收人民币需要大于 0");
        }
        r.setReceivedCurrency(CNY);
        r.setReceivedAmount(cny);
        r.setRateSource(SalesConstants.RATE_RMB);
        r.setSettledAmount(BigDecimal.ZERO);
        r.setSettleStatus(SalesConstants.SETTLE_NA);
        r.setAmount(amount);
        r.setPlatformFee(BigDecimal.ZERO);
        r.setNetAmount(amount);
        r.setExchangeRate(cny.divide(amount, 6, RoundingMode.HALF_UP));
        r.setBookRate(r.getExchangeRate());
        r.setAmountCny(cny);
        r.setNetAmountCny(cny);
    }

    /** 是否人民币收款（外币单据、收款账户为人民币） */
    public static boolean isRmb(PaymentReceiptDO r) {
        return CNY.equals(r.getReceivedCurrency()) && !CNY.equals(r.getCurrencyCode());
    }

    private static final String CNY = "CNY";
}
