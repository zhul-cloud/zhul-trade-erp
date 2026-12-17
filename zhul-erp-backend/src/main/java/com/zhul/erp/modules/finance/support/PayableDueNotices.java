package com.zhul.erp.modules.finance.support;

import com.zhul.erp.common.utils.MoneyText;
import com.zhul.erp.modules.finance.constants.FinanceConstants;
import com.zhul.erp.modules.finance.entity.PayableDO;
import com.zhul.erp.modules.finance.entity.PayableInstallmentDO;
import com.zhul.erp.modules.system.notification.constants.NotificationNode;
import com.zhul.erp.modules.system.notification.support.Notice;
import com.zhul.erp.modules.system.notification.support.Notifier;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Comparator;
import java.util.List;
import java.util.stream.Collectors;

/**
 * 应付到期通知（spec system/notification「付款通知」）：一张应付单一条，待办涉及的是到期还没付的期次。
 */
@Component
@RequiredArgsConstructor
public class PayableDueNotices {

    private static final DateTimeFormatter MD = DateTimeFormatter.ofPattern("MM-dd");

    private final Notifier notifier;

    /** 有到期（含逾期）没付的期次就通知财务；没有时不发 */
    public void send(PayableDO p, List<PayableInstallmentDO> installments, LocalDate today) {
        BigDecimal unpaid = p.getAmount().subtract(p.getPaidAmount());
        List<PayableInstallmentDO> due = installments.stream()
                .filter(i -> i.getDueDate() != null && !i.getDueDate().isAfter(today) && left(i).signum() > 0)
                .sorted(Comparator.comparing(PayableInstallmentDO::getDueDate).thenComparing(PayableInstallmentDO::getSeq))
                .toList();
        if (due.isEmpty() || unpaid.signum() <= 0 || !payable(p)) {
            return;
        }
        LocalDate first = due.get(0).getDueDate();
        BigDecimal amount = due.stream().map(PayableDueNotices::left).reduce(BigDecimal.ZERO, BigDecimal::add).min(unpaid);
        notifier.send(Notice.of(NotificationNode.PAYABLE_DUE, p.getPayableNo(), "/finance/payables/" + p.getId())
                .merge("ap-" + p.getId())
                .ids(due.stream().map(PayableInstallmentDO::getId).toList())
                .urgent(first.isBefore(today))
                .content(String.join(" · ", p.getPayeeName(), terms(due), MoneyText.of(p.getCurrencyCode(), amount),
                        first.format(MD) + " 到期")));
    }

    /** 第 1 期 30%；多期一起到期时写「第 1、2 期」 */
    private static String terms(List<PayableInstallmentDO> due) {
        String seq = due.stream().map(i -> String.valueOf(i.getSeq())).collect(Collectors.joining("、"));
        BigDecimal ratio = due.get(0).getRatio();
        return "第 " + seq + " 期" + (due.size() > 1 || ratio == null || ratio.signum() == 0 ? ""
                : " " + ratio.stripTrailingZeros().toPlainString() + "%");
    }

    static BigDecimal left(PayableInstallmentDO i) {
        return i.getAmount().subtract(i.getPaidAmount() == null ? BigDecimal.ZERO : i.getPaidAmount());
    }

    static boolean payable(PayableDO p) {
        return p.getDeletedAt() == null && (p.getStatus() == FinanceConstants.STATUS_UNPAID
                || p.getStatus() == FinanceConstants.STATUS_PARTIAL);
    }
}
