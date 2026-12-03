package com.zhul.erp.modules.workbench.widget;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.framework.security.PermissionChecker;
import com.zhul.erp.modules.aftersales.service.ReturnReceiptService;
import com.zhul.erp.modules.logistics.constants.LogisticsConstants;
import com.zhul.erp.modules.logistics.dto.CountsVO;
import com.zhul.erp.modules.logistics.entity.OutboundOrderDO;
import com.zhul.erp.modules.logistics.entity.OutboundOrderItemDO;
import com.zhul.erp.modules.logistics.repository.OutboundOrderItemMapper;
import com.zhul.erp.modules.logistics.repository.OutboundOrderMapper;
import com.zhul.erp.modules.logistics.service.OutboundService;
import com.zhul.erp.modules.sales.support.PiStore;
import com.zhul.erp.modules.warehouse.constants.WarehouseConstants;
import com.zhul.erp.modules.warehouse.entity.PurchaseReceiptDO;
import com.zhul.erp.modules.warehouse.entity.PurchaseReceiptItemDO;
import com.zhul.erp.modules.warehouse.entity.SupplierShipmentDO;
import com.zhul.erp.modules.warehouse.repository.PurchaseReceiptItemMapper;
import com.zhul.erp.modules.warehouse.repository.PurchaseReceiptMapper;
import com.zhul.erp.modules.warehouse.repository.SupplierShipmentMapper;
import com.zhul.erp.modules.warehouse.service.ShipmentService;
import com.zhul.erp.modules.warehouse.service.ShootService;
import com.zhul.erp.modules.workbench.dto.WidgetData;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 仓库看板（spec「仓库看板」）：仓库待办（数量与各列表状态下拉同口径，只给有菜单权限的项），
 * 近 30 天入库（按入库日期的实收件数，不含已冲销、直发货代由货代代收的）、
 * 近 30 天出库（按打包时间的件数，只算发货通知生成的、同销售出库列表，不含待打包、已撤回、直发货代）。
 */
@Configuration
public class WarehouseWidgets {

    static final String RECEIPTS = "/warehouse/receipts";
    static final String OUTBOUNDS = "/warehouse/outbounds";
    static final String RETURNS = "/warehouse/returns";
    static final String SHOOTS = "/warehouse/shoots";
    /** 近 30 天：含今天 */
    static final int DAYS = 30;

    @Bean
    public WorkbenchWidget warehouseTodoWidget(PermissionChecker perm, ShipmentService shipments, OutboundService outbounds,
                                               ReturnReceiptService returns, ShootService shoots) {
        return W.widget("warehouse-todo", List.of(RECEIPTS, OUTBOUNDS, RETURNS, SHOOTS), () -> {
            List<WidgetData.Todo> items = new ArrayList<>();
            // tone 是后端语义名，前端换成图标底块色（BlockWidget todoTone：violet → 蓝、blue → 信息色）
            if (perm.canAccessMenu(RECEIPTS)) {
                items.add(W.todo("package-open", "violet", "待收货", "按发货单验收，只记实收、合格、不良",
                        shipments.countInTransit(), false, RECEIPTS));
            }
            if (perm.canAccessMenu(OUTBOUNDS)) {
                CountsVO c = outbounds.counts();
                items.add(W.todo("package", "blue", "待打包", "按业务员的发货通知打包装箱",
                        nz(c.getPending()), false, OUTBOUNDS));
                items.add(W.todo("truck", "green", "待交快递", "已打包，交国内快递发往货代",
                        nz(c.getPacked()), false, OUTBOUNDS + "?tab=packed"));
            }
            if (perm.canAccessMenu(RETURNS)) {
                Map<String, Long> c = returns.counts();
                items.add(W.todo("undo", "violet", "退货待入库", "业务员确认销售退货单后生成",
                        nz(c.get("pending")), false, RETURNS));
                // 要人决定去向：有数量时用警告色，为 0 时前端转中性
                items.add(W.todo("clipboard", "orange", "退货待处理", "已验收入库，在详情页处理去向",
                        nz(c.get("received")), true, RETURNS + "?tab=received"));
            }
            if (perm.canAccessMenu(SHOOTS)) {
                items.add(W.todo("camera", "blue", "待拍摄", "验收入库后合格、还没有营销图的型号",
                        shoots.countPending(), false, SHOOTS));
            }
            return W.of(W.todos(items));
        });
    }

