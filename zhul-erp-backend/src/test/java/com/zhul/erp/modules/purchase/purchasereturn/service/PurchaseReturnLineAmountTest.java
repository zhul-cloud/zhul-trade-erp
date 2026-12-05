package com.zhul.erp.modules.purchase.purchasereturn.service;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;

/** 采购退货单明细的退货金额 = 采购单价 × 数量，HALF_UP 保留 2 位（UI-139 第 4 批：寄出前看得到这次退货值多少） */
class PurchaseReturnLineAmountTest {

    @Test
    void 单价乘数量_四舍五入到两位() {
        assertThat(PurchaseReturnService.lineAmount(new BigDecimal("12.345600"), 3)).isEqualByComparingTo("37.04");
        // HALF_UP：0.005 进位
        assertThat(PurchaseReturnService.lineAmount(new BigDecimal("1.005000"), 1)).isEqualByComparingTo("1.01");
        assertThat(PurchaseReturnService.lineAmount(new BigDecimal("1.005000"), 1).scale()).isEqualTo(2);
    }

    @Test
    void 边界_零单价_零数量_超大金额() {
        assertThat(PurchaseReturnService.lineAmount(BigDecimal.ZERO, 5)).isEqualByComparingTo("0.00");
        assertThat(PurchaseReturnService.lineAmount(new BigDecimal("88.00"), 0)).isEqualByComparingTo("0.00");
        assertThat(PurchaseReturnService.lineAmount(new BigDecimal("9999999999.999999"), 100000))
                .isEqualByComparingTo("999999999999999.90");
    }

    @Test
    void 没有单价或数量时为空() {
        assertThat(PurchaseReturnService.lineAmount(null, 2)).isNull();
        assertThat(PurchaseReturnService.lineAmount(new BigDecimal("3.00"), null)).isNull();
    }
}
