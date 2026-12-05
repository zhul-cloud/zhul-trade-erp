package com.zhul.erp.modules.warehouse.support;

import com.zhul.erp.modules.purchase.constants.PurchaseConstants;
import com.zhul.erp.modules.purchase.entity.PurchaseOrderDO;
import com.zhul.erp.modules.purchase.entity.PurchaseOrderItemDO;
import com.zhul.erp.modules.purchase.repository.PurchaseOrderItemMapper;
import com.zhul.erp.modules.system.doclog.DocRefVO;
import com.zhul.erp.modules.warehouse.entity.SupplierShipmentDO;
import com.zhul.erp.modules.warehouse.repository.SupplierShipmentMapper;
import com.zhul.erp.support.MybatisPlusTestSupport;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 关联单据卡里的采购订单写综合状态（UI-139 C14）：已下单的写发货进度，和采购订单详情页头一致；
 * 原来一律写「已下单」，发货单详情里和采购订单详情的「部分发货」对不上。
 */
class ShipProgressPoRefTest {

    private final ReceivingQty receivingQty = mock(ReceivingQty.class);
    private final SupplierShipmentMapper shipmentMapper = mock(SupplierShipmentMapper.class);
    private final PurchaseOrderItemMapper itemMapper = mock(PurchaseOrderItemMapper.class);
    private final ShipProgress progress = new ShipProgress(receivingQty, shipmentMapper, itemMapper);

    @BeforeAll
    static void tableInfo() {
        MybatisPlusTestSupport.initTableInfo(PurchaseOrderItemDO.class, SupplierShipmentDO.class);
    }

    private static PurchaseOrderDO po(int status) {
        PurchaseOrderDO p = new PurchaseOrderDO();
        p.setId(9L);
        p.setPoNo("PO20261118001");
        p.setStatus(status);
        return p;
    }

    private static PurchaseOrderItemDO line(long id, int qty) {
        PurchaseOrderItemDO i = new PurchaseOrderItemDO();
        i.setId(id);
        i.setPoId(9L);
        i.setQuantity(qty);
        return i;
    }

    @Test
    void 已下单且部分发货_写部分发货() {
        when(itemMapper.selectList(any())).thenReturn(List.of(line(1, 5), line(2, 3)));
        when(receivingQty.shippedByPoItem(anyCollection())).thenReturn(Map.of(1L, 2));
        when(receivingQty.qualifiedByPoItem(anyCollection())).thenReturn(Map.of());

        DocRefVO ref = progress.poRef(po(PurchaseConstants.PO_ORDERED), "PO20261118001");

        assertThat(ref.getType()).isEqualTo("PO");
        assertThat(ref.getId()).isEqualTo(9L);
        assertThat(ref.getNo()).isEqualTo("PO20261118001");
        assertThat(ref.getStatus()).isEqualTo(PurchaseConstants.PO_ORDERED);
        assertThat(ref.getStatusName()).isEqualTo("部分发货");
    }

    @Test
    void 已下单且全部合格入库_写已入库() {
        when(itemMapper.selectList(any())).thenReturn(List.of(line(1, 5)));
        when(receivingQty.shippedByPoItem(anyCollection())).thenReturn(Map.of(1L, 5));
        when(receivingQty.qualifiedByPoItem(anyCollection())).thenReturn(Map.of(1L, 5));

        assertThat(progress.poRef(po(PurchaseConstants.PO_ORDERED), "PO1").getStatusName()).isEqualTo("已入库");
    }

    @Test
    void 草稿和已取消写单据状态_不查发货进度() {
        assertThat(progress.poRef(po(PurchaseConstants.PO_DRAFT), null).getStatusName()).isEqualTo("草稿");
        assertThat(progress.poRef(po(PurchaseConstants.PO_CANCELLED), "PO1").getStatusName()).isEqualTo("已取消");
        verify(itemMapper, never()).selectList(any());
    }

    @Test
    void 已下单但没有行_退回单据状态() {
        when(itemMapper.selectList(any())).thenReturn(List.of());

        assertThat(progress.poRef(po(PurchaseConstants.PO_ORDERED), "PO1").getStatusName()).isEqualTo("已下单");
    }
}