    @Bean
    public WorkbenchWidget warehouseInboundWidget(PurchaseReceiptMapper receipts, PurchaseReceiptItemMapper items,
                                                  SupplierShipmentMapper shipments) {
        return W.widget("warehouse-inbound", List.of(RECEIPTS), () -> {
            LocalDate from = LocalDate.now().minusDays(DAYS - 1L);
            List<PurchaseReceiptDO> rows = receipts.selectList(new LambdaQueryWrapper<PurchaseReceiptDO>()
                    .select(PurchaseReceiptDO::getId, PurchaseReceiptDO::getShipmentId, PurchaseReceiptDO::getReceivedDate)
                    .eq(PurchaseReceiptDO::getTenantId, PiStore.tenantId())
                    .eq(PurchaseReceiptDO::getStatus, WarehouseConstants.GR_VALID)
                    .ge(PurchaseReceiptDO::getReceivedDate, from)
                    .isNull(PurchaseReceiptDO::getDeletedAt));
            // 直发货代的发货单由货代代收、货没进仓库，不算仓库的入库（同「待收货」排除直发货代）
            List<Long> shipmentIds = rows.stream().map(PurchaseReceiptDO::getShipmentId).filter(Objects::nonNull).distinct().toList();
            Set<Long> direct = shipmentIds.isEmpty() ? Set.of() : shipments.selectList(new LambdaQueryWrapper<SupplierShipmentDO>()
                            .select(SupplierShipmentDO::getId)
                            .in(SupplierShipmentDO::getId, shipmentIds)
                            .isNotNull(SupplierShipmentDO::getDirectForwarderId))
                    .stream().map(SupplierShipmentDO::getId).collect(Collectors.toSet());
            Map<Long, LocalDate> dayOf = rows.stream().filter(r -> !direct.contains(r.getShipmentId()))
                    .collect(Collectors.toMap(PurchaseReceiptDO::getId, PurchaseReceiptDO::getReceivedDate));
            Map<LocalDate, Long> qty = new LinkedHashMap<>();
            if (!dayOf.isEmpty()) {
                items.selectList(new LambdaQueryWrapper<PurchaseReceiptItemDO>()
                                .select(PurchaseReceiptItemDO::getReceiptId, PurchaseReceiptItemDO::getReceivedQty)
                                .in(PurchaseReceiptItemDO::getReceiptId, dayOf.keySet())
                                .isNull(PurchaseReceiptItemDO::getDeletedAt))
                        .forEach(i -> qty.merge(dayOf.get(i.getReceiptId()), (long) nz(i.getReceivedQty()), Long::sum));
            }
            return trend(from, qty);
        });
    }

    @Bean
    public WorkbenchWidget warehouseOutboundWidget(OutboundOrderMapper outbounds, OutboundOrderItemMapper items) {
        return W.widget("warehouse-outbound", List.of(OUTBOUNDS), () -> {
            LocalDate from = LocalDate.now().minusDays(DAYS - 1L);
            List<OutboundOrderDO> rows = outbounds.selectList(new LambdaQueryWrapper<OutboundOrderDO>()
                    .select(OutboundOrderDO::getId, OutboundOrderDO::getPackedAt)
                    .eq(OutboundOrderDO::getTenantId, PiStore.tenantId())
                    // 只算发货通知生成的（仓库打包的），直发货代的不经过仓库；同销售出库列表
                    .eq(OutboundOrderDO::getSource, LogisticsConstants.OB_NOTICE)
                    .in(OutboundOrderDO::getStatus, LogisticsConstants.OB_PACKED, LogisticsConstants.OB_HANDED)
                    .ge(OutboundOrderDO::getPackedAt, from.atStartOfDay())
                    .isNull(OutboundOrderDO::getDeletedAt));
            Map<Long, LocalDate> dayOf = rows.stream()
                    .collect(Collectors.toMap(OutboundOrderDO::getId, o -> o.getPackedAt().toLocalDate()));
            Map<LocalDate, Long> qty = new LinkedHashMap<>();
            if (!dayOf.isEmpty()) {
                items.selectList(new LambdaQueryWrapper<OutboundOrderItemDO>()
                                .select(OutboundOrderItemDO::getOutboundId, OutboundOrderItemDO::getQuantity)
                                .in(OutboundOrderItemDO::getOutboundId, dayOf.keySet())
                                .isNull(OutboundOrderItemDO::getDeletedAt))
                        .forEach(i -> qty.merge(dayOf.get(i.getOutboundId()), (long) nz(i.getQuantity()), Long::sum));
            }
            return trend(from, qty);
        });
    }

    /** 每天的件数（没有的补 0）与合计；日期按北京时间（数据库与服务都是 Asia/Shanghai） */
    static Map<String, Object> trend(LocalDate from, Map<LocalDate, Long> qty) {
        List<Map<String, Object>> days = new ArrayList<>(DAYS);
        long total = 0;
        for (int i = 0; i < DAYS; i++) {
            LocalDate d = from.plusDays(i);
            long n = qty.getOrDefault(d, 0L);
            total += n;
            days.add(Map.of("date", d.toString(), "qty", n));
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("trend", days);
        out.put("total", total);
        return out;
    }

    private static long nz(Long v) {
        return v == null ? 0 : v;
    }

    private static int nz(Integer v) {
        return v == null ? 0 : v;
    }
}
