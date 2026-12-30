package com.zhul.erp.modules.sales.support;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.modules.sales.constants.SalesConstants;
import com.zhul.erp.modules.sales.entity.PaymentReceiptDO;
import com.zhul.erp.modules.sales.entity.PiVersionDO;
import com.zhul.erp.modules.sales.entity.ProformaInvoiceDO;
import com.zhul.erp.modules.sales.repository.PaymentReceiptMapper;
import com.zhul.erp.modules.sales.repository.PiItemMapper;
import com.zhul.erp.modules.sales.entity.PiItemDO;
import com.zhul.erp.modules.sales.repository.ProformaInvoiceMapper;
import com.zhul.erp.modules.sales.repository.SalesOrderMapper;
import com.zhul.erp.modules.sales.entity.SalesOrderDO;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Objects;

/**
 * PI 表头的汇总缓存：型号数与合计取当前有效版本（没有时取编辑中的版本）；
 * 收款状态按有效收款记录重算（手动创建的订单同理，见 refreshOrder）——已到账 − 已抵退款 + 手续费差额 ≥ 应收合计为已到账，有到账为部分到账，只有水单为待到账，否则未付款。
 * 应收合计：PI 有有效订单时取订单合计（部分取消后少于 PI 合计），否则取 PI 合计（spec sales/payment-receipt「订单部分取消后的收款」）。
 */
@Component
@RequiredArgsConstructor
public class PiSummary {

    private final ProformaInvoiceMapper piMapper;
    private final PiItemMapper itemMapper;
    private final PaymentReceiptMapper receiptMapper;
    private final PiStore store;
    private final SalesOrderMapper orderMapper;
    private final com.zhul.erp.modules.finance.service.CreditReceiptSync creditSync;
    private final RefundOffsets refundOffsets;
    private final PurchaseHold purchaseHold;

    public void refresh(ProformaInvoiceDO pi) {
        PiVersionDO v = store.version(pi.getId(), pi.getCurrentVersionNo() != null && pi.getCurrentVersionNo() > 0
                ? pi.getCurrentVersionNo() : pi.getEditingVersionNo());
        if (v != null) {
            pi.setItemCount(Math.toIntExact(itemMapper.selectCount(new LambdaQueryWrapper<PiItemDO>()
                    .eq(PiItemDO::getVersionId, v.getId())
                    .isNull(PiItemDO::getDeletedAt))));
            pi.setTotalAmount(v.getTotalAmount());
            pi.setTotalAmountCny(v.getTotalAmountCny());
            pi.setValidUntil(v.getValidUntil());
        }
        Totals t = totals(new LambdaQueryWrapper<PaymentReceiptDO>().eq(PaymentReceiptDO::getPiId, pi.getId()), store.receivable(pi),
                refundOffsets.ofPi(pi.getId()));
        pi.setReceivedAmount(t.received());
        pi.setFeeDiffAmount(t.feeDiff());
        pi.setRefundOffsetAmount(t.refundOffset());
        pi.setReceiptStatus(t.status());
        piMapper.updateById(pi);
        // 代收收齐后转入客户余额、作废到账时撤回（spec sales/payment-receipt）
        creditSync.afterReceipts(pi);
        // 有水单或到账后，暂不采购的订单自动通知采购（spec sales/sales-order「通知采购」）
        purchaseHold.releaseIfPaid(store.activeOrder(pi.getId()), t.status());
    }

    /** 手动创建的订单：收款记录直接挂在订单上，同样的规则算收款状态 */
    public void refreshOrder(SalesOrderDO o) {
        if (Objects.equals(o.getSource(), SalesConstants.SO_REPLACEMENT)) {
            // 售后补发订单 0 元、不收款，收款状态保持「无需收款」（audit BUS-068）
            return;
        }
        Totals t = totals(new LambdaQueryWrapper<PaymentReceiptDO>().eq(PaymentReceiptDO::getSoId, o.getId()), o.getTotalAmount(),
                refundOffsets.ofOrder(o.getId()));
        o.setReceivedAmount(t.received());
        o.setFeeDiffAmount(t.feeDiff());
        o.setRefundOffsetAmount(t.refundOffset());
        o.setReceiptStatus(t.status());
        if (Objects.equals(o.getSource(), SalesConstants.SO_FEE) && Objects.equals(o.getStatus(), SalesConstants.SO_ACTIVE)) {
            // 费用订单没有型号与进度：收款到账即完成，到账作废或取消认领后回到进行中
            boolean paid = t.status() == SalesConstants.RECEIPT_PAID;
            boolean done = SalesConstants.PROGRESS_COMPLETED.equals(o.getProgressCode());
            if (paid && !done) {
                o.setProgressCode(SalesConstants.PROGRESS_COMPLETED);
                o.setCompletedAt(LocalDateTime.now());
            } else if (!paid && done) {
                o.setProgressCode(SalesConstants.PROGRESS_PENDING);
                o.setCompletedAt(null);
                // updateById 不写空值，完成时间单独清空
                orderMapper.update(null, new com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper<SalesOrderDO>()
                        .eq(SalesOrderDO::getId, o.getId()).set(SalesOrderDO::getCompletedAt, null));
            }
        }
        orderMapper.updateById(o);
        creditSync.afterReceipts(o);
        purchaseHold.releaseIfPaid(o, t.status());
    }

    public record Totals(BigDecimal received, BigDecimal feeDiff, BigDecimal refundOffset, int status) {
    }

    private Totals totals(LambdaQueryWrapper<PaymentReceiptDO> owner, BigDecimal totalAmount, BigDecimal refundOffset) {
        List<PaymentReceiptDO> valid = receiptMapper.selectList(owner
                .eq(PaymentReceiptDO::getStatus, SalesConstants.RECORD_VALID)
                .isNull(PaymentReceiptDO::getDeletedAt));
        BigDecimal received = BigDecimal.ZERO;
        BigDecimal feeDiff = BigDecimal.ZERO;
        boolean hasSlip = false;
        for (PaymentReceiptDO r : valid) {
            if (r.getKind() == SalesConstants.KIND_RECEIPT) {
                received = received.add(r.getAmount());
                feeDiff = feeDiff.add(r.getFeeDiff());
            } else {
                hasSlip = true;
            }
        }
        BigDecimal total = totalAmount == null ? BigDecimal.ZERO : totalAmount;
        int status;
        if (received.signum() > 0 && received.subtract(refundOffset).add(feeDiff).compareTo(total) >= 0) {
            status = SalesConstants.RECEIPT_PAID;
        } else if (received.signum() > 0) {
            status = SalesConstants.RECEIPT_PARTIAL;
        } else if (hasSlip) {
            status = SalesConstants.RECEIPT_SLIP_ONLY;
        } else {
            status = SalesConstants.RECEIPT_NONE;
        }
        return new Totals(received, feeDiff, refundOffset, status);
    }
}
