package com.zhul.erp.modules.finance.support;

import com.zhul.erp.modules.finance.constants.FinanceConstants;
import com.zhul.erp.modules.finance.constants.FundConstants;
import com.zhul.erp.modules.finance.entity.CustomerRefundDO;
import com.zhul.erp.modules.finance.entity.PaymentDO;
import com.zhul.erp.modules.sales.constants.SalesConstants;
import com.zhul.erp.modules.sales.entity.PaymentReceiptDO;
import com.zhul.erp.modules.sales.support.ReceiptMoney;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;

/**
 * 各类单据记资金流水的规则（openspec fund-accounts D4），与单据同一事务调用：
 * 收款记到账净额（人民币钱包收款记实收人民币），余额抵扣不记；付款、报销、客户退款记支出，供应商退款记收入。
 */
@Component
@RequiredArgsConstructor
public class FundPosting {

    private final FundLedger ledger;

    // ---------------------------------------------------------------- 收款

    public void receipt(PaymentReceiptDO r, String counterparty) {
        if (r.getBankAccountId() == null || SalesConstants.METHOD_CREDIT.equals(r.getPaymentMethod())
                || r.getKind() == null || r.getKind() != SalesConstants.KIND_RECEIPT) {
            return;
        }
        FundLedger.Money m = ReceiptMoney.isRmb(r)
                ? new FundLedger.Money("CNY", FundLedger.scale(r.getReceivedAmount()))
                : ledger.pick(r.getBankAccountId(), r.getCurrencyCode(), r.getNetAmount(), r.getNetAmountCny());
        ledger.post(new FundLedger.Entry(r.getBankAccountId(), r.getReceiptDate(), m.currency(), m.amount(), FundConstants.TXN_RECEIPT,
                FundConstants.SRC_RECEIPT, r.getId(), r.getReceiptNo(), r.getBusinessUnitId(), counterparty,
                r.getPaymentMethodName() == null ? "" : r.getPaymentMethodName()));
    }

    /** 到账认领、取消认领后事业部变了，流水跟着改 */
    public void retagReceipt(PaymentReceiptDO r) {
        ledger.retag(FundConstants.SRC_RECEIPT, r.getId(), r.getBusinessUnitId());
    }

    public void voidReceipt(PaymentReceiptDO r, String reason) {
        ledger.reverse(FundConstants.SRC_RECEIPT, r.getId(), reason);
    }

    // ---------------------------------------------------------------- 付款单（含报销付款、供应商退款、账户扣款）

    public void payment(PaymentDO p, Integer businessUnitId) {
        if (p.getBankAccountId() == null) {
            return;
        }
        Integer account = Math.toIntExact(p.getBankAccountId());
        int kind = p.getKind() == null ? FinanceConstants.KIND_PAYMENT : p.getKind();
        int type;
        int sign;
        if (kind == FinanceConstants.KIND_REFUND) {
            type = FundConstants.TXN_SUPPLIER_REFUND;
            sign = 1;
        } else if (kind == FinanceConstants.KIND_REIMBURSE) {
            type = FundConstants.TXN_REIMBURSE;
            sign = -1;
        } else {
            type = p.getMethod() != null && p.getMethod() == FinanceConstants.METHOD_DEDUCT ? FundConstants.TXN_DEDUCT : FundConstants.TXN_PAYMENT;
            sign = -1;
        }
        FundLedger.Money m = ledger.pick(account, p.getCurrencyCode(), p.getAmount(), p.getAmountCny());
        ledger.post(new FundLedger.Entry(account, p.getPayDate(), m.currency(), signed(m.amount(), sign), type,
                FundConstants.SRC_PAYMENT, p.getId(), p.getPaymentNo(), businessUnitId, p.getPayeeName(), p.getRemark()));
    }

    public void voidPayment(PaymentDO p, String reason) {
        ledger.reverse(FundConstants.SRC_PAYMENT, p.getId(), reason);
    }

    // ---------------------------------------------------------------- 客户退款、余额提现

    public void refund(CustomerRefundDO f, String counterparty) {
        if (f.getBankAccountId() == null) {
            return;
        }
        FundLedger.Money m = ledger.pick(f.getBankAccountId(), f.getCurrencyCode(), f.getAmount(), f.getAmountCny());
        ledger.post(new FundLedger.Entry(f.getBankAccountId(), f.getRefundDate(), m.currency(), m.amount().negate(),
                FundConstants.TXN_CUSTOMER_REFUND, FundConstants.SRC_REFUND, f.getId(), f.getRefundNo(), f.getBusinessUnitId(),
                counterparty, f.getReason()));
    }

    public void voidRefund(CustomerRefundDO f, String reason) {
        ledger.reverse(FundConstants.SRC_REFUND, f.getId(), reason);
    }

    private static BigDecimal signed(BigDecimal v, int sign) {
        return sign < 0 ? v.negate() : v;
    }
}
