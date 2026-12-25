package com.zhul.erp.modules.finance.support;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.modules.finance.constants.FinanceConstants;
import com.zhul.erp.modules.finance.entity.FxSettlementAllocationDO;
import com.zhul.erp.modules.finance.entity.FxSettlementDO;
import com.zhul.erp.modules.finance.repository.FxSettlementAllocationMapper;
import com.zhul.erp.modules.finance.repository.FxSettlementMapper;
import com.zhul.erp.modules.sales.entity.PaymentReceiptDO;
import com.zhul.erp.modules.sales.support.PiStore;
import com.zhul.erp.modules.system.service.ExchangeRateService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;

/**
 * 结汇相关的汇率（spec finance/fx-settlement）：外币到账登记时按记账汇率锁定，之后不变。
 * 记账汇率 = 下单汇率，即所属 PI 或手动订单保存的汇率快照；还没认领的到账用登记时的系统汇率，认领时改为下单汇率
 * （openspec fx-order-rate）。
 */
@Component
@RequiredArgsConstructor
public class FxRates {

    public static final String CNY = "CNY";

    private final FxSettlementMapper settlementMapper;
    private final FxSettlementAllocationMapper allocationMapper;
    private final ExchangeRateService exchangeRateService;

    /** 未认领到账登记时用的系统汇率（6 位小数）；人民币为 1 */
    public BigDecimal systemRate(String currency) {
        return CNY.equals(currency) ? BigDecimal.ONE.setScale(6) : exchangeRateService.require(currency).rate();
    }

    /** 同一事业部该币种最近一张有效结汇单（不含迁移生成的） */
    public FxSettlementDO latest(Integer businessUnitId, String currency) {
        return settlementMapper.selectOne(valid(businessUnitId, currency).last("LIMIT 1"));
    }

    private static LambdaQueryWrapper<FxSettlementDO> valid(Integer businessUnitId, String currency) {
        return new LambdaQueryWrapper<FxSettlementDO>()
                .eq(FxSettlementDO::getTenantId, PiStore.tenantId())
                .eq(businessUnitId != null, FxSettlementDO::getBusinessUnitId, businessUnitId)
                .isNull(businessUnitId == null, FxSettlementDO::getBusinessUnitId)
                .eq(FxSettlementDO::getCurrencyCode, currency)
                .eq(FxSettlementDO::getStatus, FinanceConstants.FX_VALID)
                .eq(FxSettlementDO::getMigrated, 0)
                .isNull(FxSettlementDO::getDeletedAt)
                .orderByDesc(FxSettlementDO::getId);
    }

    /** 已有结汇分摊的到账不能作废 */
    public void requireNotSettled(PaymentReceiptDO r) {
        if (r.getSettledAmount() == null || r.getSettledAmount().signum() == 0) {
            return;
        }
        FxSettlementAllocationDO a = allocationMapper.selectOne(new LambdaQueryWrapper<FxSettlementAllocationDO>()
                .eq(FxSettlementAllocationDO::getReceiptId, r.getId())
                .isNull(FxSettlementAllocationDO::getDeletedAt)
                .orderByDesc(FxSettlementAllocationDO::getId)
                .last("LIMIT 1"));
        FxSettlementDO s = a == null ? null : settlementMapper.selectById(a.getSettlementId());
        throw new BizException("这笔到账已结汇" + (s == null ? "" : "（" + s.getSettleNo() + "）") + "，请先作废结汇单");
    }
}
