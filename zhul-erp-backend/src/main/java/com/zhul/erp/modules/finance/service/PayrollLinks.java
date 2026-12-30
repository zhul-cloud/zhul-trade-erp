package com.zhul.erp.modules.finance.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.modules.finance.constants.FinanceConstants;
import com.zhul.erp.modules.finance.entity.PayableDO;
import com.zhul.erp.modules.finance.entity.PaySheetDO;
import com.zhul.erp.modules.finance.entity.PaySheetLineDO;
import com.zhul.erp.modules.finance.repository.PayableMapper;
import com.zhul.erp.modules.finance.repository.PaySheetLineMapper;
import com.zhul.erp.modules.finance.repository.PaySheetMapper;
import com.zhul.erp.modules.system.constants.DocumentType;
import com.zhul.erp.modules.system.doclog.DocLogs;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * 工资表与费用单、应付单、付款单之间的联动（spec finance/payroll、finance/expense、finance/accounts-payable）。
 * 只依赖数据层，供费用单、付款单服务调用，避免互相依赖。都在调用方的事务里。
 */
@Component
@RequiredArgsConstructor
public class PayrollLinks {

    static final int DRAFT = 1;
    static final int SETTLED = 2;
    static final int PARTIAL = 3;
    static final int PAID = 4;
    static final int VOIDED = 9;
    /** 发薪日：次月 10 日 */
    private static final int PAY_DAY = 10;

    private final PaySheetMapper sheetMapper;
    private final PaySheetLineMapper lineMapper;
    private final PayableMapper payableMapper;
    private final DocLogs docLogs;

    static java.time.LocalDate plannedPayDate(java.time.YearMonth payMonth) {
        return payMonth.plusMonths(1).atDay(PAY_DAY);
    }

    /** 生成这张费用单的工资表；不是工资表生成的为 null */
    PaySheetDO sheetOfExpense(Long expenseId) {
        return sheetMapper.selectOne(new LambdaQueryWrapper<PaySheetDO>()
                .eq(PaySheetDO::getExpenseId, expenseId).isNull(PaySheetDO::getDeletedAt).last("LIMIT 1"));
    }

    /** 费用单 → 生成它的工资表；只返回工资表生成的 */
    Map<Long, PaySheetDO> sheetsOfExpenses(Collection<Long> expenseIds) {
        return expenseIds.isEmpty() ? Map.of() : sheetMapper.selectList(new LambdaQueryWrapper<PaySheetDO>()
                        .in(PaySheetDO::getExpenseId, expenseIds).isNull(PaySheetDO::getDeletedAt)).stream()
                .collect(Collectors.toMap(PaySheetDO::getExpenseId, Function.identity(), (a, b) -> a));
    }

    void requireNotPayrollExpense(Long expenseId) {
        PaySheetDO s = sheetOfExpense(expenseId);
        if (s != null) {
            throw new BizException("这张费用单由工资表 " + s.getSheetNo() + " 生成，请在工资表里撤销确认");
        }
    }

    void requireNotPayrollPayables(Collection<Long> payableIds) {
        List<Long> expenses = payableMapper.selectBatchIds(payableIds).stream()
                .filter(p -> Objects.equals(p.getSourceType(), FinanceConstants.SOURCE_EXPENSE))
                .map(PayableDO::getSourceId).toList();
        if (!sheetsOfExpenses(expenses).isEmpty()) {
            throw new BizException("工资请在工资表里发放");
        }
    }

    /** 这笔付款发的是哪张工资表的工资，锁住它；不是工资的不处理 */
    void lockSheetOfPayment(Long paymentId) {
        PaySheetDO s = sheetOfPayment(paymentId);
        if (s != null) {
            lock(s.getId());
        }
    }

    /** 付款单作废后：相关人员（或代扣款）回到未发放，重算工资表的已发放与状态 */
    void paymentVoided(Long paymentId, String paymentNo) {
        PaySheetDO found = sheetOfPayment(paymentId);
        if (found == null) {
            return;
        }
        PaySheetDO s = lock(found.getId());
        List<PaySheetLineDO> lines = lines(s.getId());
        int people = 0;
        for (PaySheetLineDO l : lines) {
            if (paymentId.equals(l.getPaymentId())) {
                l.setPaymentId(null);
                l.setPayDate(null);
                lineMapper.updateById(l);
                people++;
            }
        }
        boolean withheld = paymentId.equals(s.getWithheldPaymentId());
        if (withheld) {
            s.setWithheldPaymentId(null);
        }
        refreshPaid(s, lines);
        sheetMapper.updateById(s);
        docLogs.add(DocumentType.GZ, s.getId(), "付款作废",
                paymentNo + " 作废，" + (withheld ? "代扣款" : people + " 人") + "回到未发放");
    }

    /** 已发放金额与状态：实发为 0 的无需发放；全部发完且代扣款付清为已发放 */
    static void refreshPaid(PaySheetDO s, List<PaySheetLineDO> lines) {
        boolean withheldPaid = s.getWithheldPaymentId() != null;
        s.setPaidTotal(lines.stream().filter(l -> l.getPaymentId() != null).map(PaySheetLineDO::getNet)
                .reduce(BigDecimal.ZERO, BigDecimal::add));
        boolean any = withheldPaid || lines.stream().anyMatch(l -> l.getPaymentId() != null);
        boolean all = lines.stream().allMatch(l -> l.getPaymentId() != null || l.getNet().signum() == 0)
                && (withheldPaid || s.getWithheldTotal().signum() == 0);
        s.setStatus(all ? PAID : any ? PARTIAL : SETTLED);
    }

    PaySheetDO lock(Long sheetId) {
        return sheetMapper.selectOne(new LambdaQueryWrapper<PaySheetDO>().eq(PaySheetDO::getId, sheetId).last("FOR UPDATE"));
    }

    List<PaySheetLineDO> lines(Long sheetId) {
        return lineMapper.selectList(new LambdaQueryWrapper<PaySheetLineDO>()
                .eq(PaySheetLineDO::getSheetId, sheetId).isNull(PaySheetLineDO::getDeletedAt).orderByAsc(PaySheetLineDO::getId));
    }

    private PaySheetDO sheetOfPayment(Long paymentId) {
        PaySheetLineDO l = lineMapper.selectOne(new LambdaQueryWrapper<PaySheetLineDO>()
                .eq(PaySheetLineDO::getPaymentId, paymentId).isNull(PaySheetLineDO::getDeletedAt).last("LIMIT 1"));
        return l != null ? sheetMapper.selectById(l.getSheetId())
                : sheetMapper.selectOne(new LambdaQueryWrapper<PaySheetDO>()
                .eq(PaySheetDO::getWithheldPaymentId, paymentId).isNull(PaySheetDO::getDeletedAt).last("LIMIT 1"));
    }
}
