package com.zhul.erp.modules.finance.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.finance.dto.RefundableOrderQuery;
import com.zhul.erp.modules.finance.dto.RefundableOrderVO;
import com.zhul.erp.modules.finance.entity.CustomerRefundDO;
import com.zhul.erp.modules.finance.repository.CustomerRefundMapper;
import com.zhul.erp.modules.inquiry.support.InquiryLookups;
import com.zhul.erp.modules.masterdata.entity.CustomerDO;
import com.zhul.erp.modules.sales.constants.SalesConstants;
import com.zhul.erp.modules.sales.entity.SalesOrderDO;
import com.zhul.erp.modules.sales.repository.SalesOrderMapper;
import com.zhul.erp.modules.sales.support.ReceiptPosition;
import com.zhul.erp.support.MybatisPlusTestSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 登记退款选订单（UI-139 第 5 批）：原来前端只取订单列表前 20 张再过滤，可退订单不在前 20 张时选不到；
 * 改为后端按「有效 + 已有到账」过滤并分页搜索，每张带出最多还能退。
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class RefundableOrdersTest {

    @Mock private CustomerRefundMapper refundMapper;
    @Mock private SalesOrderMapper orderMapper;
    @Mock private InquiryLookups lookups;
    @Mock private ReceiptPosition receiptPosition;
    @InjectMocks private CustomerRefundService service;

    @BeforeAll
    static void initTableInfo() {
        MybatisPlusTestSupport.initTableInfo(SalesOrderDO.class, CustomerRefundDO.class);
    }

    @BeforeEach
    void setUp() {
        TenantContext.setTenantId(7);
        CustomerDO acme = new CustomerDO();
        acme.setId(11L);
        acme.setName("ACME");
        when(lookups.customers(any())).thenReturn(Map.of(11L, acme));
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    @SuppressWarnings("unchecked")
    private ArgumentCaptor<LambdaQueryWrapper<SalesOrderDO>> stubPage(List<SalesOrderDO> rows) {
        ArgumentCaptor<LambdaQueryWrapper<SalesOrderDO>> w = ArgumentCaptor.forClass(LambdaQueryWrapper.class);
        when(orderMapper.selectPage(any(), any())).thenAnswer(inv -> {
            Page<SalesOrderDO> p = inv.getArgument(0);
            p.setRecords(rows);
            p.setTotal(rows.size());
            return p;
        });
        return w;
    }

    private static SalesOrderDO manualOrder(long id, String no, String total) {
        SalesOrderDO o = new SalesOrderDO();
        o.setId(id);
        o.setSoNo(no);
        o.setPiId(0L);
        o.setSource(SalesConstants.SO_MANUAL);
        o.setCustomerId(11L);
        o.setCurrencyCode("USD");
        o.setExchangeRate(new BigDecimal("7.15"));
        o.setTotalAmount(new BigDecimal(total));
        return o;
    }

    /** 已到账 received、没有代收的收款位置 */
    private static ReceiptPosition.Position paid(SalesOrderDO o, String received) {
        BigDecimal r = new BigDecimal(received);
        return new ReceiptPosition.Position("SO", o.getId(), o.getSoNo(), o.getCustomerId(), "USD", null,
                o.getTotalAmount(), BigDecimal.ZERO, r, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO,
                r, r.multiply(new BigDecimal("7.15")), false, List.of(), BigDecimal.ZERO);
    }

    private static CustomerRefundDO refund(String amount) {
        CustomerRefundDO f = new CustomerRefundDO();
        f.setAmount(new BigDecimal(amount));
        return f;
    }

    @Test
    void onlyActiveOrdersWithReceipts_tenantBoundInSubquery() {
        ArgumentCaptor<LambdaQueryWrapper<SalesOrderDO>> w = stubPage(List.of());
        service.refundableOrders(new RefundableOrderQuery());
        verify(orderMapper).selectPage(any(), w.capture());
        String sql = w.getValue().getCustomSqlSegment();
        assertThat(sql).contains("status").contains("deleted_at IS NULL").contains("receipt_status IN")
                .contains("pi_id IN (SELECT id FROM proforma_invoice WHERE tenant_id =")
                .doesNotContain("tenant_id = 7")
                .contains("ORDER BY sales_date DESC,id DESC");
        assertThat(w.getValue().getParamNameValuePairs()).containsValues(7, SalesConstants.SO_ACTIVE, SalesConstants.SO_FROM_PI,
                SalesConstants.RECEIPT_PARTIAL, SalesConstants.RECEIPT_PAID);
    }

    @Test
    void keyword_matchesOrderNoCustomerAndPi_boundAsParameters() {
        ArgumentCaptor<LambdaQueryWrapper<SalesOrderDO>> w = stubPage(List.of());
        RefundableOrderQuery q = new RefundableOrderQuery();
        q.setKeyword("  acme' OR 1=1 ");
        service.refundableOrders(q);
        verify(orderMapper).selectPage(any(), w.capture());
        String sql = w.getValue().getCustomSqlSegment();
        assertThat(sql).contains("so_no LIKE").contains("FROM customer c WHERE c.tenant_id =")
                .contains("FROM proforma_invoice p WHERE p.tenant_id =")
                .doesNotContain("acme");
        assertThat(w.getValue().getParamNameValuePairs()).containsValue("acme' OR 1=1");
    }

    @Test
    @SuppressWarnings("unchecked")
    void pageSizeCappedAt50() {
        stubPage(List.of());
        RefundableOrderQuery q = new RefundableOrderQuery();
        q.setPage(3);
        q.setPageSize(500);
        service.refundableOrders(q);
        ArgumentCaptor<Page<SalesOrderDO>> p = ArgumentCaptor.forClass(Page.class);
        verify(orderMapper).selectPage(p.capture(), any());
        assertThat(p.getValue().getSize()).isEqualTo(50);
        assertThat(p.getValue().getCurrent()).isEqualTo(3);
    }

    @Test
    void eachOrderCarriesRefundable_fullyRefundedIsZero() {
        SalesOrderDO a = manualOrder(1, "SO20261101001", "100.00");
        SalesOrderDO b = manualOrder(2, "SO20261101002", "80.00");
        stubPage(List.of(a, b));
        when(receiptPosition.ofOrder(a)).thenReturn(paid(a, "100.00"));
        when(receiptPosition.ofOrder(b)).thenReturn(paid(b, "80.00"));
        // 第一张退过 30，第二张已全部退完
        when(refundMapper.selectList(any())).thenReturn(List.of(refund("30.00")), List.of(refund("80.00")));

        PageResult<RefundableOrderVO> res = service.refundableOrders(new RefundableOrderQuery());

        assertThat(res.getTotal()).isEqualTo(2);
        RefundableOrderVO first = res.getRecords().get(0);
        assertThat(first.getSoNo()).isEqualTo("SO20261101001");
        assertThat(first.getCustomerName()).isEqualTo("ACME");
        assertThat(first.getCurrencyCode()).isEqualTo("USD");
        assertThat(first.getReceived()).isEqualByComparingTo("100.00");
        assertThat(first.getRefundable()).isEqualByComparingTo("70.00");
        assertThat(res.getRecords().get(1).getRefundable()).isEqualByComparingTo("0");
    }
}
