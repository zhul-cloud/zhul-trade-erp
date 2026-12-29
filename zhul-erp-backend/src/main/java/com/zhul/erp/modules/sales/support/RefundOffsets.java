package com.zhul.erp.modules.sales.support;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.modules.finance.constants.FinanceConstants;
import com.zhul.erp.modules.finance.entity.CustomerRefundDO;
import com.zhul.erp.modules.finance.repository.CustomerRefundMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * 缺货退款抵扣部分取消（openspec feedback-1229）：订单先退款、后按型号部分取消时，退款里用来抵取消金额的部分记在退款单
 * cancel_offset_amount 上。净到账 = 已到账 − 有效售后退款的已抵金额，收款状态、多收、剩余应收、可退金额都用净到账；
 * 毛利与经营统计里已抵部分不再作为退款冲减。退款单作废后不再计入，差额回到待处理多收。
 */
@Component
@RequiredArgsConstructor
public class RefundOffsets {

    private final CustomerRefundMapper refundMapper;

    /** PI 的已抵退款合计：这张 PI 转成的全部订单（含取消重转前的旧订单）上的 */
    public BigDecimal ofPi(Long piId) {
        return sum(refundMapper.selectList(valid()
                .apply("so_id IN (SELECT o.id FROM sales_order o WHERE o.pi_id = {0})", piId)));
    }

    /** 手动订单的已抵退款合计 */
    public BigDecimal ofOrder(Long soId) {
        return sum(refundMapper.selectList(valid().eq(CustomerRefundDO::getSoId, soId)));
    }

    /** 这张订单上还没抵完的有效售后退款，按退款日期先后 */
    public List<CustomerRefundDO> open(Long soId) {
        return refundMapper.selectList(valid().eq(CustomerRefundDO::getSoId, soId)
                        .orderByAsc(CustomerRefundDO::getRefundDate).orderByAsc(CustomerRefundDO::getId))
                .stream().filter(f -> left(f).signum() > 0).toList();
    }

    /** 选中的退款最多抵多少：不超过这次取消使合计减少的金额 */
    public BigDecimal usable(Long soId, Collection<Long> refundIds, BigDecimal decrease) {
        return pick(soId, refundIds).stream().map(RefundOffsets::left).reduce(BigDecimal.ZERO, BigDecimal::add)
                .min(decrease.max(BigDecimal.ZERO));
    }

    /** 按退款日期先后抵扣并写库，返回实际抵扣合计；调用方已锁住订单 */
    public BigDecimal apply(Long soId, Collection<Long> refundIds, BigDecimal decrease) {
        BigDecimal rest = decrease.max(BigDecimal.ZERO);
        BigDecimal used = BigDecimal.ZERO;
        for (CustomerRefundDO f : pick(soId, refundIds)) {
            BigDecimal n = left(f).min(rest);
            if (n.signum() <= 0) {
                break;
            }
            f.setCancelOffsetAmount(offset(f).add(n));
            refundMapper.updateById(f);
            rest = rest.subtract(n);
            used = used.add(n);
        }
        return used;
    }

    private List<CustomerRefundDO> pick(Long soId, Collection<Long> refundIds) {
        if (refundIds == null || refundIds.isEmpty()) {
            return List.of();
        }
        Set<Long> ids = new HashSet<>(refundIds);
        List<CustomerRefundDO> rows = open(soId).stream().filter(f -> ids.contains(f.getId())).toList();
        if (rows.size() != ids.size()) {
            throw new BizException("选择的退款单已作废、已抵完或不属于这张订单，请刷新后重试");
        }
        return rows;
    }

    public static BigDecimal offset(CustomerRefundDO f) {
        return f.getCancelOffsetAmount() == null ? BigDecimal.ZERO : f.getCancelOffsetAmount();
    }

    /** 还能用来抵的金额 */
    public static BigDecimal left(CustomerRefundDO f) {
        return f.getAmount().subtract(offset(f)).max(BigDecimal.ZERO);
    }

    /** 已抵部分的人民币：按比例 HALF_UP 两位，全额已抵时等于退款人民币 */
    public static BigDecimal offsetCny(CustomerRefundDO f) {
        BigDecimal o = offset(f);
        BigDecimal cny = f.getAmountCny() == null ? BigDecimal.ZERO : f.getAmountCny();
        if (o.signum() <= 0) {
            return BigDecimal.ZERO;
        }
        return o.compareTo(f.getAmount()) >= 0 ? cny
                : cny.multiply(o, MathContext.DECIMAL128).divide(f.getAmount(), 2, RoundingMode.HALF_UP);
    }

    private static BigDecimal sum(List<CustomerRefundDO> rows) {
        return rows.stream().map(RefundOffsets::offset).reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    private static LambdaQueryWrapper<CustomerRefundDO> valid() {
        return new LambdaQueryWrapper<CustomerRefundDO>()
                .eq(CustomerRefundDO::getRefundType, FinanceConstants.REFUND_AFTER_SALES)
                .eq(CustomerRefundDO::getStatus, FinanceConstants.RECORD_VALID)
                .isNull(CustomerRefundDO::getDeletedAt);
    }
}
